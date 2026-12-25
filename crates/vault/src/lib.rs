//! The only place in Ersa that holds a key.
//!
//! The vault runs in its own worker, away from the page. It does no input or output: it takes
//! what happened (a click, an envelope, the clock) and returns what has to be done about it, which
//! makes the whole conversation testable without a browser, a server or a network.

pub mod api;
#[cfg(target_arch = "wasm32")]
mod browser;
mod code;
mod device;
mod files;
mod group;
mod invite;
mod keys;
pub mod media;
pub mod session;
mod transport;
mod words;
