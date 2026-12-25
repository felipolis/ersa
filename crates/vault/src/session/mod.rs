//! One conversation, from the invite to the end.
//!
//! [`Session::handle`] takes one thing that happened and returns the list of things to do. All
//! that is remembered goes to the device before anything goes to the network.

mod calls;
mod connection;
mod meeting;
mod memory;
mod talking;
mod transfers;
mod view;

#[cfg(test)]
mod tests;

use std::collections::BTreeMap;

use ersa_protocol::{
    KEY_BYTES, Message,
    conversation::{Letter, letter},
    device::{Locator, StoredMessage},
    passes::Seat,
    relay::{Envelope, client_frame},
    rooms::{CloseReason, CloseRequest},
};

use crate::{
    api::{Closed, ClosedReason, CodeStatus, Command, Effect, Input, Record, Route, View},
    code::{self, GuestExchange, HostExchange},
    device::DeviceSeal,
    group::{Group, WaitingGuest},
    invite::{BrokenLink, Invite},
    keys::{self, Key},
    transport::Transport,
};
pub use memory::return_request;

use calls::Call;
use connection::Connection;
use memory::MessageKey;
use talking::{TypingClock, Words};
use transfers::Transfer;

/// Confirmations wait a little, so one of them serves several messages.
const CONFIRMATION_DELAY_MS: u64 = 150;

pub struct Session {
    seat: Seat,
    invite: Invite,
    seat_key: [u8; KEY_BYTES],
    device_share: [u8; KEY_BYTES],
    server_share: [u8; KEY_BYTES],
    seal: DeviceSeal,
    stage: Stage,

    connection: Connection,
    transport: Transport,
    /// Our envelopes that the other vault has not confirmed.
    outbox: BTreeMap<u64, Vec<u8>>,
    confirm_at: Option<u64>,

    /// The spoken code: the host always knows it, the guest once it is typed.
    code: String,
    code_key: Key,
    code_status: CodeStatus,
    tries_left: u32,
    guest_exchange: Option<GuestExchange>,
    host_exchange: Option<HostExchange>,

    group: GroupState,
    contents_sent: u64,
    contents_received: u64,
    gap: bool,
    words: Option<Words>,

    messages: BTreeMap<MessageKey, StoredMessage>,
    last_message: u64,
    last_position: u64,
    /// Envelope that ends each message of ours still on its way: (envelope, message).
    marks: Vec<(u64, u64)>,
    delivered_mine: u64,
    seen_mine: u64,
    seen_theirs: u64,

    typing: TypingClock,

    transfers: BTreeMap<Vec<u8>, Transfer>,
    call: Option<Call>,

    step: Step,
    shown: Option<View>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Stage {
    /// Asking the server for a room, or for the free seat of one.
    Opening,
    /// Waiting for the two vaults to be introduced.
    Meeting,
    Open,
    Closed(Closed),
}

enum GroupState {
    None,
    /// The guest handed over the lock and waits for the welcome.
    Waiting(Box<WaitingGuest>),
    Open(Box<Group>),
}

/// What one call to [`Session::handle`] is preparing.
#[derive(Default)]
struct Step {
    changed: bool,
    puts: Vec<Record>,
    deletes: Vec<String>,
    /// Frames that may only leave after the device saved.
    frames: Vec<client_frame::Kind>,
    effects: Vec<Effect>,
}

impl Session {
    pub fn host(needs_code: bool) -> Self {
        let mut session = Self::new(Seat::Host, Invite::new(needs_code));
        if needs_code {
            session.code = code::draw();
        }
        session
    }

    pub fn guest(fragment: &str, code: &str) -> Result<Self, BrokenLink> {
        let mut session = Self::new(Seat::Guest, Invite::from_fragment(fragment)?);
        session.code = code.to_owned();
        Ok(session)
    }

    fn new(seat: Seat, invite: Invite) -> Self {
        let device_share = keys::random();
        let server_share = keys::random();
        Self {
            seat,
            seat_key: keys::random(),
            device_share,
            server_share,
            seal: DeviceSeal::new(&device_share, &server_share),
            stage: Stage::Opening,
            connection: Connection::default(),
            transport: Transport::new(&invite.envelope_key(), invite.room_id(), seat),
            invite,
            outbox: BTreeMap::new(),
            confirm_at: None,
            code: String::new(),
            code_key: Key::default(),
            code_status: CodeStatus::None,
            tries_left: code::TRIES,
            guest_exchange: None,
            host_exchange: None,
            group: GroupState::None,
            contents_sent: 0,
            contents_received: 0,
            gap: false,
            words: None,
            messages: BTreeMap::new(),
            last_message: 0,
            last_position: 0,
            marks: Vec::new(),
            delivered_mine: 0,
            seen_mine: 0,
            seen_theirs: 0,
            typing: TypingClock::default(),
            transfers: BTreeMap::new(),
            call: None,
            step: Step::default(),
            shown: None,
        }
    }

    /// What stays readable on the device. Opens nothing without the server's half.
    pub fn locator(&self) -> Vec<u8> {
        Locator {
            room_id: self.invite.room_id().to_vec(),
            seat_key: self.seat_key.to_vec(),
            device_share: self.device_share.to_vec(),
        }
        .encode_to_vec()
    }

    pub fn handle(&mut self, input: Input, now_ms: u64) -> Vec<Effect> {
        if !self.is_closed() {
            self.react(input, now_ms);
            self.keep_time(now_ms);
        }
        self.finish(now_ms)
    }

    fn react(&mut self, input: Input, now_ms: u64) {
        match input {
            Input::Start => self.start(now_ms),
            Input::Reply { route, status, body } => self.hear_reply(route, status, &body, now_ms),
            Input::Connected => self.introduce_connection(),
            Input::Disconnected => self.lose_connection(now_ms),
            Input::Frame { bytes } => self.hear_frame(&bytes, now_ms),
            Input::Tick => {}
            Input::Nudge => self.nudge(now_ms),
            Input::FilePrepared { transfer } => self.offer_prepared_file(&transfer, now_ms),
            Input::PieceRead { transfer, index, sealed } => {
                self.send_piece(&transfer, index, sealed)
            }
            Input::PieceStored { transfer, index } => self.keep_piece(&transfer, index, now_ms),
            Input::FileFailed { transfer } => self.cancel_file(&transfer, now_ms),
            Input::Command { command } => self.obey(command, now_ms),
        }
    }

    fn obey(&mut self, command: Command, now_ms: u64) {
        match command {
            Command::TryCode { code } => self.try_code(&code),
            Command::End => self.close(ClosedReason::Ended, true),
            Command::WordsDiffer => self.close(ClosedReason::Mismatch, true),
            Command::ConfirmWords => self.confirm_words(),
            // From here on, only between two people who are already talking.
            _ if self.stage != Stage::Open => {}
            Command::SendText { text } => self.send_text(text, now_ms),
            Command::Typing => self.tell_typing(now_ms),
            Command::Seen { up_to } => self.tell_seen(up_to, now_ms),
            Command::React { mine, message, emoji } => {
                self.react_to(mine, message, emoji, now_ms);
            }
            Command::OfferFile { name, media, size } => {
                self.prepare_file(name, media, size, now_ms)
            }
            Command::AcceptFile { transfer } => self.accept_file(&transfer, now_ms),
            Command::CancelFile { transfer } => self.cancel_file(&transfer, now_ms),
            Command::StartCall { video } => self.start_call(video, now_ms),
            Command::AcceptCall => self.accept_call(now_ms),
            Command::HangUp { reason } => self.hang_up(reason, now_ms),
            Command::AskCallAccess => self.ask_call_seat(),
            Command::DescribeCall { offer, sdp } => self.describe_call(offer, sdp, now_ms),
            Command::CallCandidate { candidate, mid, line } => {
                self.send_candidate(candidate, mid, line, now_ms);
            }
            Command::CallMedia { microphone, camera } => {
                self.tell_call_media(microphone, camera, now_ms);
            }
        }
    }

    /// Everything that happens because time passed.
    fn keep_time(&mut self, now_ms: u64) {
        if self.is_closed() {
            return;
        }
        if self.confirm_at.is_some_and(|at| at <= now_ms) {
            let envelope = self.transport.confirmation();
            self.dispatch(envelope.number, envelope.sealed);
        }
        if self.typing.theirs_until.is_some_and(|until| until <= now_ms) {
            self.typing.theirs_until = None;
        }
        self.change_keys_if_due(now_ms);
        self.ring_no_longer_than_needed(now_ms);
        self.ask_again_for_stalled_files(now_ms);
        self.leave_if_too_late(now_ms);
        self.notice_silence(now_ms);
        self.reconnect_if_due(now_ms);
    }

    fn next_moment(&self, now_ms: u64) -> Option<u64> {
        let group = match &self.group {
            GroupState::Open(group) => group.next_change_ms(),
            _ => None,
        };
        [
            self.confirm_at,
            self.typing.theirs_until,
            group,
            self.connection.next_moment(),
            self.call.as_ref().and_then(Call::next_moment),
            self.transfers.values().filter_map(|t| t.next_moment(&self.connection)).min(),
        ]
        .into_iter()
        .flatten()
        .min()
        .map(|at| at.max(now_ms + 1))
    }

    /// Turns the step into effects: save first, then send, then show.
    fn finish(&mut self, now_ms: u64) -> Vec<Effect> {
        let step = std::mem::take(&mut self.step);
        let mut effects = Vec::new();
        if !self.is_closed() {
            let mut puts = step.puts;
            if step.changed && self.stage != Stage::Opening {
                puts.push(self.save_state());
            }
            if !puts.is_empty() || !step.deletes.is_empty() {
                effects.push(Effect::Save { puts, deletes: step.deletes });
            }
        }
        effects.extend(step.frames.into_iter().map(connection::send));
        effects.extend(step.effects);

        let view = self.view(now_ms);
        if self.shown.as_ref() != Some(&view) {
            effects.push(Effect::View { view: Box::new(view.clone()) });
            self.shown = Some(view);
        }
        if !self.is_closed()
            && let Some(at_ms) = self.next_moment(now_ms)
        {
            effects.push(Effect::Wake { at_ms });
        }
        effects
    }

    /// Sends a letter to the other vault. Returns the number of its last envelope.
    fn post(&mut self, letter: letter::Kind) -> u64 {
        let letter = Letter { kind: Some(letter) }.encode_to_vec();
        for envelope in self.transport.seal(&letter) {
            self.dispatch(envelope.number, envelope.sealed);
        }
        self.transport.last_sent()
    }

    fn dispatch(&mut self, number: u64, sealed: Vec<u8>) {
        // Every envelope also confirms what arrived so far.
        self.confirm_at = None;
        self.put(&envelope_name(number), &sealed);
        if self.connection.may_send() {
            let sealed = sealed.clone();
            self.step.frames.push(client_frame::Kind::Envelope(Envelope { number, sealed }));
        }
        self.outbox.insert(number, sealed);
    }

    /// Forgets the envelopes that the other vault already has.
    fn drop_confirmed(&mut self) {
        let waiting = self.outbox.split_off(&(self.transport.acknowledged() + 1));
        for number in std::mem::replace(&mut self.outbox, waiting).into_keys() {
            self.step.deletes.push(envelope_name(number));
        }
        self.note_deliveries();
    }

    fn put(&mut self, name: &str, bytes: &[u8]) {
        self.step.changed = true;
        self.step.puts.push(Record { name: name.to_owned(), sealed: self.seal.seal(name, bytes) });
    }

    fn close(&mut self, reason: ClosedReason, by_me: bool) {
        if by_me {
            let reason = match reason {
                ClosedReason::Burned => CloseReason::Burned,
                ClosedReason::Mismatch => CloseReason::Mismatch,
                ClosedReason::Absent => CloseReason::Absent,
                _ => CloseReason::Ended,
            };
            let request = CloseRequest {
                room_id: self.invite.room_id().to_vec(),
                seat_key: self.seat_key.to_vec(),
                reason: reason.into(),
            };
            self.step
                .effects
                .push(Effect::Request { route: Route::Close, body: request.encode_to_vec() });
        }
        self.step.effects.extend([Effect::Disconnect, Effect::Erase]);
        self.stage = Stage::Closed(Closed { reason, by_me });

        // Nothing of the conversation stays in memory either.
        self.step.puts.clear();
        self.step.frames.clear();
        self.group = GroupState::None;
        self.code_key = Key::default();
        self.invite.secret = Key::default();
        self.code.clear();
        self.seat_key = [0; KEY_BYTES];
        self.device_share = [0; KEY_BYTES];
        self.server_share = [0; KEY_BYTES];
        self.words = None;
        self.messages.clear();
        self.outbox.clear();
        self.transfers.clear();
        self.call = None;
    }

    fn is_closed(&self) -> bool {
        matches!(self.stage, Stage::Closed(_))
    }
}

fn envelope_name(number: u64) -> String {
    format!("envelope/{number}")
}
