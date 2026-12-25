//! Reaching the server and staying reached.

use std::mem;

use ersa_protocol::{
    Message, effort,
    passes::Audience,
    relay::{
        ClientFrame, Envelope, Hello, Ping, Presence, Received, ServerFrame, client_frame, refused,
        server_frame,
    },
    rooms::{
        ChallengeReply, CloseReason, CreateRequest, JoinRequest, Problem, SeatReply, SeatRequest,
        problem,
    },
};

use super::{CONFIRMATION_DELAY_MS, Session, Stage};
use crate::{
    api::{ClosedReason, Effect, Route},
    keys,
};

const RETRIES_MS: [u64; 6] = [500, 1000, 2000, 4000, 8000, 15_000];
/// How long a conversation waits for somebody who left.
const ABSENCE_MS: u64 = 60 * 60 * 1000;
/// Silence after which we ask if the server is still there, and how long it has to answer.
const SILENCE_MS: u64 = 20_000;
const ANSWER_MS: u64 = 6000;

#[derive(Default)]
pub struct Connection {
    state: State,
    failures: usize,
    pass: Option<Vec<u8>>,
    /// The other person has too many envelopes waiting: keep the new ones here.
    full: bool,
    /// Last of our envelopes that the server took.
    pub stored: u64,
    pub joined: bool,
    pub present: bool,
    pub expires_at_ms: u64,
    /// How far the server's clock is ahead of the device's.
    clock_ahead_ms: i64,
    offline_since: Option<u64>,
    /// Last sign of life from the server, and whether we are waiting for one.
    heard_at_ms: u64,
    asked_at_ms: Option<u64>,
}

#[derive(Default, Clone, Copy, PartialEq, Eq)]
enum State {
    /// Talking to the room service, to get a pass.
    #[default]
    Asking,
    /// Waiting to try again.
    Resting {
        until_ms: u64,
    },
    Dialing,
    Online,
    Replaced,
}

impl Connection {
    pub fn is_online(&self) -> bool {
        self.state == State::Online
    }

    pub fn is_replaced(&self) -> bool {
        self.state == State::Replaced
    }

    pub fn is_resting(&self) -> bool {
        matches!(self.state, State::Resting { .. })
    }

    pub fn may_send(&self) -> bool {
        self.is_online() && !self.full
    }

    /// When the conversation ends, in the device's clock.
    pub fn ends_at_ms(&self) -> Option<u64> {
        (self.expires_at_ms > 0)
            .then(|| self.expires_at_ms.saturating_add_signed(-self.clock_ahead_ms))
    }

    pub fn next_moment(&self) -> Option<u64> {
        let retry = match self.state {
            State::Resting { until_ms } => Some(until_ms),
            _ => None,
        };
        let absent = self.offline_since.map(|since| since + ABSENCE_MS);
        [retry, absent, self.ends_at_ms(), self.silence_ends_ms()].into_iter().flatten().min()
    }

    /// When this connection stops being trusted, unless something arrives before.
    fn silence_ends_ms(&self) -> Option<u64> {
        match (self.state, self.asked_at_ms) {
            (State::Dialing, _) | (State::Online, None) => Some(self.heard_at_ms + SILENCE_MS),
            (State::Online, Some(asked)) => Some(asked + ANSWER_MS),
            _ => None,
        }
    }

    fn note_life(&mut self, now_ms: u64) {
        self.heard_at_ms = now_ms;
        self.asked_at_ms = None;
    }

    fn set_clock(&mut self, server_ms: u64, now_ms: u64) {
        self.clock_ahead_ms = server_ms as i64 - now_ms as i64;
    }
}

pub fn send(kind: client_frame::Kind) -> Effect {
    Effect::Send { frame: ClientFrame { kind: Some(kind) }.encode_to_vec() }
}

impl Session {
    pub fn start(&mut self, now_ms: u64) {
        match self.stage {
            Stage::Opening => self.ask_for_a_place(),
            _ => self.dial(now_ms),
        }
    }

    fn request(&mut self, route: Route, body: Vec<u8>) {
        self.step.effects.push(Effect::Request { route, body });
    }

    fn ask_for_a_place(&mut self) {
        self.connection.state = State::Asking;
        if self.is_host() {
            self.request(Route::Challenge, Vec::new());
        } else {
            let request = JoinRequest {
                room_id: self.invite.room_id().to_vec(),
                entry_proof: self.invite.entry_proof().to_vec(),
                seat_key_hash: keys::sha256(&self.seat_key).to_vec(),
                key_share: self.server_share.to_vec(),
            };
            self.request(Route::Join, request.encode_to_vec());
        }
    }

    /// Connects with the pass at hand, or asks for one.
    fn dial(&mut self, now_ms: u64) {
        self.connection.offline_since.get_or_insert(now_ms);
        if self.connection.pass.is_some() {
            self.connection.state = State::Dialing;
            self.connection.note_life(now_ms);
            self.step.effects.push(Effect::Connect);
        } else {
            self.connection.state = State::Asking;
            let request = self.seat_request(Audience::Relay);
            self.request(Route::Seat, request);
        }
    }

    pub fn seat_request(&self, audience: Audience) -> Vec<u8> {
        seat_request(&self.invite.room_id(), &self.seat_key, audience)
    }

    pub fn hear_reply(&mut self, route: Route, status: u16, body: &[u8], now_ms: u64) {
        if status != 200 {
            return self.hear_problem(route, status, body, now_ms);
        }
        match route {
            Route::Challenge => {
                let Ok(reply) = ChallengeReply::decode(body) else { return self.rest(now_ms) };
                let room_id = self.invite.room_id();
                let request = CreateRequest {
                    room_id: room_id.to_vec(),
                    entry_hash: keys::sha256(&*self.invite.entry_proof()).to_vec(),
                    seat_key_hash: keys::sha256(&self.seat_key).to_vec(),
                    key_share: self.server_share.to_vec(),
                    answer: effort::solve(&reply.challenge, &room_id, reply.difficulty),
                    challenge: reply.challenge,
                };
                self.request(Route::Create, request.encode_to_vec());
            }
            Route::Create | Route::Join | Route::Seat => {
                let Ok(reply) = SeatReply::decode(body) else { return self.rest(now_ms) };
                self.adopt_pass(reply, now_ms);
                if self.stage == Stage::Opening {
                    self.stage = Stage::Meeting;
                    self.step.changed = true;
                    self.begin_meeting();
                }
                self.dial(now_ms);
            }
            Route::CallSeat => {
                if let Ok(reply) = SeatReply::decode(body) {
                    self.ask_call_access(reply.pass);
                }
            }
            Route::CallAccess => self.hear_call_access(body),
            Route::Close => {}
        }
    }

    pub fn adopt_pass(&mut self, reply: SeatReply, now_ms: u64) {
        self.connection.set_clock(reply.now_ms, now_ms);
        self.connection.expires_at_ms = reply.expires_at_ms;
        self.connection.pass = Some(reply.pass);
    }

    fn hear_problem(&mut self, route: Route, status: u16, body: &[u8], now_ms: u64) {
        let code = match status {
            400..500 => Problem::decode(body).map_or(problem::Code::Unspecified, |p| p.code()),
            _ => problem::Code::Unavailable,
        };
        match (route, code) {
            (Route::Close, _) => {}
            (Route::CallSeat | Route::CallAccess, _) => self.fail_call(now_ms),
            (Route::Join, problem::Code::Gone | problem::Code::Refused) => {
                self.close(ClosedReason::Gone, false);
            }
            (Route::Join, problem::Code::Taken) => self.close(ClosedReason::Taken, false),
            (_, problem::Code::Gone | problem::Code::Refused) => {
                let expired = self.connection.ends_at_ms().is_some_and(|at| at <= now_ms);
                let reason = if expired { ClosedReason::Expired } else { ClosedReason::Absent };
                self.close(reason, false);
            }
            (Route::Challenge | Route::Create | Route::Join, problem::Code::TooMany) => {
                self.close(ClosedReason::TooMany, false);
            }
            _ => self.rest(now_ms),
        }
    }

    pub fn introduce_connection(&mut self) {
        // Without a pass there is nothing to say; the server will hang up and we ask for another.
        if let Some(pass) = self.connection.pass.take() {
            self.step.effects.push(send(client_frame::Kind::Hello(Hello { pass })));
        }
    }

    pub fn lose_connection(&mut self, now_ms: u64) {
        if self.connection.is_replaced() {
            return;
        }
        self.connection.pass = None;
        self.connection.present = false;
        self.connection.offline_since.get_or_insert(now_ms);
        self.pause_files();
        self.rest(now_ms);
    }

    /// Waits a little longer after each failure, with some chance, so that thousands of devices
    /// do not come back at the same instant.
    fn rest(&mut self, now_ms: u64) {
        let step = RETRIES_MS[self.connection.failures.min(RETRIES_MS.len() - 1)];
        let extra = u64::from(u16::from_le_bytes(keys::random())) % (step / 2);
        self.connection.failures += 1;
        self.connection.state = State::Resting { until_ms: now_ms + step + extra };
    }

    pub fn reconnect_if_due(&mut self, now_ms: u64) {
        if let State::Resting { until_ms } = self.connection.state
            && until_ms <= now_ms
        {
            self.start(now_ms);
        }
    }

    pub fn nudge(&mut self, now_ms: u64) {
        if self.connection.is_resting() {
            self.connection.failures = 0;
            self.start(now_ms);
        } else if self.connection.is_online() && self.connection.asked_at_ms.is_none() {
            self.ask_if_there(now_ms);
        }
    }

    fn ask_if_there(&mut self, now_ms: u64) {
        self.connection.asked_at_ms = Some(now_ms);
        self.step.frames.push(client_frame::Kind::Ping(Ping {}));
    }

    /// The network may vanish without the browser noticing for minutes.
    pub fn notice_silence(&mut self, now_ms: u64) {
        if self.connection.silence_ends_ms().is_none_or(|at| at > now_ms) {
            return;
        }
        if self.connection.is_online() && self.connection.asked_at_ms.is_none() {
            self.ask_if_there(now_ms);
        } else {
            self.step.effects.push(Effect::Disconnect);
            self.lose_connection(now_ms);
        }
    }

    pub fn leave_if_too_late(&mut self, now_ms: u64) {
        if self.connection.ends_at_ms().is_some_and(|at| at <= now_ms) {
            return self.close(ClosedReason::Expired, false);
        }
        // Before the guest arrives there is nothing to protect, and whoever invites may wait.
        let away = self.connection.offline_since.is_some_and(|since| since + ABSENCE_MS <= now_ms);
        if away && self.connection.joined {
            self.close(ClosedReason::Absent, false);
        }
    }

    pub fn hear_frame(&mut self, bytes: &[u8], now_ms: u64) {
        let Ok(ServerFrame { kind: Some(kind) }) = ServerFrame::decode(bytes) else { return };
        self.connection.note_life(now_ms);
        match kind {
            server_frame::Kind::Ready(ready) => {
                self.connection.state = State::Online;
                self.connection.failures = 0;
                self.connection.full = false;
                self.connection.offline_since = None;
                self.connection.set_clock(ready.now_ms, now_ms);
                if let Some(other) = ready.other {
                    self.note_presence(&other);
                }
                self.send_outbox();
                self.resume_files(now_ms);
            }
            server_frame::Kind::Envelope(envelope) => {
                self.receive(envelope.number, &envelope.sealed, now_ms);
            }
            server_frame::Kind::Stored(stored) => {
                self.connection.stored = self.connection.stored.max(stored.number);
            }
            server_frame::Kind::Presence(presence) => {
                let arrived = presence.present && !self.connection.present;
                self.note_presence(&presence);
                if arrived {
                    // The server forgets after ten minutes; repeated envelopes do no harm.
                    self.connection.full = false;
                    self.send_outbox();
                    self.resume_files(now_ms);
                } else if !presence.present {
                    self.pause_files();
                }
            }
            server_frame::Kind::Pong(_) => {}
            server_frame::Kind::Piece(piece) => self.receive_piece(piece, now_ms),
            server_frame::Kind::PieceReceived(received) => self.note_piece_received(&received),
            server_frame::Kind::Closed(closed) => {
                let reason = match closed.reason() {
                    CloseReason::Burned => ClosedReason::Burned,
                    CloseReason::Absent => ClosedReason::Absent,
                    CloseReason::Expired => ClosedReason::Expired,
                    CloseReason::Mismatch => ClosedReason::Mismatch,
                    CloseReason::Ended | CloseReason::Unspecified => ClosedReason::Ended,
                };
                self.close(reason, false);
            }
            server_frame::Kind::Refused(refused) => match refused.reason() {
                refused::Reason::Full => self.connection.full = true,
                refused::Reason::Replaced => self.connection.state = State::Replaced,
                // The server hangs up after any other, and we come back with a new pass.
                _ => {}
            },
        }
    }

    fn note_presence(&mut self, presence: &Presence) {
        self.connection.present = presence.present;
        self.connection.joined |= presence.joined;
        if self.connection.expires_at_ms != presence.expires_at_ms {
            self.connection.expires_at_ms = presence.expires_at_ms;
            self.step.changed = true;
        }
    }

    fn send_outbox(&mut self) {
        // Those of this step are already in the list.
        let queued = mem::take(&mut self.step.frames);
        let outbox = self.outbox.iter().map(|(number, sealed)| {
            client_frame::Kind::Envelope(Envelope { number: *number, sealed: sealed.clone() })
        });
        self.step.frames = outbox.collect();
        let others = queued.into_iter().filter(|f| !matches!(f, client_frame::Kind::Envelope(_)));
        self.step.frames.extend(others);
    }

    fn receive(&mut self, number: u64, sealed: &[u8], now_ms: u64) {
        let Some(arrival) = self.transport.open(number, sealed) else { return };
        self.step.changed = true;
        self.drop_confirmed();
        for letter in arrival.letters {
            self.read_letter(&letter, now_ms);
            if self.is_closed() {
                return;
            }
        }
        if arrival.owes_confirmation {
            self.confirm_at.get_or_insert(now_ms + CONFIRMATION_DELAY_MS);
        }
        let up_to = self.transport.last_received();
        self.step.frames.push(client_frame::Kind::Received(Received { up_to }));
    }
}

pub fn seat_request(room_id: &[u8], seat_key: &[u8], audience: Audience) -> Vec<u8> {
    SeatRequest {
        room_id: room_id.to_vec(),
        seat_key: seat_key.to_vec(),
        audience: audience.into(),
    }
    .encode_to_vec()
}
