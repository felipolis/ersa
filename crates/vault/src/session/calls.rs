//! Calls: who rings, who answers and the keys of voice and video. The descriptions WebRTC needs
//! also travel inside the conversation, so nobody on the way can put themselves in the middle.

use ersa_protocol::{
    Message, TRANSFER_ID_BYTES,
    calls::{AccessReply, AccessRequest},
    conversation::{
        CallAccept, CallCandidate, CallDescription, CallHangup, CallInvite, CallMedia, CallSignal,
        call_hangup, call_signal, content,
    },
    device::{CallRecord, stored_message},
    passes::Audience,
};

use super::{Session, memory::MessageKey};
use crate::{
    api::{Effect, HangUp, MediaKeys, Route},
    keys::{self, Key},
    media::{self, MediaKind},
    transport::other,
};

const RINGING_MS: u64 = 45_000;
/// Records of calls live beside the messages without taking their numbers.
const FIRST_RECORD: u64 = 1 << 40;

pub struct Call {
    id: Vec<u8>,
    secret: Key,
    pub mine: bool,
    pub video: bool,
    ringing_since_ms: u64,
    pub started_at_ms: Option<u64>,
    pub their_microphone: bool,
    pub their_camera: bool,
}

impl Call {
    fn new(id: Vec<u8>, secret: Key, mine: bool, video: bool, now_ms: u64) -> Self {
        Self {
            id,
            secret,
            mine,
            video,
            ringing_since_ms: now_ms,
            started_at_ms: None,
            their_microphone: true,
            their_camera: video,
        }
    }

    pub fn next_moment(&self) -> Option<u64> {
        self.started_at_ms.is_none().then_some(self.ringing_since_ms + RINGING_MS)
    }
}

impl Session {
    fn signal(&mut self, call: Vec<u8>, kind: call_signal::Kind, now_ms: u64) {
        self.say(content::Kind::Call(CallSignal { call, kind: Some(kind) }), now_ms);
    }

    pub fn start_call(&mut self, video: bool, now_ms: u64) {
        if self.call.is_some() || !self.connection.present {
            return;
        }
        let id = keys::random::<TRANSFER_ID_BYTES>().to_vec();
        let secret = Key::new(keys::random());
        let invite = CallInvite { video, secret: secret.to_vec() };
        self.call = Some(Call::new(id.clone(), secret, true, video, now_ms));
        self.signal(id, call_signal::Kind::Invite(invite), now_ms);
    }

    pub fn accept_call(&mut self, now_ms: u64) {
        let Some(call) = &mut self.call else { return };
        if call.mine || call.started_at_ms.is_some() {
            return;
        }
        call.started_at_ms = Some(now_ms);
        let id = call.id.clone();
        self.signal(id, call_signal::Kind::Accept(CallAccept {}), now_ms);
        self.hand_over_media_keys();
    }

    fn hand_over_media_keys(&mut self) {
        let Some(call) = &self.call else { return };
        let key = |seat, kind| media::stream_key(&*call.secret, seat, kind).to_vec();
        let (me, them) = (self.seat, other(self.seat));
        let keys = MediaKeys {
            send_audio: key(me, MediaKind::Audio),
            send_video: key(me, MediaKind::Video),
            receive_audio: key(them, MediaKind::Audio),
            receive_video: key(them, MediaKind::Video),
        };
        self.step.effects.push(Effect::MediaKeys { keys });
    }

    pub fn hang_up(&mut self, reason: HangUp, now_ms: u64) {
        let Some(call) = &self.call else { return };
        let id = call.id.clone();
        let hangup = CallHangup { reason: hang_up_reason(reason).into() };
        self.signal(id, call_signal::Kind::Hangup(hangup), now_ms);
        self.end_call(hang_up_reason(reason), now_ms);
    }

    pub fn fail_call(&mut self, now_ms: u64) {
        self.hang_up(HangUp::Failed, now_ms);
    }

    pub fn ring_no_longer_than_needed(&mut self, now_ms: u64) {
        let late = self.call.as_ref().and_then(Call::next_moment).is_some_and(|at| at <= now_ms);
        if late {
            self.hang_up(HangUp::Unanswered, now_ms);
        }
    }

    fn end_call(&mut self, outcome: call_hangup::Reason, now_ms: u64) {
        let Some(call) = self.call.take() else { return };
        let record = CallRecord {
            video: call.video,
            lasted_ms: call.started_at_ms.map_or(0, |started| now_ms.saturating_sub(started)),
            outcome: outcome.into(),
        };
        let id = FIRST_RECORD + self.last_position;
        let key = MessageKey { mine: call.mine, id };
        self.remember(key, call.ringing_since_ms, stored_message::Body::Call(record));
    }

    pub fn hear_call(&mut self, signal: CallSignal, now_ms: u64) {
        let Some(kind) = signal.kind else { return };
        if let call_signal::Kind::Invite(invite) = kind {
            return self.hear_invite(signal.call, &invite, now_ms);
        }
        let Some(call) = self.call.as_mut().filter(|call| call.id == signal.call) else { return };
        match kind {
            call_signal::Kind::Invite(_) => {}
            call_signal::Kind::Accept(_) => {
                if call.mine && call.started_at_ms.is_none() {
                    call.started_at_ms = Some(now_ms);
                    self.hand_over_media_keys();
                }
            }
            call_signal::Kind::Hangup(hangup) => self.end_call(hangup.reason(), now_ms),
            call_signal::Kind::Description(description) => {
                let CallDescription { offer, sdp } = description;
                self.step.effects.push(Effect::CallDescription { offer, sdp });
            }
            call_signal::Kind::Candidate(candidate) => {
                let CallCandidate { candidate, mid, line } = candidate;
                self.step.effects.push(Effect::CallCandidate { candidate, mid, line });
            }
            call_signal::Kind::Media(media) => {
                call.their_microphone = media.microphone;
                call.their_camera = media.camera;
            }
        }
    }

    fn hear_invite(&mut self, id: Vec<u8>, invite: &CallInvite, now_ms: u64) {
        let Ok(secret) = invite.secret[..].try_into() else { return };
        // Both rang at the same time: the host's call stays and the guest answers it.
        let crossed = self.call.as_ref().is_some_and(|c| c.mine && c.started_at_ms.is_none());
        if crossed && self.is_host() {
            return;
        }
        if self.call.is_some() && !crossed {
            let hangup = CallHangup { reason: call_hangup::Reason::Busy.into() };
            return self.signal(id, call_signal::Kind::Hangup(hangup), now_ms);
        }
        self.call = Some(Call::new(id, Key::new(secret), false, invite.video, now_ms));
        if crossed {
            self.accept_call(now_ms);
        }
    }

    pub fn describe_call(&mut self, offer: bool, sdp: String, now_ms: u64) {
        if let Some(call) = &self.call {
            let description = CallDescription { offer, sdp };
            self.signal(call.id.clone(), call_signal::Kind::Description(description), now_ms);
        }
    }

    pub fn send_candidate(&mut self, candidate: String, mid: String, line: u32, now_ms: u64) {
        if let Some(call) = &self.call {
            let candidate = CallCandidate { candidate, mid, line };
            self.signal(call.id.clone(), call_signal::Kind::Candidate(candidate), now_ms);
        }
    }

    pub fn tell_call_media(&mut self, microphone: bool, camera: bool, now_ms: u64) {
        if let Some(call) = &self.call {
            let media = CallMedia { microphone, camera };
            self.signal(call.id.clone(), call_signal::Kind::Media(media), now_ms);
        }
    }

    pub fn ask_call_seat(&mut self) {
        let body = self.seat_request(Audience::Calls);
        self.step.effects.push(Effect::Request { route: Route::CallSeat, body });
    }

    pub fn ask_call_access(&mut self, pass: Vec<u8>) {
        let body = AccessRequest { pass }.encode_to_vec();
        self.step.effects.push(Effect::Request { route: Route::CallAccess, body });
    }

    pub fn hear_call_access(&mut self, body: &[u8]) {
        if let Ok(AccessReply { urls, username, credential, .. }) = AccessReply::decode(body) {
            self.step.effects.push(Effect::CallAccess { urls, username, credential });
        }
    }
}

fn hang_up_reason(reason: HangUp) -> call_hangup::Reason {
    match reason {
        HangUp::Ended => call_hangup::Reason::Ended,
        HangUp::Declined => call_hangup::Reason::Declined,
        HangUp::Unanswered => call_hangup::Reason::Unanswered,
        HangUp::Busy => call_hangup::Reason::Busy,
        HangUp::Failed => call_hangup::Reason::Failed,
    }
}

pub fn hang_up_view(reason: call_hangup::Reason) -> HangUp {
    match reason {
        call_hangup::Reason::Ended | call_hangup::Reason::Unspecified => HangUp::Ended,
        call_hangup::Reason::Declined => HangUp::Declined,
        call_hangup::Reason::Unanswered => HangUp::Unanswered,
        call_hangup::Reason::Busy => HangUp::Busy,
        call_hangup::Reason::Failed => HangUp::Failed,
    }
}
