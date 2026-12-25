//! What the vault leaves on the device, so a conversation survives a reload.
//!
//! The key is split: one half stays here, the other with the server, which forgets it one hour
//! after the person leaves. Neither half opens anything alone.

use chacha20poly1305::{
    KeyInit, XChaCha20Poly1305,
    aead::{Aead, Payload},
};

use crate::keys;

const NONCE: usize = 24;

pub struct DeviceSeal(XChaCha20Poly1305);

impl DeviceSeal {
    pub fn new(device_share: &[u8], server_share: &[u8]) -> Self {
        let key = keys::derive::<32>(&[device_share, server_share].concat(), "device", b"");
        Self(XChaCha20Poly1305::new((&*key).into()))
    }

    /// The name of the record goes into the seal, so records cannot be swapped.
    pub fn seal(&self, name: &str, bytes: &[u8]) -> Vec<u8> {
        let nonce: [u8; NONCE] = keys::random();
        let sealed = self
            .0
            .encrypt((&nonce).into(), Payload { msg: bytes, aad: name.as_bytes() })
            .expect("a record is far below the limit of the cipher");
        [&nonce[..], &sealed].concat()
    }

    pub fn open(&self, name: &str, sealed: &[u8]) -> Option<Vec<u8>> {
        let (nonce, body) = sealed.split_first_chunk::<NONCE>()?;
        self.0.decrypt(nonce.into(), Payload { msg: body, aad: name.as_bytes() }).ok()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_record_needs_both_halves_and_its_own_name() {
        let seal = DeviceSeal::new(&[1; 32], &[2; 32]);
        let sealed = seal.seal("state", b"secret");
        assert_eq!(seal.open("state", &sealed).unwrap(), b"secret");
        assert!(seal.open("message", &sealed).is_none());
        assert!(DeviceSeal::new(&[1; 32], &[0; 32]).open("state", &sealed).is_none());
        assert!(DeviceSeal::new(&[0; 32], &[2; 32]).open("state", &sealed).is_none());
    }
}
