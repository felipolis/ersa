//! The introduction of the two vaults: the spoken code, the guest's lock and the welcome.

use ersa_protocol::{
    Message,
    conversation::{
        CodeOpen, CodeRefused, CodeReply, CodeRestart, Hello, Letter, Lock, Welcome, content,
        letter,
    },
    passes::Seat,
};

use super::{GroupState, Session, Stage};
use crate::{
    api::{ClosedReason, CodeStatus},
    code::{self, GuestExchange, HostExchange},
    group::{Group, WaitingGuest},
    keys::{self, Key},
};

impl Session {
    pub fn is_host(&self) -> bool {
        self.seat == Seat::Host
    }

    pub fn begin_meeting(&mut self) {
        if self.is_host() {
            return;
        }
        if self.invite.needs_code {
            self.open_code_exchange();
        } else {
            self.send_lock(Key::default(), Vec::new());
        }
    }

    pub fn try_code(&mut self, code: &str) {
        let waiting = self.stage == Stage::Meeting && self.code_status == CodeStatus::Refused;
        if waiting && !self.is_host() && code::is_well_formed(code) {
            self.code = code.to_owned();
            self.open_code_exchange();
        }
    }

    fn open_code_exchange(&mut self) {
        let (exchange, share) = GuestExchange::open(&self.code, &self.invite.room_id());
        self.guest_exchange = Some(exchange);
        self.code_status = CodeStatus::Checking;
        self.post(letter::Kind::CodeOpen(CodeOpen { share }));
    }

    fn send_lock(&mut self, code_key: Key, code_proof: Vec<u8>) {
        let (guest, key_package) = WaitingGuest::new();
        let tag = keys::tag(&*self.invite.lock_key(&code_key), &key_package).to_vec();
        self.code_key = code_key;
        self.group = GroupState::Waiting(Box::new(guest));
        self.post(letter::Kind::Lock(Lock { key_package, tag, code_proof }));
    }

    pub fn read_letter(&mut self, bytes: &[u8], now_ms: u64) {
        let Ok(Letter { kind: Some(kind) }) = Letter::decode(bytes) else { return };
        match (kind, self.is_host()) {
            (letter::Kind::Group(message), _) => self.read_group_message(&message, now_ms),
            // The introduction only happens once; whoever insists later is not listened to.
            _ if self.stage != Stage::Meeting => {}
            (letter::Kind::CodeOpen(open), true) => self.answer_code(open),
            (letter::Kind::Lock(lock), true) => self.receive_lock(&lock, now_ms),
            (letter::Kind::CodeReply(reply), false) => self.prove_code(reply),
            (letter::Kind::CodeRefused(refused), false) => {
                self.tries_left = refused.tries_left;
                self.code_status = CodeStatus::Refused;
                self.group = GroupState::None;
            }
            (letter::Kind::CodeRestart(_), false) => self.open_code_exchange(),
            (letter::Kind::Welcome(welcome), false) => self.enter(&welcome, now_ms),
            _ => {}
        }
    }

    /// Host: answers without showing anything that depends on the code.
    fn answer_code(&mut self, open: CodeOpen) {
        if !self.invite.needs_code || matches!(self.group, GroupState::Open(_)) {
            return;
        }
        let answer = HostExchange::answer(&self.code, &self.invite.room_id(), open.share);
        if let Ok((exchange, share)) = answer {
            self.host_exchange = Some(exchange);
            self.post(letter::Kind::CodeReply(CodeReply { share }));
        }
    }

    /// Guest: proves the code first, together with the lock.
    fn prove_code(&mut self, reply: CodeReply) {
        let Some(exchange) = self.guest_exchange.take() else {
            // The page reloaded halfway and the exchange was only in memory.
            return self.open_code_exchange();
        };
        if let Ok((code_key, proof)) = exchange.finish(reply.share) {
            self.send_lock(code_key, proof);
        }
    }

    /// Host: checks the code and lets the guest in. This is the decision that counts: whatever
    /// the server says, a second guest never gets a welcome.
    fn receive_lock(&mut self, lock: &Lock, now_ms: u64) {
        if matches!(self.group, GroupState::Open(_)) {
            return;
        }
        let code_key = if self.invite.needs_code {
            let Some(exchange) = self.host_exchange.take() else {
                self.post(letter::Kind::CodeRestart(CodeRestart {}));
                return;
            };
            exchange.verify(&lock.code_proof).ok()
        } else {
            Some(Key::default())
        };
        let genuine = code_key.filter(|key| {
            keys::tag_matches(&*self.invite.lock_key(key), &lock.key_package, &lock.tag)
        });
        let opened = genuine.and_then(|key| {
            let secret = self.invite.group_secret(&key);
            let room = self.invite.room_id();
            Group::open(&room, &secret, &lock.key_package, now_ms).ok()
        });
        match opened {
            Some((group, welcome)) => {
                self.group = GroupState::Open(Box::new(group));
                self.post(letter::Kind::Welcome(Welcome { welcome }));
            }
            None => self.refuse_code(),
        }
    }

    fn refuse_code(&mut self) {
        self.tries_left = self.tries_left.saturating_sub(1);
        if self.tries_left == 0 {
            self.close(ClosedReason::Burned, true);
        } else {
            let tries_left = self.tries_left;
            self.post(letter::Kind::CodeRefused(CodeRefused { tries_left }));
        }
    }

    /// Guest: opens the welcome, which only works with the invite and the code the host has.
    fn enter(&mut self, welcome: &Welcome, now_ms: u64) {
        let GroupState::Waiting(guest) = std::mem::replace(&mut self.group, GroupState::None)
        else {
            return;
        };
        let secret = self.invite.group_secret(&self.code_key);
        match guest.join(&self.invite.room_id(), &secret, &welcome.welcome, now_ms) {
            Ok(group) => {
                self.group = GroupState::Open(Box::new(group));
                self.stage = Stage::Open;
                self.forget_introduction();
                self.say(content::Kind::Hello(Hello {}), now_ms);
            }
            // Whoever is on the other side does not know the code or the link.
            Err(_) => self.close(ClosedReason::Mismatch, true),
        }
    }

    /// Host: the first message proves that the guest is really in.
    pub fn finish_meeting(&mut self, now_ms: u64) {
        if self.stage == Stage::Meeting {
            self.stage = Stage::Open;
            self.forget_introduction();
            self.promise_words(now_ms);
        }
    }

    fn forget_introduction(&mut self) {
        self.code.clear();
        self.code_key = Key::default();
        self.code_status = CodeStatus::None;
        self.guest_exchange = None;
        self.host_exchange = None;
    }
}
