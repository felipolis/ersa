//! Derivation, comparison and randomness. Every key of the vault is born here.

use hkdf::Hkdf;
use hmac::{Hmac, KeyInit, Mac};
use sha2::{Digest, Sha256, Sha384};
use zeroize::Zeroizing;

pub type Key = Zeroizing<[u8; 32]>;

/// Derives a key that only serves for what `label` says.
pub fn derive<const N: usize>(secret: &[u8], label: &str, context: &[u8]) -> Zeroizing<[u8; N]> {
    let mut key = Zeroizing::new([0; N]);
    Hkdf::<Sha384>::new(None, secret)
        .expand_multi_info(&[b"ersa/v1/", label.as_bytes(), b"/", context], &mut *key)
        .expect("every key is far below the limit of HKDF");
    key
}

pub fn random<const N: usize>() -> [u8; N] {
    let mut bytes = [0; N];
    getrandom::fill(&mut bytes).expect("the device has a source of randomness");
    bytes
}

pub fn sha256(bytes: &[u8]) -> [u8; 32] {
    Sha256::digest(bytes).into()
}

pub fn tag(key: &[u8], message: &[u8]) -> [u8; 48] {
    mac(key, message).finalize().into_bytes().into()
}

/// Compares in constant time.
pub fn tag_matches(key: &[u8], message: &[u8], tag: &[u8]) -> bool {
    mac(key, message).verify_slice(tag).is_ok()
}

fn mac(key: &[u8], message: &[u8]) -> Hmac<Sha384> {
    let mut mac = Hmac::<Sha384>::new_from_slice(key).expect("HMAC takes keys of any size");
    mac.update(message);
    mac
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_label_or_a_context_changes_the_key() {
        let key = derive::<32>(b"secret", "one", b"");
        assert_ne!(*key, *derive::<32>(b"secret", "two", b""));
        assert_ne!(*key, *derive::<32>(b"secret", "one", b"room"));
        assert_eq!(*key, *derive::<32>(b"secret", "one", b""));
    }

    #[test]
    fn a_tag_only_matches_its_message() {
        let good = tag(b"key", b"message");
        assert!(tag_matches(b"key", b"message", &good));
        assert!(!tag_matches(b"key", b"another", &good));
        assert!(!tag_matches(b"other", b"message", &good));
        assert!(!tag_matches(b"key", b"message", &good[..20]));
    }
}
