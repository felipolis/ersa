//! What the screen sees. No key ever gets here.

use super::{Session, Stage, talking::Words};
use crate::{
    api::{CallView, LinkView, Other, Receipts, StageView, View, WordsView},
    words,
};

impl Session {
    pub fn view(&self, now_ms: u64) -> View {
        let meeting = self.stage == Stage::Meeting;
        let link = if self.connection.is_replaced() {
            LinkView::Replaced
        } else if self.connection.is_online() {
            LinkView::Online
        } else if self.connection.is_resting() {
            LinkView::Offline
        } else {
            LinkView::Connecting
        };
        View {
            host: self.is_host(),
            stage: match self.stage {
                Stage::Opening => StageView::Opening,
                Stage::Meeting => StageView::Meeting,
                Stage::Open => StageView::Open,
                Stage::Closed(_) => StageView::Closed,
            },
            link,
            fragment: (meeting && self.is_host()).then(|| self.invite.fragment()),
            code: (meeting && self.is_host() && self.invite.needs_code).then(|| self.code.clone()),
            needs_code: self.invite.needs_code,
            tries_left: self.tries_left,
            code_status: self.code_status,
            words: self.words.as_ref().and_then(|words| self.words_view(words)),
            other: Other {
                joined: self.connection.joined,
                present: self.connection.present,
                typing: self.typing.theirs_until.is_some_and(|until| until > now_ms),
            },
            receipts: Receipts {
                sent: self.sent_mine(),
                delivered: self.delivered_mine,
                seen: self.seen_mine,
            },
            expires_at_ms: self.connection.ends_at_ms(),
            gap: self.gap,
            call: self.call.as_ref().map(|call| CallView {
                mine: call.mine,
                video: call.video,
                ringing: call.started_at_ms.is_none(),
                started_at_ms: call.started_at_ms,
                their_microphone: call.their_microphone,
                their_camera: call.their_camera,
            }),
            closed: match self.stage {
                Stage::Closed(closed) => Some(closed),
                _ => None,
            },
        }
    }

    /// Last message of ours that the server took.
    fn sent_mine(&self) -> u64 {
        let stored = self.marks.iter().filter(|(envelope, _)| *envelope <= self.connection.stored);
        stored.map(|(_, message)| *message).max().unwrap_or(0).max(self.delivered_mine)
    }

    fn words_view(&self, words: &Words) -> Option<WordsView> {
        let theirs = words.theirs.as_ref()?;
        let (host, guest) =
            if self.is_host() { (&words.mine, theirs) } else { (theirs, &words.mine) };
        Some(WordsView {
            positions: words::pick(&words.authenticator, host, guest),
            confirmed: words.confirmed,
        })
    }
}
