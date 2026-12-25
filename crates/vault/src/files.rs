//! Files, cut into pieces of one size. Each file has its own key, which travels inside the
//! conversation; the pieces only pass through the server.

use aes_gcm::{
    Aes256Gcm, KeyInit,
    aead::{Aead, Payload},
};
use ersa_protocol::{PIECE_BYTES, SEALED_PIECE_BYTES, conversation::FileOffer};

pub fn pieces(size: u64) -> u32 {
    size.div_ceil(PIECE_BYTES as u64) as u32
}

/// Plain bytes of a piece: all of them are full, except the last.
fn length(size: u64, index: u32) -> usize {
    (size - u64::from(index) * PIECE_BYTES as u64).min(PIECE_BYTES as u64) as usize
}

pub fn seal(offer: &FileOffer, index: u32, bytes: &[u8]) -> Option<Vec<u8>> {
    if index >= pieces(offer.size) || bytes.len() != length(offer.size, index) {
        return None;
    }
    let mut piece = vec![0; PIECE_BYTES];
    piece[..bytes.len()].copy_from_slice(bytes);
    cipher(offer)?.encrypt(&nonce(index).into(), Payload { msg: &piece, aad: &context(offer) }).ok()
}

pub fn open(offer: &FileOffer, index: u32, sealed: &[u8]) -> Option<Vec<u8>> {
    if index >= pieces(offer.size) || sealed.len() != SEALED_PIECE_BYTES {
        return None;
    }
    let message = Payload { msg: sealed, aad: &context(offer) };
    let mut piece = cipher(offer)?.decrypt(&nonce(index).into(), message).ok()?;
    piece.truncate(length(offer.size, index));
    Some(piece)
}

fn cipher(offer: &FileOffer) -> Option<Aes256Gcm> {
    Aes256Gcm::new_from_slice(&offer.key).ok()
}

/// A key seals one file and each position once, so the position is a nonce that never repeats.
fn nonce(index: u32) -> [u8; 12] {
    let mut nonce = [0; 12];
    nonce[8..].copy_from_slice(&index.to_be_bytes());
    nonce
}

fn context(offer: &FileOffer) -> Vec<u8> {
    [&offer.transfer[..], &offer.size.to_le_bytes()].concat()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn offer(size: u64) -> FileOffer {
        FileOffer { transfer: vec![1; 16], key: vec![2; 32], size, ..FileOffer::default() }
    }

    #[test]
    fn a_file_comes_back_the_same_and_its_size_is_hidden() {
        let bytes: Vec<u8> = (0..150_000_u32).map(|i| i as u8).collect();
        let offer = offer(bytes.len() as u64);
        assert_eq!(pieces(offer.size), 3);
        let mut back = vec![];
        for (i, part) in bytes.chunks(PIECE_BYTES).enumerate() {
            let sealed = seal(&offer, i as u32, part).unwrap();
            assert_eq!(sealed.len(), SEALED_PIECE_BYTES);
            back.extend(open(&offer, i as u32, &sealed).unwrap());
        }
        assert_eq!(back, bytes);
    }

    #[test]
    fn a_piece_only_opens_whole_and_in_its_place() {
        let offer = offer(PIECE_BYTES as u64 * 2);
        let mut sealed = seal(&offer, 0, &[5; PIECE_BYTES]).unwrap();
        assert!(open(&offer, 1, &sealed).is_none(), "in another position");
        assert!(open(&FileOffer { size: 70_000, ..offer.clone() }, 0, &sealed).is_none());
        sealed[9] ^= 1;
        assert!(open(&offer, 0, &sealed).is_none(), "changed");
        assert!(seal(&offer, 2, &[5; PIECE_BYTES]).is_none(), "past the end");
        assert!(seal(&offer, 1, &[5; 10]).is_none(), "shorter than it should be");
    }
}
