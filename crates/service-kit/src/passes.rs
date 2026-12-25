//! Passes: one-minute proofs that somebody holds a seat. Only `rooms` can issue them, because
//! only it may ask OpenBao for a signature; anybody can check them with the public key.

use std::{
    collections::BTreeMap,
    sync::{Arc, PoisonError, RwLock},
    time::{Duration, Instant},
};

use ed25519_dalek::{Signature, VerifyingKey};
use ersa_protocol::{
    Message, ROOM_ID_BYTES,
    passes::{Audience, Pass, Seat, SignedPass},
};

use crate::{
    bao::{Bao, BaoError},
    now_ms,
};

const KEY: &str = "passes";
/// Keeps a signature made for a pass from ever meaning something else.
const CONTEXT: &[u8] = b"ersa pass v1\0";
const LIFETIME_MS: u64 = 60_000;
/// How often a pass signed by an unknown key may make us look for new keys.
const LOOK_AGAIN: Duration = Duration::from_secs(10);

pub struct PassIssuer {
    bao: Arc<Bao>,
}

impl PassIssuer {
    pub fn new(bao: Arc<Bao>) -> Self {
        Self { bao }
    }

    pub async fn issue(
        &self,
        room_id: &[u8],
        seat: Seat,
        audience: Audience,
    ) -> Result<Vec<u8>, BaoError> {
        let pass = Pass {
            id: rand::random::<[u8; 16]>().to_vec(),
            room_id: room_id.to_vec(),
            seat: seat.into(),
            audience: audience.into(),
            expires_at_ms: now_ms() + LIFETIME_MS,
        }
        .encode_to_vec();
        let signature = self.bao.sign(KEY, &[CONTEXT, &pass].concat()).await?;
        let key_version = signature.key_version;
        Ok(SignedPass { pass, signature: signature.bytes, key_version }.encode_to_vec())
    }
}

pub struct PassVerifier {
    bao: Arc<Bao>,
    audience: Audience,
    keys: RwLock<Keys>,
}

struct Keys {
    by_version: BTreeMap<u32, VerifyingKey>,
    read_at: Instant,
}

impl PassVerifier {
    pub async fn new(bao: Arc<Bao>, audience: Audience) -> Result<Self, BaoError> {
        let keys = RwLock::new(read_keys(&bao).await?);
        Ok(Self { bao, audience, keys })
    }

    /// Returns the pass when it is genuine, meant for this service and still in time.
    pub async fn verify(&self, bytes: &[u8]) -> Option<Pass> {
        let signed = SignedPass::decode(bytes).ok()?;
        let key = match self.key(signed.key_version) {
            Some(key) => key,
            None => self.look_for(signed.key_version).await?,
        };
        let signature = Signature::from_slice(&signed.signature).ok()?;
        key.verify_strict(&[CONTEXT, &signed.pass].concat(), &signature).ok()?;
        let pass = Pass::decode(&signed.pass[..]).ok()?;
        let sound = pass.audience() == self.audience
            && pass.seat() != Seat::Unspecified
            && pass.room_id.len() == ROOM_ID_BYTES
            && pass.expires_at_ms > now_ms();
        sound.then_some(pass)
    }

    fn key(&self, version: u32) -> Option<VerifyingKey> {
        let keys = self.keys.read().unwrap_or_else(PoisonError::into_inner);
        keys.by_version.get(&version).copied()
    }

    /// The signing key changes from time to time; the new version appears here.
    async fn look_for(&self, version: u32) -> Option<VerifyingKey> {
        {
            let mut keys = self.keys.write().unwrap_or_else(PoisonError::into_inner);
            if keys.read_at.elapsed() < LOOK_AGAIN {
                return None;
            }
            keys.read_at = Instant::now();
        }
        let keys = read_keys(&self.bao).await.ok()?;
        *self.keys.write().unwrap_or_else(PoisonError::into_inner) = keys;
        self.key(version)
    }
}

async fn read_keys(bao: &Bao) -> Result<Keys, BaoError> {
    let found = bao.public_keys(KEY).await?;
    let by_version = found
        .into_iter()
        .map(|(version, bytes)| {
            let key = VerifyingKey::try_from(&bytes[..]).ok()?;
            Some((version, key))
        })
        .collect::<Option<_>>()
        .ok_or(BaoError::Unexpected)?;
    Ok(Keys { by_version, read_at: Instant::now() })
}
