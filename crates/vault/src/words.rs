//! The four check words, for invites without a spoken code.
//!
//! The host promises its number (sends the hash) before seeing the guest's, so somebody in the
//! middle gets a single chance in sixteen million, instead of trying until the words match.

use crate::keys;

/// The words of the Matrix specification, chosen to look and sound different. The screen holds
/// their pictures and names: <https://spec.matrix.org/latest/client-server-api/#sas-method-emoji>
pub const LIST: usize = 64;
pub const COUNT: usize = 4;

pub fn promise(number: &[u8; 32]) -> [u8; 32] {
    keys::sha256(number)
}

/// Positions in the list. `authenticator` is unique to the group both sides believe they are in.
pub fn pick(authenticator: &[u8], host: &[u8], guest: &[u8]) -> [u8; COUNT] {
    let context = [host, guest].concat();
    let bytes = keys::derive::<COUNT>(authenticator, "words", &context);
    bytes.map(|byte| byte % LIST as u8)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn any_difference_changes_the_words() {
        let words = pick(b"group", &[1; 32], &[2; 32]);
        assert!(words.iter().all(|w| usize::from(*w) < LIST));
        assert_eq!(words, pick(b"group", &[1; 32], &[2; 32]));
        assert_ne!(words, pick(b"other", &[1; 32], &[2; 32]));
        assert_ne!(words, pick(b"group", &[3; 32], &[2; 32]));
        assert_ne!(words, pick(b"group", &[1; 32], &[3; 32]));
    }
}
