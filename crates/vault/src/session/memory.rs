//! What survives a reload: the state after every step, the envelopes still on their way and the
//! messages, each one sealed on its own.

use ersa_protocol::{
    KEY_BYTES, Message,
    device::{self, Locator, State, StoredMessage, stored_message},
    passes::{Audience, Seat},
    rooms::SeatReply,
};

use super::{
    GroupState, Session, Stage, calls::hang_up_view, connection::seat_request, talking::Words,
};
use crate::{
    api::{BodyView, Effect, FileStage, MessageView, Record},
    device::DeviceSeal,
    files,
    group::{Group, WaitingGuest},
    invite::Invite,
    keys::Key,
};

const STATE: &str = "state";
const ENVELOPES: &str = "envelope/";
const MESSAGES: &str = "message/";

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct MessageKey {
    pub mine: bool,
    pub id: u64,
}

impl MessageKey {
    pub fn mine(id: u64) -> Self {
        Self { mine: true, id }
    }

    pub fn theirs(id: u64) -> Self {
        Self { mine: false, id }
    }

    fn name(self) -> String {
        format!("{}-{}", if self.mine { "mine" } else { "theirs" }, self.id)
    }
}

/// Asks the server for its half of the key, knowing only what is readable on the device.
pub fn return_request(locator: &[u8]) -> Option<Vec<u8>> {
    let locator = Locator::decode(locator).ok()?;
    Some(seat_request(&locator.room_id, &locator.seat_key, Audience::Relay))
}

impl Session {
    pub fn save_state(&self) -> Record {
        let group = match &self.group {
            GroupState::None => None,
            GroupState::Waiting(guest) => Some(guest.save()),
            GroupState::Open(group) => Some(group.save()),
        };
        let state = State {
            seat: self.seat.into(),
            invite_secret: self.invite.secret.to_vec(),
            seat_key: self.seat_key.to_vec(),
            stage: match self.stage {
                Stage::Open => device::Stage::Open,
                _ => device::Stage::Meeting,
            }
            .into(),
            expires_at_ms: self.connection.expires_at_ms,
            needs_code: self.invite.needs_code,
            code: self.code.clone(),
            tries_left: self.tries_left,
            code_key: self.code_key.to_vec(),
            transport: Some(self.transport.save()),
            group,
            contents_sent: self.contents_sent,
            contents_received: self.contents_received,
            gap: self.gap,
            words: self.words.as_ref().map(|words| device::Words {
                authenticator: words.authenticator.clone(),
                mine: words.mine.to_vec(),
                their_promise: words.promise.map_or_else(Vec::new, |p| p.to_vec()),
                theirs: words.theirs.map_or_else(Vec::new, |t| t.to_vec()),
                confirmed: words.confirmed,
            }),
            transfers: self.transfers.values().filter_map(super::Transfer::save).collect(),
            other_joined: self.connection.joined,
            last_message: self.last_message,
            last_position: self.last_position,
            seen_theirs: self.seen_theirs,
            delivered_mine: self.delivered_mine,
            seen_mine: self.seen_mine,
            marks: self
                .marks
                .iter()
                .map(|&(envelope, message)| device::Mark { envelope, message })
                .collect(),
        };
        Record { name: STATE.to_owned(), sealed: self.seal.seal(STATE, &state.encode_to_vec()) }
    }

    /// Rebuilds a conversation from the two halves of its key and what the device kept.
    pub fn restore(locator: &[u8], reply: &[u8], records: &[Record], now_ms: u64) -> Option<Self> {
        let locator = Locator::decode(locator).ok()?;
        let reply = SeatReply::decode(reply).ok()?;
        let seal = DeviceSeal::new(&locator.device_share, &reply.key_share);
        let open = |record: &Record| seal.open(&record.name, &record.sealed);
        let state = records.iter().find(|r| r.name == STATE).and_then(open)?;
        let state = State::decode(&state[..]).ok()?;

        let invite =
            Invite { secret: Key::new(bytes(&state.invite_secret)?), needs_code: state.needs_code };
        let seat = state.seat();
        let mut session = Self::new(seat, invite);
        session.seat_key = bytes(&state.seat_key)?;
        session.device_share = bytes(&locator.device_share)?;
        session.server_share = bytes(&reply.key_share)?;
        session.stage = match state.stage() {
            device::Stage::Open => Stage::Open,
            _ => Stage::Meeting,
        };
        session.connection.joined = state.other_joined || seat == Seat::Guest;
        session.code.clone_from(&state.code);
        session.code_key = Key::new(bytes(&state.code_key)?);
        session.tries_left = state.tries_left;
        session.transport = session.transport.restore(&state.transport.clone()?);
        session.group = restore_group(&state)?;
        session.contents_sent = state.contents_sent;
        session.contents_received = state.contents_received;
        session.gap = state.gap;
        session.words = state.words.as_ref().and_then(restore_words);
        session.last_message = state.last_message;
        session.last_position = state.last_position;
        session.seen_theirs = state.seen_theirs;
        session.delivered_mine = state.delivered_mine;
        session.seen_mine = state.seen_mine;
        session.marks = state.marks.iter().map(|m| (m.envelope, m.message)).collect();
        for saved in &state.transfers {
            session.restore_transfer(saved);
        }
        for record in records {
            if let Some(number) = record.name.strip_prefix(ENVELOPES) {
                session.outbox.insert(number.parse().ok()?, open(record)?);
            } else if record.name.starts_with(MESSAGES) {
                let message = StoredMessage::decode(&open(record)?[..]).ok()?;
                let key = MessageKey { mine: message.mine, id: message.id };
                session.messages.insert(key, message);
            }
        }
        // An envelope confirmed in the last step may still be on the device.
        let acknowledged = session.transport.acknowledged();
        session.outbox.retain(|number, _| *number > acknowledged);
        session.seal = seal;
        session.adopt_pass(reply, now_ms);
        session.show_all_messages();
        Some(session)
    }

    fn show_all_messages(&mut self) {
        let mut messages: Vec<_> = self.messages.values().collect();
        messages.sort_by_key(|message| message.position);
        let shown = messages.into_iter().filter_map(|m| self.message_view(m));
        let shown: Vec<_> = shown.map(|message| Effect::Message { message }).collect();
        self.step.effects.extend(shown);
    }

    pub fn remember(&mut self, key: MessageKey, sent_at_ms: u64, body: stored_message::Body) {
        if self.messages.contains_key(&key) {
            return;
        }
        self.last_position += 1;
        let message = StoredMessage {
            mine: key.mine,
            id: key.id,
            sent_at_ms,
            position: self.last_position,
            body: Some(body),
            ..StoredMessage::default()
        };
        self.messages.insert(key, message);
        self.keep_message(key);
    }

    pub fn keep_message(&mut self, key: MessageKey) {
        let message = &self.messages[&key];
        let bytes = message.encode_to_vec();
        self.put(&format!("{MESSAGES}{}", key.name()), &bytes);
        self.show_message(key);
    }

    pub fn show_message(&mut self, key: MessageKey) {
        if let Some(message) = self.messages.get(&key).and_then(|m| self.message_view(m)) {
            self.step.effects.push(Effect::Message { message });
        }
    }

    fn message_view(&self, message: &StoredMessage) -> Option<MessageView> {
        let key = MessageKey { mine: message.mine, id: message.id };
        let body = match message.body.as_ref()? {
            stored_message::Body::Text(text) => BodyView::Text { text: text.clone() },
            stored_message::Body::Call(call) => BodyView::Call {
                video: call.video,
                lasted_ms: call.lasted_ms,
                outcome: hang_up_view(call.outcome()),
            },
            stored_message::Body::File(offer) => {
                let transfer = self.transfers.get(&offer.transfer);
                BodyView::File {
                    transfer: super::transfers::name(&offer.transfer),
                    name: offer.name.clone(),
                    media: offer.kind.clone(),
                    size: offer.size,
                    stage: transfer.map_or(FileStage::Cancelled, |t| t.stage),
                    done: transfer.map_or(0, |t| t.done),
                    pieces: files::pieces(offer.size),
                }
            }
        };
        Some(MessageView {
            key: key.name(),
            id: message.id,
            mine: message.mine,
            sent_at_ms: message.sent_at_ms,
            position: message.position,
            body,
            my_reaction: message.my_reaction.clone(),
            their_reaction: message.their_reaction.clone(),
        })
    }
}

fn restore_group(state: &State) -> Option<GroupState> {
    match &state.group {
        None => Some(GroupState::None),
        Some(saved) if saved.id.is_empty() => {
            WaitingGuest::restore(saved).map(|guest| GroupState::Waiting(Box::new(guest)))
        }
        Some(saved) => {
            Group::restore(saved, state.seat()).map(|group| GroupState::Open(Box::new(group)))
        }
    }
}

fn restore_words(saved: &device::Words) -> Option<Words> {
    Some(Words {
        authenticator: saved.authenticator.clone(),
        mine: bytes(&saved.mine)?,
        promise: bytes(&saved.their_promise),
        theirs: bytes(&saved.theirs),
        confirmed: saved.confirmed,
    })
}

fn bytes(slice: &[u8]) -> Option<[u8; KEY_BYTES]> {
    slice.try_into().ok()
}
