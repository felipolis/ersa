//! The vault against a guest whose math comes from another library, written by other people. If one
//! of the two were wrong about ML-KEM, ML-DSA or anything else in the suite, they would not
//! understand each other.

use openmls_rust_crypto::OpenMlsRustCrypto;

use super::*;

const ROOM: [u8; ROOM_ID_BYTES] = [4; ROOM_ID_BYTES];

struct Stranger {
    library: OpenMlsRustCrypto,
    signature: SignatureKeyPair,
    mls: Option<MlsGroup>,
}

impl Stranger {
    fn new() -> (Self, Vec<u8>) {
        let library = OpenMlsRustCrypto::default();
        let signature = SignatureKeyPair::new(SUITE.signature_algorithm()).unwrap();
        let credential = CredentialWithKey {
            credential: BasicCredential::new(identity(Seat::Guest).to_vec()).into(),
            signature_key: signature.to_public_vec().into(),
        };
        let bundle = KeyPackage::builder().build(SUITE, &library, &signature, credential).unwrap();
        let lock = bundle.key_package().tls_serialize_detached().unwrap();
        (Self { library, signature, mls: None }, lock)
    }

    fn join(&mut self, secret: &Key, welcome: &[u8]) {
        invite_psk(&ROOM).store(&self.library, &**secret).unwrap();
        let message = MlsMessageIn::tls_deserialize_exact_bytes(welcome).unwrap();
        let MlsMessageBodyIn::Welcome(welcome) = message.extract() else { panic!("no welcome") };
        let config = MlsGroupJoinConfig::builder()
            .use_ratchet_tree_extension(true)
            .wire_format_policy(PURE_CIPHERTEXT_WIRE_FORMAT_POLICY)
            .build();
        let staged = StagedWelcome::new_from_welcome(&self.library, &config, welcome, None);
        self.mls = Some(staged.unwrap().into_group(&self.library).unwrap());
    }

    fn mls(&mut self) -> &mut MlsGroup {
        self.mls.as_mut().expect("already in the group")
    }

    fn seal(&mut self, content: &[u8]) -> Vec<u8> {
        let mls = self.mls.as_mut().expect("already in the group");
        mls.create_message(&self.library, &self.signature, content).unwrap().to_bytes().unwrap()
    }

    fn open_message(&mut self, bytes: &[u8]) -> Option<Vec<u8>> {
        let mls = self.mls.as_mut().expect("already in the group");
        let message = MlsMessageIn::tls_deserialize_exact_bytes(bytes).unwrap();
        let message = message.try_into_protocol_message().unwrap();
        match mls.process_message(&self.library, message).unwrap().into_content() {
            ProcessedMessageContent::ApplicationMessage(content) => Some(content.into_bytes()),
            ProcessedMessageContent::StagedCommitMessage(commit) => {
                mls.merge_staged_commit(&self.library, *commit).unwrap();
                None
            }
            _ => panic!("not part of this conversation"),
        }
    }

    fn change_keys(&mut self) -> Vec<u8> {
        let mls = self.mls.as_mut().expect("already in the group");
        let builder = mls.commit_builder().force_self_update(true);
        let builder = builder.load_psks(self.library.storage()).unwrap();
        let change = builder
            .build(self.library.rand(), self.library.crypto(), &self.signature, |_| true)
            .unwrap()
            .stage_commit(&self.library)
            .unwrap()
            .commit()
            .to_bytes()
            .unwrap();
        mls.merge_pending_commit(&self.library).unwrap();
        change
    }
}

#[test]
fn a_second_library_understands_everything_the_vault_does() {
    let secret = Key::new([1; 32]);
    let (mut guest, lock) = Stranger::new();
    let (mut host, welcome) = Group::open(&ROOM, &secret, &lock, 0).unwrap();
    guest.join(&secret, &welcome);

    for round in 0..4 {
        assert_eq!(host.authenticator(), guest.mls().epoch_authenticator().as_slice());
        let sealed = host.seal(b"from the vault");
        assert_eq!(guest.open_message(&sealed).unwrap(), b"from the vault");
        let sealed = guest.seal(b"from the other library");
        assert_eq!(host.open_message(&sealed, 0).unwrap().unwrap(), b"from the other library");
        if round % 2 == 0 {
            let change = guest.change_keys();
            assert!(host.open_message(&change, 0).unwrap().is_none());
        } else {
            let change = host.change_keys(0);
            assert!(guest.open_message(&change).is_none());
        }
    }
}
