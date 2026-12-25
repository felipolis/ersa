//! Files on the move. The receiver asks and the sender answers, so a file that was interrupted
//! goes on from the first piece still missing.

use std::fmt::Write;

use ersa_protocol::{
    FILE_LIMIT_BYTES, KEY_BYTES, PIECES_IN_TRANSIT, TRANSFER_ID_BYTES,
    conversation::{FileCancel, FileDone, FileOffer, FileRequest, content},
    device::{self, TransferStage, stored_message},
    relay::{Piece, PieceReceived, client_frame},
};

use super::{Session, connection::Connection, memory::MessageKey};
use crate::{
    api::{Effect, FileStage},
    files, keys,
};

/// Pictures up to this size arrive by themselves; the rest waits for a click.
const AUTOMATIC_BYTES: u64 = 10 * 1024 * 1024;
/// Kinds that the browser draws without running anything.
const PICTURES: [&str; 5] = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"];
const NAME_LIMIT: usize = 200;
const STALLED_MS: u64 = 8000;
/// How often the progress of a file goes to the device.
const SAVE_EVERY: u32 = 16;

pub struct Transfer {
    offer: FileOffer,
    mine: bool,
    pub stage: FileStage,
    /// Pieces that are safely on the receiving side.
    pub done: u32,
    /// Next piece to send, or to accept.
    next: u32,
    /// Whether pieces are flowing right now.
    flowing: bool,
    last_piece_ms: u64,
}

impl Transfer {
    fn new(offer: FileOffer, mine: bool, stage: FileStage) -> Self {
        Self { offer, mine, stage, done: 0, next: 0, flowing: false, last_piece_ms: 0 }
    }

    fn pieces(&self) -> u32 {
        files::pieces(self.offer.size)
    }

    fn key(&self) -> MessageKey {
        MessageKey { mine: self.mine, id: self.offer.message }
    }

    fn is_arriving(&self) -> bool {
        !self.mine && self.stage == FileStage::Moving
    }

    pub fn next_moment(&self, connection: &Connection) -> Option<u64> {
        let waiting = self.is_arriving() && connection.present;
        waiting.then_some(self.last_piece_ms + STALLED_MS)
    }

    pub fn save(&self) -> Option<device::Transfer> {
        let stage = match self.stage {
            FileStage::Preparing => return None,
            FileStage::Offered => TransferStage::Offered,
            FileStage::Moving => TransferStage::Moving,
            FileStage::Done => TransferStage::Done,
            FileStage::Cancelled => TransferStage::Cancelled,
        };
        Some(device::Transfer {
            offer: Some(self.offer.clone()),
            mine: self.mine,
            stage: stage.into(),
            done: self.done,
        })
    }
}

impl Session {
    pub fn restore_transfer(&mut self, saved: &device::Transfer) {
        let Some(offer) = saved.offer.clone() else { return };
        let stage = match saved.stage() {
            TransferStage::Moving => FileStage::Moving,
            TransferStage::Done => FileStage::Done,
            TransferStage::Cancelled => FileStage::Cancelled,
            TransferStage::Offered | TransferStage::Unspecified => FileStage::Offered,
        };
        let id = offer.transfer.clone();
        let done = saved.done;
        let transfer = Transfer { done, next: done, ..Transfer::new(offer, saved.mine, stage) };
        self.transfers.insert(id, transfer);
    }

    /// Ours: draws a key and asks the device to seal every piece before anything is offered.
    pub fn prepare_file(&mut self, name: String, media: String, size: u64, now_ms: u64) {
        if size == 0 || size > FILE_LIMIT_BYTES {
            return;
        }
        let offer = FileOffer {
            message: self.next_message(),
            transfer: keys::random::<TRANSFER_ID_BYTES>().to_vec(),
            key: keys::random::<KEY_BYTES>().to_vec(),
            name: name.chars().take(NAME_LIMIT).collect(),
            kind: media.chars().take(NAME_LIMIT).collect(),
            size,
        };
        let id = offer.transfer.clone();
        let transfer = Transfer::new(offer.clone(), true, FileStage::Preparing);
        self.step
            .effects
            .push(Effect::PrepareFile { transfer: self::name(&id), pieces: transfer.pieces() });
        let key = transfer.key();
        self.transfers.insert(id, transfer);
        self.remember(key, now_ms, stored_message::Body::File(offer));
    }

    pub fn offer_prepared_file(&mut self, transfer: &str, now_ms: u64) {
        let Some(transfer) = id(transfer).and_then(|id| self.transfers.get_mut(&id)) else {
            return;
        };
        if transfer.stage != FileStage::Preparing {
            return;
        }
        transfer.stage = FileStage::Offered;
        let (key, offer) = (transfer.key(), transfer.offer.clone());
        let envelope = self.say(content::Kind::FileOffer(offer), now_ms);
        self.marks.push((envelope, key.id));
        self.show_message(key);
    }

    pub fn seal_piece(&self, transfer: &str, index: u32, bytes: &[u8]) -> Option<Vec<u8>> {
        let transfer = self.transfers.get(&id(transfer)?)?;
        // A position is only sealed once, or its nonce would repeat.
        (transfer.stage == FileStage::Preparing)
            .then(|| files::seal(&transfer.offer, index, bytes))
            .flatten()
    }

    pub fn open_piece(&self, transfer: &str, index: u32, sealed: &[u8]) -> Option<Vec<u8>> {
        files::open(&self.transfers.get(&id(transfer)?)?.offer, index, sealed)
    }

    pub fn receive_offer(&mut self, mut offer: FileOffer, sent_at_ms: u64, now_ms: u64) {
        let sound = offer.transfer.len() == TRANSFER_ID_BYTES
            && offer.key.len() == KEY_BYTES
            && (1..=FILE_LIMIT_BYTES).contains(&offer.size)
            && offer.name.chars().count() <= NAME_LIMIT
            && offer.kind.chars().count() <= NAME_LIMIT
            && !self.transfers.contains_key(&offer.transfer);
        let key = MessageKey::theirs(offer.message);
        if !sound || self.messages.contains_key(&key) {
            return;
        }
        offer.name = readable(&offer.name);
        let automatic = offer.size <= AUTOMATIC_BYTES && PICTURES.contains(&offer.kind.as_str());
        let id = offer.transfer.clone();
        self.transfers.insert(id.clone(), Transfer::new(offer.clone(), false, FileStage::Offered));
        self.remember(key, sent_at_ms, stored_message::Body::File(offer));
        if automatic {
            self.accept_file(&name(&id), now_ms);
        }
    }

    pub fn accept_file(&mut self, transfer: &str, now_ms: u64) {
        let Some(id) = id(transfer) else { return };
        let Some(transfer) = self.transfers.get_mut(&id) else { return };
        if transfer.mine || transfer.stage != FileStage::Offered {
            return;
        }
        transfer.stage = FileStage::Moving;
        let key = transfer.key();
        self.show_message(key);
        self.request_file(&id, now_ms);
    }

    fn request_file(&mut self, id: &[u8], now_ms: u64) {
        let Some(transfer) = self.transfers.get_mut(id) else { return };
        transfer.next = transfer.done;
        transfer.last_piece_ms = now_ms;
        let from = transfer.done;
        self.say(content::Kind::FileRequest(FileRequest { transfer: id.to_vec(), from }), now_ms);
    }

    /// Goes on with the files that were arriving when the connection fell.
    pub fn resume_files(&mut self, now_ms: u64) {
        if !self.connection.present {
            return;
        }
        let arriving: Vec<_> = self
            .transfers
            .iter()
            .filter(|(_, transfer)| transfer.is_arriving())
            .map(|(id, _)| id.clone())
            .collect();
        for id in arriving {
            self.request_file(&id, now_ms);
        }
    }

    pub fn pause_files(&mut self) {
        for transfer in self.transfers.values_mut() {
            transfer.flowing = false;
        }
    }

    pub fn ask_again_for_stalled_files(&mut self, now_ms: u64) {
        let stalled: Vec<_> = self
            .transfers
            .iter()
            .filter(|(_, t)| t.next_moment(&self.connection).is_some_and(|at| at <= now_ms))
            .map(|(id, _)| id.clone())
            .collect();
        for id in stalled {
            self.request_file(&id, now_ms);
        }
    }

    /// The other side wants our pieces, starting from the first one it misses.
    pub fn send_from(&mut self, request: &FileRequest) {
        let Some(transfer) = self.transfers.get_mut(&request.transfer) else { return };
        let ready = matches!(transfer.stage, FileStage::Offered | FileStage::Moving);
        if !transfer.mine || !ready || request.from >= transfer.pieces() {
            return;
        }
        transfer.stage = FileStage::Moving;
        transfer.done = request.from;
        transfer.next = request.from;
        transfer.flowing = true;
        let key = transfer.key();
        self.show_message(key);
        self.read_next_pieces(&request.transfer);
    }

    fn read_next_pieces(&mut self, id: &[u8]) {
        let Some(transfer) = self.transfers.get_mut(id) else { return };
        let limit = (transfer.done + PIECES_IN_TRANSIT).min(transfer.pieces());
        while transfer.flowing && transfer.next < limit {
            let index = transfer.next;
            self.step.effects.push(Effect::ReadPiece { transfer: name(id), index });
            transfer.next += 1;
        }
    }

    pub fn send_piece(&mut self, transfer: &str, index: u32, sealed: Vec<u8>) {
        let Some(id) = id(transfer) else { return };
        let flowing = self.transfers.get(&id).is_some_and(|transfer| transfer.flowing);
        if flowing && self.connection.is_online() {
            let piece = Piece { transfer: id, index, sealed };
            self.step.frames.push(client_frame::Kind::Piece(piece));
        }
    }

    pub fn note_piece_received(&mut self, received: &PieceReceived) {
        let Some(transfer) = self.transfers.get_mut(&received.transfer) else { return };
        if !transfer.mine || !transfer.flowing || received.index >= transfer.next {
            return;
        }
        transfer.done = transfer.done.max(received.index + 1);
        let key = transfer.key();
        self.show_message(key);
        self.read_next_pieces(&received.transfer);
    }

    pub fn receive_piece(&mut self, piece: Piece, now_ms: u64) {
        let Some(transfer) = self.transfers.get_mut(&piece.transfer) else { return };
        if !transfer.is_arriving() || piece.index != transfer.next {
            return;
        }
        // Never keeps something that will not open later.
        if files::open(&transfer.offer, piece.index, &piece.sealed).is_none() {
            return;
        }
        transfer.next += 1;
        transfer.last_piece_ms = now_ms;
        self.step.effects.push(Effect::StorePiece {
            transfer: name(&piece.transfer),
            index: piece.index,
            sealed: piece.sealed,
        });
    }

    /// A piece is safe on the device: only now the sender may forget it.
    pub fn keep_piece(&mut self, transfer: &str, index: u32, now_ms: u64) {
        let Some(id) = id(transfer) else { return };
        let Some(transfer) = self.transfers.get_mut(&id) else { return };
        if !transfer.is_arriving() || index != transfer.done {
            return;
        }
        transfer.done += 1;
        let complete = transfer.done == transfer.pieces();
        if complete {
            transfer.stage = FileStage::Done;
        }
        self.step.changed |= complete || transfer.done.is_multiple_of(SAVE_EVERY);
        let key = transfer.key();
        self.show_message(key);
        if self.connection.is_online() {
            let received = PieceReceived { transfer: id.clone(), index };
            self.step.frames.push(client_frame::Kind::PieceReceived(received));
        }
        if complete {
            self.say(content::Kind::FileDone(FileDone { transfer: id }), now_ms);
        }
    }

    pub fn finish_sent_file(&mut self, id: &[u8]) {
        let Some(transfer) = self.transfers.get_mut(id).filter(|t| t.mine) else { return };
        transfer.stage = FileStage::Done;
        transfer.flowing = false;
        transfer.done = transfer.pieces();
        let key = transfer.key();
        self.show_message(key);
    }

    pub fn cancel_file(&mut self, transfer: &str, now_ms: u64) {
        let Some(id) = id(transfer) else { return };
        let Some(stage) = self.transfers.get(&id).map(|transfer| transfer.stage) else { return };
        if matches!(stage, FileStage::Done | FileStage::Cancelled) {
            return;
        }
        self.drop_file(&id);
        if stage != FileStage::Preparing {
            self.say(content::Kind::FileCancel(FileCancel { transfer: id }), now_ms);
        }
    }

    pub fn drop_file(&mut self, id: &[u8]) {
        let Some(transfer) = self.transfers.get_mut(id) else { return };
        if matches!(transfer.stage, FileStage::Done | FileStage::Cancelled) {
            return;
        }
        transfer.stage = FileStage::Cancelled;
        transfer.flowing = false;
        let key = transfer.key();
        self.step.changed = true;
        self.step.effects.push(Effect::DropPieces { transfer: name(id) });
        self.show_message(key);
    }
}

/// The transfer as text, for the device's storage and for the screen.
/// Without the invisible characters that turn the text around: with them `photo\u{202e}gpj.exe`
/// looks like `photoexe.jpg`.
fn readable(name: &str) -> String {
    let turns = |c: &char| matches!(c, '\u{061c}' | '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}');
    name.chars().filter(|c| !c.is_control() && !turns(c)).collect()
}

pub fn name(id: &[u8]) -> String {
    id.iter().fold(String::new(), |mut name, byte| {
        let _ = write!(name, "{byte:02x}");
        name
    })
}

fn id(name: &str) -> Option<Vec<u8>> {
    (name.len() == TRANSFER_ID_BYTES * 2)
        .then(|| {
            (0..name.len()).step_by(2).map(|i| u8::from_str_radix(name.get(i..i + 2)?, 16).ok())
        })
        .and_then(Iterator::collect)
}
