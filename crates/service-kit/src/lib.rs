//! What the three services have in common: settings, secrets, passes, Redis, HTTP and telemetry.
//!
//! None of it ever writes a room, a seat or an address to a log.

pub mod bao;
pub mod config;
pub mod http;
pub mod passes;
pub mod store;
pub mod telemetry;

use std::time::{SystemTime, UNIX_EPOCH};

pub fn now_ms() -> u64 {
    let since_1970 = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    u64::try_from(since_1970.as_millis()).unwrap_or(u64::MAX)
}
