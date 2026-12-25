//! Challenges that the server recognises without having to remember them.

use base64ct::{Base64, Encoding};
use ersa_protocol::{effort, rooms::ChallengeReply};
use ersa_service_kit::now_ms;
use hmac::{Hmac, KeyInit, Mac};
use sha2::Sha256;

const LIFETIME_MS: u64 = 2 * 60 * 1000;
const RANDOM: usize = 16;
const EXPIRY: usize = 8;

pub struct Challenges {
    mac: Hmac<Sha256>,
    difficulty: u32,
}

impl Challenges {
    /// The key is shared by every copy of the service.
    pub fn new(key: &str, difficulty: u32) -> Self {
        let key = Base64::decode_vec(key).unwrap_or_else(|_| key.as_bytes().to_vec());
        let mac = Hmac::new_from_slice(&key).expect("HMAC takes a key of any size");
        Self { mac, difficulty }
    }

    pub fn issue(&self) -> ChallengeReply {
        let mut challenge = rand::random::<[u8; RANDOM]>().to_vec();
        challenge.extend((now_ms() + LIFETIME_MS).to_be_bytes());
        let seal = self.mac.clone().chain_update(&challenge).finalize().into_bytes();
        challenge.extend(seal);
        ChallengeReply { challenge, difficulty: self.difficulty }
    }

    /// The answer includes the room, so repeating it opens nothing new.
    pub fn accepts(&self, challenge: &[u8], room_id: &[u8], answer: u64) -> bool {
        let Some((body, seal)) = challenge.split_at_checked(RANDOM + EXPIRY) else { return false };
        let genuine = self.mac.clone().chain_update(body).verify_slice(seal).is_ok();
        let expiry = body[RANDOM..].try_into().map_or(0, u64::from_be_bytes);
        genuine
            && expiry > now_ms()
            && effort::is_solved(challenge, room_id, self.difficulty, answer)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_our_own_challenges_are_accepted() {
        let ours = Challenges::new("our key", 8);
        let theirs = Challenges::new("another key", 8);
        let challenge = ours.issue().challenge;
        let answer = effort::solve(&challenge, b"room", 8);
        assert!(ours.accepts(&challenge, b"room", answer));
        assert!(!theirs.accepts(&challenge, b"room", answer));
        assert!(!ours.accepts(&challenge[1..], b"room", answer));
        assert!(!ours.accepts(b"", b"room", answer));
    }

    #[test]
    fn an_old_challenge_is_refused() {
        let ours = Challenges::new("our key", 0);
        let mut old = rand::random::<[u8; RANDOM]>().to_vec();
        old.extend((now_ms() - 1).to_be_bytes());
        old.extend(ours.mac.clone().chain_update(&old).finalize().into_bytes());
        assert!(!ours.accepts(&old, b"room", 0));
    }
}
