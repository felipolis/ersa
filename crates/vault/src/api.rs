//! What goes in and out of the vault. The types reach TypeScript through `tsify`, so the worker
//! and the vault cannot disagree.

use serde::{Deserialize, Serialize};
#[cfg(target_arch = "wasm32")]
use tsify::Tsify;

/// Something that happened.
#[derive(Debug, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[serde(tag = "kind", rename_all = "kebab-case", rename_all_fields = "camelCase")]
pub enum Input {
    Start,
    /// The answer of the server. The status is 0 when the network failed.
    Reply {
        route: Route,
        status: u16,
        #[serde(with = "serde_bytes")]
        #[cfg_attr(target_arch = "wasm32", tsify(type = "Uint8Array"))]
        body: Vec<u8>,
    },
    Connected,
    Disconnected,
    Frame {
        #[serde(with = "serde_bytes")]
        #[cfg_attr(target_arch = "wasm32", tsify(type = "Uint8Array"))]
        bytes: Vec<u8>,
    },
    /// The moment asked by `Effect::Wake` arrived.
    Tick,
    /// The device came back to life: try to reconnect now.
    Nudge,
    /// Every piece of a file of ours is on the device.
    FilePrepared {
        transfer: String,
    },
    PieceRead {
        transfer: String,
        index: u32,
        #[serde(with = "serde_bytes")]
        #[cfg_attr(target_arch = "wasm32", tsify(type = "Uint8Array"))]
        sealed: Vec<u8>,
    },
    PieceStored {
        transfer: String,
        index: u32,
    },
    /// The device could not read or keep a file.
    FileFailed {
        transfer: String,
    },
    Command {
        command: Command,
    },
}

/// Something the person asked for.
#[derive(Debug, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[serde(tag = "kind", rename_all = "kebab-case", rename_all_fields = "camelCase")]
pub enum Command {
    TryCode { code: String },
    ConfirmWords,
    WordsDiffer,
    SendText { text: String },
    Typing,
    Seen { up_to: u64 },
    React { mine: bool, message: u64, emoji: String },
    OfferFile { name: String, media: String, size: u64 },
    AcceptFile { transfer: String },
    CancelFile { transfer: String },
    StartCall { video: bool },
    AcceptCall,
    HangUp { reason: HangUp },
    AskCallAccess,
    DescribeCall { offer: bool, sdp: String },
    CallCandidate { candidate: String, mid: String, line: u32 },
    CallMedia { microphone: bool, camera: bool },
    End,
}

/// Something that has to be done, in this order.
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[serde(tag = "kind", rename_all = "kebab-case", rename_all_fields = "camelCase")]
pub enum Effect {
    Request {
        route: Route,
        #[serde(with = "serde_bytes")]
        #[cfg_attr(target_arch = "wasm32", tsify(type = "Uint8Array"))]
        body: Vec<u8>,
    },
    Connect,
    Disconnect,
    Send {
        #[serde(with = "serde_bytes")]
        #[cfg_attr(target_arch = "wasm32", tsify(type = "Uint8Array"))]
        frame: Vec<u8>,
    },
    /// Has to be on the device before the next effect runs, or a key could be used twice.
    Save {
        puts: Vec<Record>,
        deletes: Vec<String>,
    },
    /// Forget everything about this conversation.
    Erase,
    Wake {
        at_ms: u64,
    },
    View {
        view: Box<View>,
    },
    Message {
        message: MessageView,
    },
    PrepareFile {
        transfer: String,
        pieces: u32,
    },
    ReadPiece {
        transfer: String,
        index: u32,
    },
    StorePiece {
        transfer: String,
        index: u32,
        #[serde(with = "serde_bytes")]
        #[cfg_attr(target_arch = "wasm32", tsify(type = "Uint8Array"))]
        sealed: Vec<u8>,
    },
    DropPieces {
        transfer: String,
    },
    /// Goes straight to the worker that encrypts voice and video; the page never sees it.
    MediaKeys {
        keys: MediaKeys,
    },
    CallAccess {
        urls: Vec<String>,
        username: String,
        credential: String,
    },
    CallDescription {
        offer: bool,
        sdp: String,
    },
    CallCandidate {
        candidate: String,
        mid: String,
        line: u32,
    },
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
pub struct Effects(pub Vec<Effect>);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[serde(rename_all = "kebab-case")]
pub enum Route {
    Challenge,
    Create,
    Join,
    /// A pass for the relay and, for whoever comes back, the server's half of the key.
    Seat,
    /// A pass for the call service.
    CallSeat,
    CallAccess,
    Close,
}

/// A sealed record for the device to keep.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
pub struct Record {
    pub name: String,
    #[serde(with = "serde_bytes")]
    #[cfg_attr(target_arch = "wasm32", tsify(type = "Uint8Array"))]
    pub sealed: Vec<u8>,
}

#[derive(Debug, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
pub struct Records(pub Vec<Record>);

/// Everything the screen needs, except the messages.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub struct View {
    pub host: bool,
    pub stage: StageView,
    pub link: LinkView,
    /// What goes after the `#`, while the invite still serves.
    pub fragment: Option<String>,
    pub code: Option<String>,
    pub needs_code: bool,
    pub tries_left: u32,
    pub code_status: CodeStatus,
    pub words: Option<WordsView>,
    pub other: Other,
    pub receipts: Receipts,
    pub expires_at_ms: Option<u64>,
    /// A message disappeared on the way.
    pub gap: bool,
    pub call: Option<CallView>,
    pub closed: Option<Closed>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[serde(rename_all = "kebab-case")]
pub enum StageView {
    Opening,
    Meeting,
    Open,
    Closed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[serde(rename_all = "kebab-case")]
pub enum LinkView {
    Connecting,
    Online,
    Offline,
    /// The same conversation was opened somewhere else.
    Replaced,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[serde(rename_all = "kebab-case")]
pub enum CodeStatus {
    None,
    Checking,
    Refused,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
pub struct Other {
    pub joined: bool,
    pub present: bool,
    pub typing: bool,
}

/// Last message of ours that reached each point.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
pub struct Receipts {
    pub sent: u64,
    pub delivered: u64,
    pub seen: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
pub struct WordsView {
    /// Positions in the list of pictures.
    pub positions: [u8; 4],
    pub confirmed: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub struct Closed {
    pub reason: ClosedReason,
    pub by_me: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[serde(rename_all = "kebab-case")]
pub enum ClosedReason {
    Ended,
    Burned,
    Absent,
    Expired,
    Mismatch,
    /// Somebody already used the invite.
    Taken,
    /// The room does not exist any more.
    Gone,
    TooMany,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub struct CallView {
    pub mine: bool,
    pub video: bool,
    pub ringing: bool,
    pub started_at_ms: Option<u64>,
    pub their_microphone: bool,
    pub their_camera: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[serde(rename_all = "kebab-case")]
pub enum HangUp {
    Ended,
    Declined,
    Unanswered,
    Busy,
    Failed,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub struct MessageView {
    pub key: String,
    pub id: u64,
    pub mine: bool,
    pub sent_at_ms: u64,
    pub position: u64,
    pub body: BodyView,
    pub my_reaction: String,
    pub their_reaction: String,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[serde(tag = "kind", rename_all = "kebab-case", rename_all_fields = "camelCase")]
pub enum BodyView {
    Text {
        text: String,
    },
    File {
        transfer: String,
        name: String,
        media: String,
        size: u64,
        stage: FileStage,
        done: u32,
        pieces: u32,
    },
    Call {
        video: bool,
        lasted_ms: u64,
        outcome: HangUp,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[serde(rename_all = "kebab-case")]
pub enum FileStage {
    Preparing,
    Offered,
    Moving,
    Done,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(target_arch = "wasm32", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub struct MediaKeys {
    #[serde(with = "serde_bytes")]
    #[cfg_attr(target_arch = "wasm32", tsify(type = "Uint8Array"))]
    pub send_audio: Vec<u8>,
    #[serde(with = "serde_bytes")]
    #[cfg_attr(target_arch = "wasm32", tsify(type = "Uint8Array"))]
    pub send_video: Vec<u8>,
    #[serde(with = "serde_bytes")]
    #[cfg_attr(target_arch = "wasm32", tsify(type = "Uint8Array"))]
    pub receive_audio: Vec<u8>,
    #[serde(with = "serde_bytes")]
    #[cfg_attr(target_arch = "wasm32", tsify(type = "Uint8Array"))]
    pub receive_video: Vec<u8>,
}
