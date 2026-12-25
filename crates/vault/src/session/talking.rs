//! What the two people say to each other, always inside the MLS group.

use ersa_protocol::{
    Message,
    conversation::{
        Content, Reaction, Seen, Text, Typing, WordsCommit, WordsNumber, content, letter,
    },
    device::{StoredMessage, stored_message},
};

use super::{GroupState, Session, Stage, memory::MessageKey};
use crate::{keys, words};

/// Characters of one message.
const TEXT_LIMIT: usize = 8000;
/// Longest sequence that still draws a single picture.
const EMOJI_LIMIT: usize = 64;
const TYPING_EVERY_MS: u64 = 4000;
const TYPING_LASTS_MS: u64 = 6000;

/// The four check words of an invite without a code.
pub struct Words {
    pub authenticator: Vec<u8>,
    pub mine: [u8; 32],
    /// What the host promised, before showing its number.
    pub promise: Option<[u8; 32]>,
    pub theirs: Option<[u8; 32]>,
    pub confirmed: bool,
}

#[derive(Default)]
pub struct TypingClock {
    told_at: Option<u64>,
    pub theirs_until: Option<u64>,
}

impl Session {
    /// Says something to the other vault. Returns the number of its last envelope.
    pub fn say(&mut self, kind: content::Kind, now_ms: u64) -> u64 {
        let GroupState::Open(group) = &mut self.group else { return 0 };
        self.contents_sent += 1;
        let content = Content { number: self.contents_sent, sent_at_ms: now_ms, kind: Some(kind) };
        let sealed = group.seal(&content.encode_to_vec());
        self.post(letter::Kind::Group(sealed))
    }

    pub fn change_keys_if_due(&mut self, now_ms: u64) {
        // Not during the introduction: the guest has to have entered.
        if self.stage != Stage::Open {
            return;
        }
        if let GroupState::Open(group) = &mut self.group
            && let Some(commit) = group.change_keys_if_due(now_ms)
        {
            self.post(letter::Kind::Group(commit));
        }
    }

    pub fn read_group_message(&mut self, bytes: &[u8], now_ms: u64) {
        let GroupState::Open(group) = &mut self.group else { return };
        // What does not open was not written by the other person.
        let Ok(Some(bytes)) = group.open_message(bytes, now_ms) else { return };
        let Ok(content) = Content::decode(&bytes[..]) else { return };
        self.gap |= content.number != self.contents_received + 1;
        self.contents_received = content.number;
        self.finish_meeting(now_ms);
        let Some(kind) = content.kind else { return };
        self.listen(kind, content.sent_at_ms, now_ms);
    }

    fn listen(&mut self, kind: content::Kind, sent_at_ms: u64, now_ms: u64) {
        match kind {
            content::Kind::Hello(_) => {}
            content::Kind::Text(text) => {
                if text.text.chars().count() <= TEXT_LIMIT {
                    self.typing.theirs_until = None;
                    let body = stored_message::Body::Text(text.text);
                    self.remember(MessageKey::theirs(text.message), sent_at_ms, body);
                }
            }
            content::Kind::Seen(seen) => {
                self.seen_mine = self.seen_mine.max(seen.up_to.min(self.last_message));
            }
            content::Kind::Typing(_) => self.typing.theirs_until = Some(now_ms + TYPING_LASTS_MS),
            content::Kind::Reaction(reaction) => {
                // Their own message is one of theirs here too.
                let key = MessageKey { mine: !reaction.own, id: reaction.message };
                if is_reaction(&reaction.emoji) {
                    self.change_message(key, |message| message.their_reaction = reaction.emoji);
                }
            }
            content::Kind::FileOffer(offer) => self.receive_offer(offer, sent_at_ms, now_ms),
            content::Kind::FileRequest(request) => self.send_from(&request),
            content::Kind::FileDone(done) => self.finish_sent_file(&done.transfer),
            content::Kind::FileCancel(cancel) => self.drop_file(&cancel.transfer),
            content::Kind::Call(signal) => self.hear_call(signal, now_ms),
            content::Kind::WordsCommit(promise) => self.receive_promise(&promise, now_ms),
            content::Kind::WordsNumber(number) => self.receive_number(&number, now_ms),
        }
    }

    pub fn send_text(&mut self, text: String, now_ms: u64) {
        let text = text.trim();
        if text.is_empty() {
            return;
        }
        // A long text goes as several messages, never cut without a warning.
        let characters: Vec<char> = text.chars().collect();
        for part in characters.chunks(TEXT_LIMIT) {
            let text: String = part.iter().collect();
            let message = self.next_message();
            let envelope =
                self.say(content::Kind::Text(Text { message, text: text.clone() }), now_ms);
            self.marks.push((envelope, message));
            self.remember(MessageKey::mine(message), now_ms, stored_message::Body::Text(text));
        }
        self.typing.told_at = None;
    }

    pub fn next_message(&mut self) -> u64 {
        self.last_message += 1;
        self.last_message
    }

    pub fn tell_typing(&mut self, now_ms: u64) {
        let recently = self.typing.told_at.is_some_and(|at| now_ms < at + TYPING_EVERY_MS);
        if self.connection.present && !recently {
            self.typing.told_at = Some(now_ms);
            self.say(content::Kind::Typing(Typing {}), now_ms);
        }
    }

    pub fn tell_seen(&mut self, up_to: u64, now_ms: u64) {
        let arrived = self.messages.contains_key(&MessageKey::theirs(up_to));
        if up_to > self.seen_theirs && arrived {
            self.seen_theirs = up_to;
            self.say(content::Kind::Seen(Seen { up_to }), now_ms);
        }
    }

    pub fn react_to(&mut self, mine: bool, message: u64, emoji: String, now_ms: u64) {
        let key = MessageKey { mine, id: message };
        if !is_reaction(&emoji) || !self.messages.contains_key(&key) {
            return;
        }
        let reaction = Reaction { own: mine, message, emoji: emoji.clone() };
        self.say(content::Kind::Reaction(reaction), now_ms);
        self.change_message(key, |message| message.my_reaction = emoji);
    }

    pub fn change_message(&mut self, key: MessageKey, change: impl FnOnce(&mut StoredMessage)) {
        if let Some(message) = self.messages.get_mut(&key) {
            change(message);
            self.keep_message(key);
        }
    }

    pub fn note_deliveries(&mut self) {
        let confirmed = self.transport.acknowledged();
        let delivered = self.marks.iter().filter(|(envelope, _)| *envelope <= confirmed);
        if let Some(message) = delivered.map(|(_, message)| *message).max() {
            self.delivered_mine = self.delivered_mine.max(message);
        }
        self.marks.retain(|(envelope, _)| *envelope > confirmed);
    }

    /// Host: promises its number, so the words cannot be steered by anybody.
    pub fn promise_words(&mut self, now_ms: u64) {
        let GroupState::Open(group) = &self.group else { return };
        if self.invite.needs_code {
            return;
        }
        let mine = keys::random();
        self.words = Some(Words {
            authenticator: group.authenticator(),
            mine,
            promise: None,
            theirs: None,
            confirmed: false,
        });
        let hash = words::promise(&mine).to_vec();
        self.say(content::Kind::WordsCommit(WordsCommit { hash }), now_ms);
    }

    fn receive_promise(&mut self, promise: &WordsCommit, now_ms: u64) {
        let (GroupState::Open(group), Ok(hash)) = (&self.group, promise.hash[..].try_into()) else {
            return;
        };
        if self.is_host() || self.invite.needs_code || self.words.is_some() {
            return;
        }
        let mine: [u8; 32] = keys::random();
        self.words = Some(Words {
            authenticator: group.authenticator(),
            mine,
            promise: Some(hash),
            theirs: None,
            confirmed: false,
        });
        self.say(content::Kind::WordsNumber(WordsNumber { number: mine.to_vec() }), now_ms);
    }

    fn receive_number(&mut self, number: &WordsNumber, now_ms: u64) {
        let (Some(words), Ok(number)) = (&mut self.words, number.number[..].try_into()) else {
            return;
        };
        if words.theirs.is_some() {
            return;
        }
        match words.promise {
            // Guest: the number has to be the one that was promised.
            Some(promise) if words::promise(&number) != promise => {
                self.close(crate::api::ClosedReason::Mismatch, true);
            }
            Some(_) => words.theirs = Some(number),
            // Host: now it may show its own.
            None => {
                words.theirs = Some(number);
                let mine = words.mine.to_vec();
                self.say(content::Kind::WordsNumber(WordsNumber { number: mine }), now_ms);
            }
        }
    }

    pub fn confirm_words(&mut self) {
        if let Some(words) = &mut self.words
            && words.theirs.is_some()
        {
            words.confirmed = true;
            self.step.changed = true;
        }
    }
}

/// Empty takes the reaction back. Letters are refused, so a reaction is never a hidden message.
fn is_reaction(emoji: &str) -> bool {
    emoji.len() <= EMOJI_LIMIT && !emoji.chars().any(char::is_alphanumeric)
}
