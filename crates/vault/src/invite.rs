//! The secret inside the invite link and everything that comes out of it.

use base64ct::{Base64UrlUnpadded, Encoding};
use ersa_protocol::ROOM_ID_BYTES;
use zeroize::Zeroizing;

use crate::keys::{self, Key};

const VERSION: u8 = 1 << 4;
const NEEDS_CODE: u8 = 1;

/// What travels after the `#` of the link. Browsers never send that part to a server.
#[derive(Clone)]
pub struct Invite {
    pub secret: Key,
    /// Only a hint for the guest's screen: whether the code is required is up to the host's vault.
    pub needs_code: bool,
}

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
#[error("the link is incomplete or was changed")]
pub struct BrokenLink;

impl Invite {
    pub fn new(needs_code: bool) -> Self {
        Self { secret: Zeroizing::new(keys::random()), needs_code }
    }

    pub fn from_fragment(fragment: &str) -> Result<Self, BrokenLink> {
        let mut bytes = Zeroizing::new([0; 33]);
        let decoded = Base64UrlUnpadded::decode(fragment.trim_start_matches('#'), &mut *bytes)
            .map_err(|_| BrokenLink)?;
        let (head, secret) = decoded.split_first().ok_or(BrokenLink)?;
        if head & !NEEDS_CODE != VERSION {
            return Err(BrokenLink);
        }
        Ok(Self {
            secret: Zeroizing::new(secret.try_into().map_err(|_| BrokenLink)?),
            needs_code: head & NEEDS_CODE != 0,
        })
    }

    pub fn fragment(&self) -> String {
        let mut bytes = Zeroizing::new([0; 33]);
        bytes[0] = VERSION | if self.needs_code { NEEDS_CODE } else { 0 };
        bytes[1..].copy_from_slice(&*self.secret);
        Base64UrlUnpadded::encode_string(&*bytes)
    }

    pub fn room_id(&self) -> [u8; ROOM_ID_BYTES] {
        *keys::derive(&*self.secret, "room", b"")
    }

    /// Shown once to the server, which only knows its hash until then.
    pub fn entry_proof(&self) -> Key {
        keys::derive(&*self.secret, "entry", b"")
    }

    /// Hides from the server what each envelope is. It is not what protects the conversation.
    pub fn envelope_key(&self) -> Key {
        keys::derive(&*self.secret, "envelopes", b"")
    }

    /// Joins the link and the spoken code: MLS mixes it into the key of the conversation.
    pub fn group_secret(&self, code_key: &Key) -> Key {
        keys::derive(&*self.with_code(code_key), "group", b"")
    }

    /// Proves that the guest's lock came from whoever has the link and the code.
    pub fn lock_key(&self, code_key: &Key) -> Key {
        keys::derive(&*self.with_code(code_key), "lock", b"")
    }

    fn with_code(&self, code_key: &Key) -> Zeroizing<[u8; 64]> {
        let mut both = Zeroizing::new([0; 64]);
        both[..32].copy_from_slice(&*self.secret);
        both[32..].copy_from_slice(&**code_key);
        both
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_link_survives_the_trip() {
        for needs_code in [true, false] {
            let invite = Invite::new(needs_code);
            let read = Invite::from_fragment(&format!("#{}", invite.fragment())).unwrap();
            assert_eq!(*read.secret, *invite.secret);
            assert_eq!(read.needs_code, needs_code);
        }
    }

    #[test]
    fn a_broken_link_is_refused() {
        let good = Invite::new(true).fragment();
        for broken in [
            "",
            "#",
            "hello",
            &good[..good.len() - 1],
            &format!("{good}A"),
            &format!("Z{}", &good[1..]),
        ] {
            assert!(Invite::from_fragment(broken).is_err(), "{broken}");
        }
    }

    #[test]
    fn every_secret_that_comes_out_of_the_link_is_different() {
        let invite = Invite::new(true);
        let none = Key::default();
        let code = Zeroizing::new([7; 32]);
        let all = [
            invite.entry_proof(),
            invite.envelope_key(),
            invite.group_secret(&none),
            invite.group_secret(&code),
            invite.lock_key(&none),
            invite.lock_key(&code),
        ];
        for (i, a) in all.iter().enumerate() {
            assert!(all[i + 1..].iter().all(|b| **a != **b));
        }
    }
}
