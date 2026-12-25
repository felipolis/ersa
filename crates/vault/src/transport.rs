//! Carries letters of any size inside envelopes that all look the same.
//!
//! Works like a tiny TCP between the two vaults: numbered envelopes, delivered in order, kept by
//! the sender until the other vault confirms them. The server sees 4,096 random bytes and a
//! number. This layer hides sizes and kinds; the conversation itself is protected by MLS.

use std::collections::BTreeMap;

use chacha20poly1305::{
    KeyInit, XChaCha20Poly1305,
    aead::{Aead, Payload},
};
use ersa_protocol::{ENVELOPE_BYTES, ROOM_ID_BYTES, device, passes::Seat};

use crate::keys::{self, Key};

const NONCE: usize = 24;
const TAG: usize = 16;
const PLAIN: usize = ENVELOPE_BYTES - NONCE - TAG;
/// Confirmation (8), last envelope of the letter or not (1), length (2).
const HEADER: usize = 11;
const ROOM_IN_ENVELOPE: usize = PLAIN - HEADER;
/// Envelopes that arrived before their turn and may wait in memory.
const EARLY: u64 = 1024;
/// No letter is larger than this; more is somebody trying to fill the memory.
const LETTER: usize = 256 * 1024;

pub struct Envelope {
    pub number: u64,
    pub sealed: Vec<u8>,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Arrival {
    /// Letters completed by this envelope, in order.
    pub letters: Vec<Vec<u8>>,
    /// Whether the other vault is owed a confirmation.
    pub owes_confirmation: bool,
}

pub struct Transport {
    cipher: XChaCha20Poly1305,
    room: [u8; ROOM_ID_BYTES],
    seat: Seat,
    last_sent: u64,
    last_received: u64,
    /// Last of our envelopes that the other vault confirmed.
    acknowledged: u64,
    partial: Vec<u8>,
    early: BTreeMap<u64, Vec<u8>>,
}

impl Transport {
    pub fn new(key: &Key, room: [u8; ROOM_ID_BYTES], seat: Seat) -> Self {
        Self {
            cipher: XChaCha20Poly1305::new((&**key).into()),
            room,
            seat,
            last_sent: 0,
            last_received: 0,
            acknowledged: 0,
            partial: Vec::new(),
            early: BTreeMap::new(),
        }
    }

    pub fn restore(mut self, saved: &device::Transport) -> Self {
        self.last_sent = saved.last_sent;
        self.last_received = saved.last_received;
        self.acknowledged = saved.acknowledged;
        self.partial.clone_from(&saved.partial);
        self
    }

    pub fn save(&self) -> device::Transport {
        device::Transport {
            last_sent: self.last_sent,
            last_received: self.last_received,
            acknowledged: self.acknowledged,
            partial: self.partial.clone(),
        }
    }

    pub fn last_sent(&self) -> u64 {
        self.last_sent
    }

    pub fn last_received(&self) -> u64 {
        self.last_received
    }

    pub fn acknowledged(&self) -> u64 {
        self.acknowledged
    }

    pub fn seal(&mut self, letter: &[u8]) -> Vec<Envelope> {
        let parts = letter.chunks(ROOM_IN_ENVELOPE);
        let last = parts.len().saturating_sub(1);
        parts.enumerate().map(|(i, part)| self.envelope(part, i == last)).collect()
    }

    /// An envelope that only confirms what arrived.
    pub fn confirmation(&mut self) -> Envelope {
        self.envelope(&[], false)
    }

    fn envelope(&mut self, part: &[u8], last: bool) -> Envelope {
        self.last_sent += 1;
        let mut plain = [0; PLAIN];
        plain[..8].copy_from_slice(&self.last_received.to_le_bytes());
        plain[8] = u8::from(last);
        plain[9..HEADER].copy_from_slice(&(part.len() as u16).to_le_bytes());
        plain[HEADER..HEADER + part.len()].copy_from_slice(part);

        let nonce: [u8; NONCE] = keys::random();
        let context = self.context(self.seat, self.last_sent);
        let sealed = self
            .cipher
            .encrypt((&nonce).into(), Payload { msg: &plain, aad: &context })
            .expect("an envelope is far below the limit of the cipher");
        Envelope { number: self.last_sent, sealed: [&nonce[..], &sealed].concat() }
    }

    /// Takes an envelope from the other vault. Returns nothing when it is not genuine.
    pub fn open(&mut self, number: u64, sealed: &[u8]) -> Option<Arrival> {
        if number <= self.last_received {
            // It was sent again because our confirmation got lost.
            return Some(Arrival { owes_confirmation: true, ..Arrival::default() });
        }
        if number > self.last_received + EARLY || sealed.len() != ENVELOPE_BYTES {
            return None;
        }
        let (nonce, body) = sealed.split_first_chunk::<NONCE>()?;
        let context = self.context(other(self.seat), number);
        let plain = self.cipher.decrypt(nonce.into(), Payload { msg: body, aad: &context }).ok()?;
        self.early.insert(number, plain);

        let mut arrival = Arrival::default();
        while let Some(plain) = self.early.remove(&(self.last_received + 1)) {
            self.last_received += 1;
            self.read(&plain, &mut arrival);
        }
        Some(arrival)
    }

    fn read(&mut self, plain: &[u8], arrival: &mut Arrival) {
        let confirmed = u64::from_le_bytes(plain[..8].try_into().expect("the header has a size"));
        self.acknowledged = self.acknowledged.max(confirmed.min(self.last_sent));
        let length = usize::from(u16::from_le_bytes([plain[9], plain[10]]));
        let Some(part) = plain.get(HEADER..HEADER + length) else { return };
        if part.is_empty() {
            return;
        }
        arrival.owes_confirmation = true;
        if self.partial.len() + part.len() > LETTER {
            self.partial.clear();
            return;
        }
        self.partial.extend_from_slice(part);
        if plain[8] != 0 {
            arrival.letters.push(std::mem::take(&mut self.partial));
        }
    }

    fn context(&self, from: Seat, number: u64) -> [u8; ROOM_ID_BYTES + 9] {
        let mut context = [0; ROOM_ID_BYTES + 9];
        context[..ROOM_ID_BYTES].copy_from_slice(&self.room);
        context[ROOM_ID_BYTES] = from as u8;
        context[ROOM_ID_BYTES + 1..].copy_from_slice(&number.to_le_bytes());
        context
    }
}

pub fn other(seat: Seat) -> Seat {
    if seat == Seat::Host { Seat::Guest } else { Seat::Host }
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    fn pair() -> (Transport, Transport) {
        let key = Key::new([5; 32]);
        (Transport::new(&key, [1; 16], Seat::Host), Transport::new(&key, [1; 16], Seat::Guest))
    }

    #[test]
    fn every_envelope_has_the_same_size() {
        let (mut host, _) = pair();
        for size in [1, 200, 4045, 4046, 20_000] {
            assert!(host.seal(&vec![7; size]).iter().all(|e| e.sealed.len() == ENVELOPE_BYTES));
        }
        assert_eq!(host.confirmation().sealed.len(), ENVELOPE_BYTES);
    }

    #[test]
    fn a_changed_or_misplaced_envelope_is_refused() {
        let (mut host, mut guest) = pair();
        let mut envelope = host.seal(b"hello").remove(0);
        assert!(guest.open(2, &envelope.sealed).is_none(), "under another number");
        assert!(host.open(1, &envelope.sealed).is_none(), "sent back to its author");
        envelope.sealed[2000] ^= 1;
        assert!(guest.open(1, &envelope.sealed).is_none(), "changed");
        envelope.sealed[2000] ^= 1;
        assert_eq!(guest.open(1, &envelope.sealed).unwrap().letters, [b"hello"]);
    }

    #[test]
    fn a_repeated_envelope_is_confirmed_again_but_not_read_again() {
        let (mut host, mut guest) = pair();
        let envelope = host.seal(b"once").remove(0);
        assert_eq!(guest.open(1, &envelope.sealed).unwrap().letters.len(), 1);
        let again = guest.open(1, &envelope.sealed).unwrap();
        assert!(again.letters.is_empty() && again.owes_confirmation);
    }

    #[test]
    fn a_confirmation_reaches_the_sender_and_asks_for_nothing_back() {
        let (mut host, mut guest) = pair();
        for envelope in host.seal(&[1; 9000]) {
            guest.open(envelope.number, &envelope.sealed).unwrap();
        }
        let confirmation = guest.confirmation();
        let arrival = host.open(confirmation.number, &confirmation.sealed).unwrap();
        assert_eq!(arrival, Arrival::default());
        assert_eq!(host.acknowledged(), 3);
    }

    #[test]
    fn a_letter_that_never_ends_does_not_fill_the_memory() {
        let (mut host, mut guest) = pair();
        for _ in 0..200 {
            let envelope = host.envelope(&[1; ROOM_IN_ENVELOPE], false);
            guest.open(envelope.number, &envelope.sealed).unwrap();
            assert!(guest.partial.len() <= LETTER);
        }
    }

    proptest! {
        #[test]
        fn letters_arrive_whole_and_in_order_whatever_the_network_does(
            letters in prop::collection::vec(prop::collection::vec(any::<u8>(), 1..12_000), 1..8),
            shuffle in any::<u64>(),
        ) {
            let (mut host, mut guest) = pair();
            let mut sent: Vec<_> = letters.iter().flat_map(|l| host.seal(l)).collect();
            let repeated: Vec<_> = sent.iter().map(|e| Envelope { number: e.number, sealed: e.sealed.clone() }).collect();
            sent.extend(repeated);
            sent.sort_by_key(|e| keys::sha256(&(e.number ^ shuffle).to_le_bytes()));
            let arrived: Vec<_> = sent.iter()
                .flat_map(|e| guest.open(e.number, &e.sealed).unwrap().letters)
                .collect();
            prop_assert_eq!(arrived, letters);
        }
    }
}
