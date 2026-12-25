//! Voice and video, encrypted frame by frame with SFrame (RFC 9605) before WebRTC sees them.

use ersa_protocol::passes::Seat;
use sframe::{
    CipherSuite,
    frame::{
        EncryptedFrameView, MediaFrameView, MonotonicCounter,
        validation::{ReplayAttackProtection, Tolerance},
    },
    key::{DecryptionKey, EncryptionKey},
};

use crate::keys::{self, Key};

const SUITE: CipherSuite = CipherSuite::AesGcm256Sha512;
/// Frames that may arrive late before being taken for repeated ones.
const LATE_FRAMES: usize = 128;
/// A key serves a single stream, so there is nothing to tell apart.
const KEY_ID: u64 = 0;

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum MediaKind {
    Audio,
    Video,
}

/// Each direction and each kind has its own key, so two counters never share one.
pub fn stream_key(secret: &[u8], from: Seat, kind: MediaKind) -> Key {
    keys::derive(secret, "media", &[from as u8, kind as u8])
}

/// The first bytes stay readable because WebRTC needs them to split and join frames. They say
/// if the picture is complete and its size, and cannot be changed without being noticed.
fn readable(kind: MediaKind, key_frame: bool) -> usize {
    match (kind, key_frame) {
        (MediaKind::Audio, _) => 1,
        (MediaKind::Video, true) => 10,
        (MediaKind::Video, false) => 3,
    }
}

pub struct MediaSealer {
    key: EncryptionKey,
    counter: MonotonicCounter,
    kind: MediaKind,
}

impl MediaSealer {
    pub fn new(key: &Key, kind: MediaKind) -> Option<Self> {
        let key = EncryptionKey::derive_from(SUITE, KEY_ID, &**key).ok()?;
        Some(Self { key, counter: MonotonicCounter::default(), kind })
    }

    pub fn seal(&mut self, frame: &[u8], key_frame: bool) -> Option<Vec<u8>> {
        let readable = readable(self.kind, key_frame).min(frame.len());
        let (head, body) = frame.split_at(readable);
        let mut sealed = Vec::new();
        MediaFrameView::try_with_meta_data(&mut self.counter, body, head)
            .ok()?
            .encrypt_into(&self.key, &mut sealed)
            .ok()?;
        // The buffer already starts with the readable bytes; the receiver needs to know how many.
        sealed.push(readable as u8);
        Some(sealed)
    }
}

pub struct MediaOpener {
    key: DecryptionKey,
    replay: ReplayAttackProtection,
}

impl MediaOpener {
    pub fn new(key: &Key) -> Option<Self> {
        let key = DecryptionKey::derive_from(SUITE, KEY_ID, &**key).ok()?;
        Some(Self { key, replay: ReplayAttackProtection::new(KEY_ID, Tolerance::new(LATE_FRAMES)) })
    }

    pub fn open(&mut self, sealed: &[u8]) -> Option<Vec<u8>> {
        let (readable, rest) = sealed.split_last()?;
        let (head, body) = rest.split_at_checked(usize::from(*readable))?;
        let mut frame = Vec::new();
        EncryptedFrameView::try_with_meta_data(body, head)
            .ok()?
            .validated_decrypt_into(&self.key, &mut frame, &mut self.replay)
            .ok()?;
        Some(frame)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pair(kind: MediaKind) -> (MediaSealer, MediaOpener) {
        let key = stream_key(b"call", Seat::Host, kind);
        (MediaSealer::new(&key, kind).unwrap(), MediaOpener::new(&key).unwrap())
    }

    #[test]
    fn frames_come_back_the_same() {
        let (mut sealer, mut opener) = pair(MediaKind::Video);
        for (size, key_frame) in [(5000, true), (900, false), (3, false), (2, false)] {
            let frame: Vec<u8> = (0..size).map(|i| i as u8).collect();
            let sealed = sealer.seal(&frame, key_frame).unwrap();
            assert_eq!(opener.open(&sealed).unwrap(), frame);
        }
    }

    #[test]
    fn a_changed_or_repeated_frame_is_dropped() {
        let (mut sealer, mut opener) = pair(MediaKind::Video);
        let sealed = sealer.seal(&[7; 500], true).unwrap();
        for position in [0, 200, sealed.len() - 1] {
            let mut changed = sealed.clone();
            changed[position] ^= 1;
            assert!(opener.open(&changed).is_none(), "byte {position}");
        }
        assert!(opener.open(&sealed).is_some());
        assert!(opener.open(&sealed).is_none(), "repeated");
    }

    #[test]
    fn a_stream_does_not_open_with_the_key_of_another() {
        let mut sealer = pair(MediaKind::Audio).0;
        let sealed = sealer.seal(&[7; 80], false).unwrap();
        let others = [(Seat::Guest, MediaKind::Audio), (Seat::Host, MediaKind::Video)];
        for (seat, kind) in others {
            let mut opener = MediaOpener::new(&stream_key(b"call", seat, kind)).unwrap();
            assert!(opener.open(&sealed).is_none());
        }
    }
}
