//! The conversation between the two vaults: an MLS group (RFC 9420) that never has more than two
//! members, with the hybrid post-quantum suite.
//!
//! The two take turns changing keys: the guest in odd epochs, the host in even ones. With one
//! person allowed to do it at a time, two changes never collide.

use ersa_protocol::{ROOM_ID_BYTES, device, passes::Seat};
use openmls::{
    group::{
        GroupId, MlsGroup, MlsGroupCreateConfig, MlsGroupJoinConfig,
        PURE_CIPHERTEXT_WIRE_FORMAT_POLICY, StagedWelcome,
    },
    prelude::{
        BasicCredential, Ciphersuite, CredentialWithKey, KeyPackage, KeyPackageIn,
        MlsMessageBodyIn, MlsMessageIn, ProcessedMessageContent, ProtocolVersion, StagedCommit,
        tls_codec::{DeserializeBytes, Serialize},
    },
    schedule::PreSharedKeyId,
};
use openmls_basic_credential::SignatureKeyPair;
use openmls_libcrux_crypto::CryptoProvider;
use openmls_memory_storage::MemoryStorage;
use openmls_traits::{OpenMlsProvider, storage::StorageProvider as _};

use crate::keys::Key;

#[cfg(test)]
mod second_library;

pub const SUITE: Ciphersuite = Ciphersuite::MLS_128_MLKEM768X25519_CHACHA20POLY1305_SHA384_MLDSA44;

const MESSAGES_PER_EPOCH: u32 = 50;
const EPOCH_MS: u64 = 10 * 60 * 1000;
/// A message sent just before the other side changed keys still opens.
const PAST_EPOCHS: usize = 1;

#[derive(Debug, thiserror::Error)]
#[error("the other side sent something that does not belong to this conversation: {0}")]
pub struct Rejected(&'static str);

/// Keys of one person: the signature key and what MLS keeps between messages.
struct Keyring {
    crypto: CryptoProvider,
    storage: MemoryStorage,
    signature: SignatureKeyPair,
}

impl OpenMlsProvider for Keyring {
    type CryptoProvider = CryptoProvider;
    type RandProvider = CryptoProvider;
    type StorageProvider = MemoryStorage;

    fn storage(&self) -> &MemoryStorage {
        &self.storage
    }

    fn crypto(&self) -> &CryptoProvider {
        &self.crypto
    }

    fn rand(&self) -> &CryptoProvider {
        &self.crypto
    }
}

impl Keyring {
    fn new() -> Self {
        Self {
            crypto: crypto(),
            storage: MemoryStorage::default(),
            signature: SignatureKeyPair::new(SUITE.signature_algorithm())
                .expect("the suite has a signature the library knows"),
        }
    }

    fn credential(&self, seat: Seat) -> CredentialWithKey {
        CredentialWithKey {
            credential: BasicCredential::new(identity(seat).to_vec()).into(),
            signature_key: self.signature.to_public_vec().into(),
        }
    }

    fn keep_invite_secret(&self, room: &[u8; ROOM_ID_BYTES], secret: &Key) -> Result<(), Rejected> {
        invite_psk(room).store(self, &**secret).map_err(|_| Rejected("the invite secret"))
    }

    /// The key of the conversation already has it mixed in. Whoever takes the device later does not
    /// find it.
    fn forget_invite_secret(&self, room: &[u8; ROOM_ID_BYTES]) -> Result<(), Rejected> {
        self.storage.delete_psk(invite_psk(room).psk()).map_err(|_| Rejected("the invite secret"))
    }

    fn save(&self) -> (Vec<device::Entry>, Vec<u8>) {
        let entries = self.storage.values.read().expect("nobody panics while holding the storage");
        let entries = entries
            .iter()
            .map(|(key, value)| device::Entry { key: key.clone(), value: value.clone() })
            .collect();
        let signature = self.signature.tls_serialize_detached().expect("a key pair has a format");
        (entries, signature)
    }

    fn restore(saved: &device::Group) -> Option<Self> {
        let entries = saved.entries.iter().map(|e| (e.key.clone(), e.value.clone())).collect();
        let storage = MemoryStorage { values: std::sync::RwLock::new(entries) };
        let signature = SignatureKeyPair::tls_deserialize_exact_bytes(&saved.signature_key).ok()?;
        Some(Self { crypto: crypto(), storage, signature })
    }
}

fn crypto() -> CryptoProvider {
    CryptoProvider::new().expect("the device has a source of randomness")
}

fn identity(seat: Seat) -> &'static [u8] {
    if seat == Seat::Host { b"host" } else { b"guest" }
}

fn invite_psk(room: &[u8; ROOM_ID_BYTES]) -> PreSharedKeyId {
    // The nonce only has to be unique per use, and a room uses its secret once.
    let nonce = crate::keys::derive::<48>(room, "psk nonce", b"");
    PreSharedKeyId::external(b"ersa invite".to_vec(), nonce.to_vec())
}

/// The guest between handing over the lock and receiving the welcome.
pub struct WaitingGuest(Keyring);

impl WaitingGuest {
    /// Creates the guest's one-time lock: only this vault opens what is closed with it.
    pub fn new() -> (Self, Vec<u8>) {
        let keyring = Keyring::new();
        let bundle = KeyPackage::builder()
            .build(SUITE, &keyring, &keyring.signature, keyring.credential(Seat::Guest))
            .expect("the suite is supported");
        let lock = bundle.key_package().tls_serialize_detached().expect("a lock has a format");
        (Self(keyring), lock)
    }

    pub fn save(&self) -> device::Group {
        let (entries, signature_key) = self.0.save();
        device::Group { entries, signature_key, ..device::Group::default() }
    }

    pub fn restore(saved: &device::Group) -> Option<Self> {
        Keyring::restore(saved).map(Self)
    }

    pub fn join(
        self,
        room: &[u8; ROOM_ID_BYTES],
        invite_secret: &Key,
        welcome: &[u8],
        now_ms: u64,
    ) -> Result<Group, Rejected> {
        let keyring = self.0;
        keyring.keep_invite_secret(room, invite_secret)?;
        let message = MlsMessageIn::tls_deserialize_exact_bytes(welcome)
            .map_err(|_| Rejected("the welcome"))?;
        let MlsMessageBodyIn::Welcome(welcome) = message.extract() else {
            return Err(Rejected("the welcome"));
        };
        let config = MlsGroupJoinConfig::builder()
            .use_ratchet_tree_extension(true)
            .wire_format_policy(PURE_CIPHERTEXT_WIRE_FORMAT_POLICY)
            .max_past_epochs(PAST_EPOCHS)
            .build();
        let group = StagedWelcome::new_from_welcome(&keyring, &config, welcome, None)
            .and_then(|staged| staged.into_group(&keyring))
            .map_err(|_| Rejected("the welcome"))?;
        if group.group_id().as_slice() != room
            || group.ciphersuite() != SUITE
            || group.members().count() != 2
        {
            return Err(Rejected("the group"));
        }
        keyring.forget_invite_secret(room)?;
        Ok(Group::new(keyring, group, Seat::Guest, now_ms))
    }
}

pub struct Group {
    keyring: Keyring,
    mls: MlsGroup,
    seat: Seat,
    messages_in_epoch: u32,
    epoch_started_ms: u64,
}

impl Group {
    /// Opens the conversation for the one guest it will ever have. Returns the welcome.
    pub fn open(
        room: &[u8; ROOM_ID_BYTES],
        invite_secret: &Key,
        guest_lock: &[u8],
        now_ms: u64,
    ) -> Result<(Self, Vec<u8>), Rejected> {
        let keyring = Keyring::new();
        let lock = KeyPackageIn::tls_deserialize_exact_bytes(guest_lock)
            .map_err(|_| Rejected("the lock"))?
            .validate(keyring.crypto(), ProtocolVersion::Mls10)
            .map_err(|_| Rejected("the lock"))?;
        if lock.ciphersuite() != SUITE {
            return Err(Rejected("the lock"));
        }
        keyring.keep_invite_secret(room, invite_secret)?;

        let config = MlsGroupCreateConfig::builder()
            .ciphersuite(SUITE)
            .use_ratchet_tree_extension(true)
            .wire_format_policy(PURE_CIPHERTEXT_WIRE_FORMAT_POLICY)
            .max_past_epochs(PAST_EPOCHS)
            .build();
        let mut mls = MlsGroup::new_with_group_id(
            &keyring,
            &keyring.signature,
            &config,
            GroupId::from_slice(room),
            keyring.credential(Seat::Host),
        )
        .map_err(|_| Rejected("the group"))?;
        let welcome = mls
            .commit_builder()
            .propose_adds([lock])
            .propose_psks([invite_psk(room)])
            .map_err(|_| Rejected("the invite secret"))?
            .load_psks(keyring.storage())
            .map_err(|_| Rejected("the invite secret"))?
            .build(keyring.rand(), keyring.crypto(), &keyring.signature, |_| true)
            .map_err(|_| Rejected("the lock"))?
            .stage_commit(&keyring)
            .map_err(|_| Rejected("the lock"))?
            .to_welcome_msg()
            .and_then(|welcome| welcome.to_bytes().ok())
            .ok_or(Rejected("the welcome"))?;
        mls.merge_pending_commit(&keyring).map_err(|_| Rejected("the group"))?;
        keyring.forget_invite_secret(room)?;
        Ok((Self::new(keyring, mls, Seat::Host, now_ms), welcome))
    }

    fn new(keyring: Keyring, mls: MlsGroup, seat: Seat, now_ms: u64) -> Self {
        Self { keyring, mls, seat, messages_in_epoch: 0, epoch_started_ms: now_ms }
    }

    pub fn save(&self) -> device::Group {
        let (entries, signature_key) = self.keyring.save();
        device::Group {
            id: self.mls.group_id().to_vec(),
            entries,
            signature_key,
            messages_in_epoch: self.messages_in_epoch,
            epoch_started_ms: self.epoch_started_ms,
        }
    }

    pub fn restore(saved: &device::Group, seat: Seat) -> Option<Self> {
        let keyring = Keyring::restore(saved)?;
        let mls = MlsGroup::load(keyring.storage(), &GroupId::from_slice(&saved.id)).ok()??;
        Some(Self {
            keyring,
            mls,
            seat,
            messages_in_epoch: saved.messages_in_epoch,
            epoch_started_ms: saved.epoch_started_ms,
        })
    }

    /// Unique to this group and moment; equal on both sides only if nobody is in the middle.
    pub fn authenticator(&self) -> Vec<u8> {
        self.mls.epoch_authenticator().as_slice().to_vec()
    }

    pub fn seal(&mut self, content: &[u8]) -> Vec<u8> {
        self.messages_in_epoch += 1;
        self.mls
            .create_message(&self.keyring, &self.keyring.signature, content)
            .ok()
            .and_then(|message| message.to_bytes().ok())
            .expect("an active group without pending changes always seals")
    }

    /// Returns the content, or nothing when the other side only changed keys.
    pub fn open_message(&mut self, bytes: &[u8], now_ms: u64) -> Result<Option<Vec<u8>>, Rejected> {
        let message = MlsMessageIn::tls_deserialize_exact_bytes(bytes)
            .ok()
            .and_then(|message| message.try_into_protocol_message().ok())
            .ok_or(Rejected("a message"))?;
        let processed =
            self.mls.process_message(&self.keyring, message).map_err(|_| Rejected("a message"))?;
        match processed.into_content() {
            ProcessedMessageContent::ApplicationMessage(content) => {
                self.messages_in_epoch += 1;
                Ok(Some(content.into_bytes()))
            }
            ProcessedMessageContent::StagedCommitMessage(commit)
                if !self.my_turn() && only_changes_keys(&commit) =>
            {
                self.mls
                    .merge_staged_commit(&self.keyring, *commit)
                    .map_err(|_| Rejected("a change of keys"))?;
                self.start_epoch(now_ms);
                Ok(None)
            }
            // Nobody else may enter, leave or change the group.
            _ => Err(Rejected("a change of the group")),
        }
    }

    /// Changes keys when it is this side's turn and the epoch had enough messages or time.
    pub fn change_keys_if_due(&mut self, now_ms: u64) -> Option<Vec<u8>> {
        let old = now_ms.saturating_sub(self.epoch_started_ms) >= EPOCH_MS;
        let due =
            self.messages_in_epoch >= MESSAGES_PER_EPOCH || (old && self.messages_in_epoch > 0);
        (due && self.my_turn()).then(|| self.change_keys(now_ms))
    }

    /// When time alone will make a change due, for whoever has the turn.
    pub fn next_change_ms(&self) -> Option<u64> {
        (self.my_turn() && self.messages_in_epoch > 0).then_some(self.epoch_started_ms + EPOCH_MS)
    }

    fn change_keys(&mut self, now_ms: u64) -> Vec<u8> {
        let keyring = &self.keyring;
        let commit = self
            .mls
            .commit_builder()
            .force_self_update(true)
            .load_psks(keyring.storage())
            .ok()
            .and_then(|builder| {
                builder
                    .build(keyring.rand(), keyring.crypto(), &keyring.signature, |_| true)
                    .ok()?
                    .stage_commit(keyring)
                    .ok()?
                    .commit()
                    .to_bytes()
                    .ok()
            })
            .expect("a member may always change its own keys");
        self.mls.merge_pending_commit(keyring).expect("the change was just prepared");
        self.start_epoch(now_ms);
        commit
    }

    fn my_turn(&self) -> bool {
        let guest_turn = self.mls.epoch().as_u64() % 2 == 1;
        guest_turn == (self.seat == Seat::Guest)
    }

    fn start_epoch(&mut self, now_ms: u64) {
        self.messages_in_epoch = 0;
        self.epoch_started_ms = now_ms;
    }
}

fn only_changes_keys(commit: &StagedCommit) -> bool {
    commit.update_path_leaf_node().is_some() && commit.queued_proposals().next().is_none()
}

#[cfg(test)]
mod tests {
    use super::*;

    const ROOM: [u8; ROOM_ID_BYTES] = [4; ROOM_ID_BYTES];

    fn secret(byte: u8) -> Key {
        Key::new([byte; 32])
    }

    pub fn pair() -> (Group, Group) {
        let (guest, lock) = WaitingGuest::new();
        let (host, welcome) = Group::open(&ROOM, &secret(1), &lock, 0).unwrap();
        let guest = guest.join(&ROOM, &secret(1), &welcome, 0).unwrap();
        (host, guest)
    }

    fn passes(from: &mut Group, to: &mut Group) {
        let sealed = from.seal(b"hello");
        assert_eq!(to.open_message(&sealed, 0).unwrap().unwrap(), b"hello");
    }

    #[test]
    fn both_sides_talk_and_share_the_authenticator() {
        let (mut host, mut guest) = pair();
        assert_eq!(host.authenticator(), guest.authenticator());
        passes(&mut host, &mut guest);
        passes(&mut guest, &mut host);
    }

    #[test]
    fn the_welcome_does_not_open_without_the_invite_and_the_code() {
        let (guest, lock) = WaitingGuest::new();
        let (_, welcome) = Group::open(&ROOM, &secret(1), &lock, 0).unwrap();
        assert!(guest.join(&ROOM, &secret(2), &welcome, 0).is_err());
    }

    #[test]
    fn a_changed_or_repeated_message_is_refused() {
        let (mut host, mut guest) = pair();
        let sealed = host.seal(b"hello");
        let mut changed = sealed.clone();
        let position = changed.len() - 40;
        changed[position] ^= 1;
        assert!(guest.open_message(&changed, 0).is_err());
        assert!(guest.open_message(&sealed, 0).is_ok());
        assert!(guest.open_message(&sealed, 0).is_err());
    }

    #[test]
    fn the_two_take_turns_changing_keys() {
        let (mut host, mut guest) = pair();
        for round in 0..6 {
            for _ in 0..MESSAGES_PER_EPOCH {
                passes(&mut host, &mut guest);
            }
            let (mine, theirs) =
                if round % 2 == 0 { (&mut guest, &mut host) } else { (&mut host, &mut guest) };
            assert!(theirs.change_keys_if_due(0).is_none(), "it is not their turn");
            // Something they sent before hearing about the change still opens.
            let late = theirs.seal(b"late");
            let change = mine.change_keys_if_due(0).expect("fifty messages are enough");
            assert_eq!(mine.open_message(&late, 0).unwrap().unwrap(), b"late");
            assert!(theirs.open_message(&change, 0).unwrap().is_none());
            assert_eq!(host.authenticator(), guest.authenticator());
        }
    }

    #[test]
    fn old_keys_do_not_stay_behind() {
        /// What the vault keeps, by name, and the size of the private keys among it.
        fn kept(group: &Group) -> (Vec<String>, usize) {
            let mut names = Vec::new();
            let mut private_keys = 0;
            for entry in group.save().entries {
                let name = String::from_utf8_lossy(&entry.key);
                let name = name.split('{').next().unwrap_or_default().to_owned();
                if name == "EpochKeyPairs" {
                    private_keys += entry.value.len();
                }
                names.push(name);
            }
            names.sort();
            (names, private_keys)
        }

        let (mut host, mut guest) = pair();
        let mut change = |guest_turn: bool| {
            (0..MESSAGES_PER_EPOCH).for_each(|_| passes(&mut host, &mut guest));
            let (mine, theirs) =
                if guest_turn { (&mut guest, &mut host) } else { (&mut host, &mut guest) };
            let change = mine.change_keys_if_due(0).unwrap();
            theirs.open_message(&change, 0).unwrap();
            [kept(&host), kept(&guest)]
        };
        let early = change(true);
        let late = [false, true].repeat(4).into_iter().map(&mut change).last().unwrap();
        for ((early, before), (late, after)) in early.into_iter().zip(late) {
            assert_eq!(early, late);
            assert!(early.iter().all(|name| name != "Psk"), "the invite secret");
            assert!(before > 0 && after < before * 11 / 10, "{before} bytes became {after}");
        }
    }

    #[test]
    fn time_also_changes_keys_but_only_if_somebody_talked() {
        let (mut host, mut guest) = pair();
        assert!(guest.change_keys_if_due(EPOCH_MS).is_none());
        passes(&mut host, &mut guest);
        assert!(guest.change_keys_if_due(EPOCH_MS - 1).is_none());
        assert!(guest.change_keys_if_due(EPOCH_MS).is_some());
    }

    #[test]
    fn a_change_out_of_turn_is_refused() {
        let (mut host, mut guest) = pair();
        let change = host.change_keys(0);
        assert!(guest.open_message(&change, 0).is_err());
    }

    #[test]
    fn old_keys_are_gone_after_two_changes() {
        let (mut host, mut guest) = pair();
        let recorded = host.seal(b"recorded");
        let change = guest.change_keys(0);
        host.open_message(&change, 0).unwrap();
        let change = host.change_keys(0);
        guest.open_message(&change, 0).unwrap();
        assert!(guest.open_message(&recorded, 0).is_err());
    }

    #[test]
    fn a_saved_group_goes_on_where_it_stopped() {
        let (mut host, mut guest) = pair();
        passes(&mut host, &mut guest);
        let mut host = Group::restore(&host.save(), Seat::Host).unwrap();
        let mut guest = Group::restore(&guest.save(), Seat::Guest).unwrap();
        passes(&mut host, &mut guest);
        passes(&mut guest, &mut host);
        let change = guest.change_keys(0);
        host.open_message(&change, 0).unwrap();
        passes(&mut host, &mut guest);
    }

    #[test]
    fn a_waiting_guest_survives_a_reload() {
        let (guest, lock) = WaitingGuest::new();
        let guest = WaitingGuest::restore(&guest.save()).unwrap();
        let (mut host, welcome) = Group::open(&ROOM, &secret(1), &lock, 0).unwrap();
        let mut guest = guest.join(&ROOM, &secret(1), &welcome, 0).unwrap();
        passes(&mut host, &mut guest);
    }
}
