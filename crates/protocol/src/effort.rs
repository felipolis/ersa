//! A small amount of work that makes opening thousands of rooms expensive, without asking the
//! person anything and without a third party watching.
//!
//! The work includes the room, so an answer opens that one room and no other.

use sha2::{Digest, Sha256};

/// Finds the number that, hashed with the challenge and the room, starts with enough zero bits.
pub fn solve(challenge: &[u8], room_id: &[u8], difficulty: u32) -> u64 {
    let start = start(challenge, room_id);
    (0..u64::MAX)
        .find(|answer| zeros(&start, *answer) >= difficulty)
        .expect("an answer exists long before the numbers run out")
}

pub fn is_solved(challenge: &[u8], room_id: &[u8], difficulty: u32, answer: u64) -> bool {
    zeros(&start(challenge, room_id), answer) >= difficulty
}

fn start(challenge: &[u8], room_id: &[u8]) -> Sha256 {
    Sha256::new_with_prefix(challenge).chain_update(room_id)
}

fn zeros(start: &Sha256, answer: u64) -> u32 {
    let hash = start.clone().chain_update(answer.to_le_bytes()).finalize();
    let mut first = [0; 8];
    first.copy_from_slice(&hash[..8]);
    u64::from_be_bytes(first).leading_zeros()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_answer_serves_one_room() {
        let answer = solve(b"challenge", b"room", 12);
        assert!(is_solved(b"challenge", b"room", 12, answer));
        assert!(!is_solved(b"challenge", b"other room", 12, answer));
        assert!(!is_solved(b"other challenge", b"room", 12, answer));
    }
}
