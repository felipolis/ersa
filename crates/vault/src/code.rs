//! The spoken code: six digits checked by CPace, so whoever watches learns nothing and whoever
//! guesses gets one try per exchange.
//!
//! The guest opens the exchange, the host answers, and the guest proves first. The host only
//! shows something that depends on the code after that proof, and counts every wrong one.

use cpace::{CPace, ChannelIdentifier, NoAD, SessionAD, UnverifiedNegotiation};
use ersa_protocol::ROOM_ID_BYTES;

use crate::keys::{self, Key};

pub const TRIES: u32 = 3;
const DIGITS: usize = 6;
const CODES: u32 = 1_000_000;

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
#[error("the codes are different")]
pub struct WrongCode;

/// Draws a code. Values above the last full million are drawn again, so every code is as likely.
pub fn draw() -> String {
    loop {
        let value = u32::from_le_bytes(keys::random());
        if value < u32::MAX - u32::MAX % CODES {
            return format!("{:0DIGITS$}", value % CODES);
        }
    }
}

pub fn is_well_formed(code: &str) -> bool {
    code.len() == DIGITS && code.bytes().all(|b| b.is_ascii_digit())
}

/// The guest's side, between opening the exchange and hearing back.
pub struct GuestExchange(CPace);

/// The host's side, between answering and receiving the proof.
pub struct HostExchange(UnverifiedNegotiation);

impl GuestExchange {
    pub fn open(code: &str, room: &[u8; ROOM_ID_BYTES]) -> (Self, Vec<u8>) {
        let session_id = keys::random();
        let exchange = start(&session_id, code, room, &SessionAD { session_id });
        let share = exchange.message().to_vec();
        (Self(exchange), share)
    }

    /// Returns the key and the proof that goes to the host.
    pub fn finish(self, host_share: Vec<u8>) -> Result<(Key, Vec<u8>), WrongCode> {
        let (negotiation, _) =
            self.0.initiator_process_message::<NoAD>(host_share).map_err(|_| WrongCode)?;
        Ok((code_key(&negotiation.isk), negotiation.tag().to_vec()))
    }
}

impl HostExchange {
    pub fn answer(
        code: &str,
        room: &[u8; ROOM_ID_BYTES],
        guest_share: Vec<u8>,
    ) -> Result<(Self, Vec<u8>), WrongCode> {
        let (message, ad) =
            CPace::responder_process_message::<SessionAD>(guest_share).map_err(|_| WrongCode)?;
        let negotiation =
            message.finish(start(&ad.session_id, code, room, &NoAD {})).map_err(|_| WrongCode)?;
        let share = negotiation.own_message().to_vec();
        Ok((Self(negotiation), share))
    }

    pub fn verify(self, proof: &[u8]) -> Result<Key, WrongCode> {
        self.0.verify_tag(proof).map(|isk| code_key(&isk)).map_err(|_| WrongCode)
    }
}

fn start<T: cpace::NetworkEncoder>(
    session_id: &[u8; 16],
    code: &str,
    room: &[u8; ROOM_ID_BYTES],
    ad: &T,
) -> CPace {
    let channel =
        ChannelIdentifier { id_a: b"ersa guest", id_b: b"ersa host", extra_context: &[room] };
    CPace::new(session_id, code.as_bytes(), &channel, ad)
        .expect("the device has a source of randomness")
}

fn code_key(shared: &[u8]) -> Key {
    keys::derive(shared, "code", b"")
}

#[cfg(test)]
mod tests {
    use super::*;

    const ROOM: [u8; ROOM_ID_BYTES] = [3; ROOM_ID_BYTES];

    fn exchange(guest_code: &str, host_code: &str) -> (Key, Result<Key, WrongCode>) {
        let (guest, share) = GuestExchange::open(guest_code, &ROOM);
        let (host, share) = HostExchange::answer(host_code, &ROOM, share).unwrap();
        let (key, proof) = guest.finish(share).unwrap();
        (key, host.verify(&proof))
    }

    #[test]
    fn equal_codes_give_equal_keys() {
        let (guest, host) = exchange("042917", "042917");
        assert_eq!(*guest, *host.unwrap());
    }

    #[test]
    fn a_wrong_code_is_noticed_by_the_host() {
        assert_eq!(exchange("042918", "042917").1.unwrap_err(), WrongCode);
    }

    #[test]
    fn the_same_code_in_another_room_does_not_help() {
        let (guest, share) = GuestExchange::open("042917", &[9; ROOM_ID_BYTES]);
        let (host, share) = HostExchange::answer("042917", &ROOM, share).unwrap();
        let (_, proof) = guest.finish(share).unwrap();
        assert!(host.verify(&proof).is_err());
    }

    #[test]
    fn garbage_is_refused() {
        assert!(HostExchange::answer("042917", &ROOM, vec![1, 2, 3]).is_err());
        assert!(GuestExchange::open("042917", &ROOM).0.finish(vec![0; 32]).is_err());
    }

    #[test]
    fn drawn_codes_have_six_digits() {
        assert!((0..500).all(|_| is_well_formed(&draw())));
        assert!(!is_well_formed("12345"));
        assert!(!is_well_formed("12345a"));
    }
}
