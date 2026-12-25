//! Every byte format Ersa puts on the network or on the device.
//!
//! The services only understand [`passes`], [`rooms`], [`relay`] and [`calls`]. What the two
//! vaults tell each other ([`conversation`]) and what a vault keeps on its device ([`device`])
//! never leaves the vault without being encrypted first.

pub mod effort;

pub use prost::{DecodeError, Message};

macro_rules! formats {
    ($($name:ident),*) => {
        $(pub mod $name {
            include!(concat!(env!("OUT_DIR"), "/ersa.", stringify!($name), ".rs"));
        })*
    };
}

formats!(passes, rooms, relay, calls, conversation, device);

/// Size of every envelope on the wire, whatever it carries.
pub const ENVELOPE_BYTES: usize = 4096;

/// Plain bytes of a file inside one piece.
pub const PIECE_BYTES: usize = 64 * 1024;

/// Size of every sealed piece on the wire: the bytes of the file and the cipher's tag.
pub const SEALED_PIECE_BYTES: usize = PIECE_BYTES + 16;

/// Pieces that may be on their way at the same time.
pub const PIECES_IN_TRANSIT: u32 = 8;

/// Largest file one person may send.
pub const FILE_LIMIT_BYTES: u64 = 100 * 1024 * 1024;

pub const ROOM_ID_BYTES: usize = 16;
pub const KEY_BYTES: usize = 32;
pub const TRANSFER_ID_BYTES: usize = 16;
