//! The two doors of the vault in the browser: one for the conversation, one for voice and video.

use tsify::{Ts, Tsify};
use wasm_bindgen::prelude::*;

use crate::{
    api::{Effects, Input, MediaKeys, Records},
    invite::Invite,
    keys::Key,
    media::{MediaKind, MediaOpener, MediaSealer},
    session::{self, Session},
};

#[wasm_bindgen(start)]
fn start() {
    console_error_panic_hook::set_once();
}

#[wasm_bindgen]
pub struct Vault {
    session: Session,
}

#[wasm_bindgen]
impl Vault {
    /// Opens a new conversation, waiting for somebody.
    pub fn host(needs_code: bool) -> Self {
        Self { session: Session::host(needs_code) }
    }

    /// Whether an invite asks for the spoken code. Nothing is returned when the link is broken.
    #[wasm_bindgen(js_name = inviteNeedsCode)]
    pub fn invite_needs_code(fragment: &str) -> Option<bool> {
        Invite::from_fragment(fragment).ok().map(|invite| invite.needs_code)
    }

    /// Enters with an invite. Nothing is returned when the link is broken.
    pub fn guest(fragment: &str, code: &str) -> Option<Self> {
        Session::guest(fragment, code).ok().map(|session| Self { session })
    }

    /// What to ask the server before `restore`, knowing only what is readable on the device.
    #[wasm_bindgen(js_name = returnRequest)]
    pub fn return_request(locator: &[u8]) -> Option<Vec<u8>> {
        session::return_request(locator)
    }

    /// Rebuilds a conversation. Nothing is returned when what was kept does not open.
    pub fn restore(
        locator: &[u8],
        reply: &[u8],
        records: Ts<Records>,
        now_ms: f64,
    ) -> Result<Option<Self>, JsError> {
        let records = records.to_rust()?.0;
        let session = Session::restore(locator, reply, &records, now_ms as u64);
        Ok(session.map(|session| Self { session }))
    }

    pub fn locator(&self) -> Vec<u8> {
        self.session.locator()
    }

    pub fn handle(&mut self, input: Ts<Input>, now_ms: f64) -> Result<Ts<Effects>, JsError> {
        Ok(Effects(self.session.handle(input.to_rust()?, now_ms as u64)).into_ts()?)
    }

    #[wasm_bindgen(js_name = sealPiece)]
    pub fn seal_piece(&self, transfer: &str, index: u32, bytes: &[u8]) -> Option<Vec<u8>> {
        self.session.seal_piece(transfer, index, bytes)
    }

    #[wasm_bindgen(js_name = openPiece)]
    pub fn open_piece(&self, transfer: &str, index: u32, sealed: &[u8]) -> Option<Vec<u8>> {
        self.session.open_piece(transfer, index, sealed)
    }
}

/// Encrypts what leaves a call and opens what arrives.
#[wasm_bindgen]
pub struct MediaCipher {
    seal_audio: MediaSealer,
    seal_video: MediaSealer,
    open_audio: MediaOpener,
    open_video: MediaOpener,
}

#[wasm_bindgen]
impl MediaCipher {
    /// Nothing is returned when a key has the wrong size.
    pub fn open(keys: Ts<MediaKeys>) -> Option<Self> {
        let keys = keys.to_rust().ok()?;
        let key = |bytes: Vec<u8>| bytes.try_into().ok().map(Key::new);
        Some(Self {
            seal_audio: MediaSealer::new(&key(keys.send_audio)?, MediaKind::Audio)?,
            seal_video: MediaSealer::new(&key(keys.send_video)?, MediaKind::Video)?,
            open_audio: MediaOpener::new(&key(keys.receive_audio)?)?,
            open_video: MediaOpener::new(&key(keys.receive_video)?)?,
        })
    }

    #[wasm_bindgen(js_name = sealAudio)]
    pub fn seal_audio(&mut self, frame: &[u8]) -> Option<Vec<u8>> {
        self.seal_audio.seal(frame, false)
    }

    #[wasm_bindgen(js_name = sealVideo)]
    pub fn seal_video(&mut self, frame: &[u8], key_frame: bool) -> Option<Vec<u8>> {
        self.seal_video.seal(frame, key_frame)
    }

    #[wasm_bindgen(js_name = openAudio)]
    pub fn open_audio(&mut self, sealed: &[u8]) -> Option<Vec<u8>> {
        self.open_audio.open(sealed)
    }

    #[wasm_bindgen(js_name = openVideo)]
    pub fn open_video(&mut self, sealed: &[u8]) -> Option<Vec<u8>> {
        self.open_video.open(sealed)
    }
}
