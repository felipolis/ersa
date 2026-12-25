//! What Redis holds for a while, always in memory and always with an end: rooms, the server's
//! half of each device's key, envelopes on their way and who is connected.

use std::time::Duration;

use ersa_protocol::{
    Message, ROOM_ID_BYTES,
    passes::Seat,
    relay::{Notice, notice},
    rooms::CloseReason,
};
use redis::{
    Client, RedisResult, Script,
    aio::{AsyncPushSender, ConnectionManager, ConnectionManagerConfig},
};
use zeroize::Zeroizing;

/// How long somebody may stay away before the server's half of their key disappears.
pub const ABSENCE: Duration = Duration::from_secs(60 * 60);
/// How long a conversation lasts, and how long an invite waits.
pub const LIFETIME: Duration = Duration::from_secs(24 * 60 * 60);

pub type Connection = ConnectionManager;

/// Connects to the current primary. `listener` receives what is published to our channels.
pub async fn connect(
    url: &Zeroizing<String>,
    listener: Option<impl AsyncPushSender>,
) -> RedisResult<Connection> {
    let mut config = ConnectionManagerConfig::new()
        .set_connection_timeout(Some(Duration::from_secs(3)))
        .set_response_timeout(Some(Duration::from_secs(3)))
        .set_max_delay(Duration::from_secs(1));
    if let Some(listener) = listener {
        config = config.set_push_sender(listener).set_automatic_resubscription();
    }
    Client::open(url.as_str())?.get_connection_manager_with_config(config).await
}

/// The names of everything about one room. The braces keep them together in a cluster.
#[derive(Clone)]
pub struct RoomKeys {
    id: String,
}

impl RoomKeys {
    pub fn new(room_id: &[u8]) -> Option<Self> {
        (room_id.len() == ROOM_ID_BYTES).then(|| Self { id: hex::encode(room_id) })
    }

    pub fn room(&self) -> String {
        format!("room:{{{}}}", self.id)
    }

    pub fn share(&self, seat: Seat) -> String {
        self.of("share", seat)
    }

    pub fn inbox(&self, seat: Seat) -> String {
        self.of("inbox", seat)
    }

    pub fn present(&self, seat: Seat) -> String {
        self.of("present", seat)
    }

    /// Channel where a seat hears from the other copies of the relay.
    pub fn bus(&self, seat: Seat) -> String {
        self.of("bus", seat)
    }

    fn of(&self, what: &str, seat: Seat) -> String {
        format!("{what}:{{{}}}:{}", self.id, seat_name(seat))
    }
}

pub fn seat_name(seat: Seat) -> &'static str {
    match seat {
        Seat::Guest => "guest",
        Seat::Host | Seat::Unspecified => "host",
    }
}

pub fn other(seat: Seat) -> Seat {
    match seat {
        Seat::Guest => Seat::Host,
        Seat::Host | Seat::Unspecified => Seat::Guest,
    }
}

/// Forgets a room at once and tells whoever is connected why.
pub async fn close(
    connection: &mut Connection,
    room: &RoomKeys,
    reason: CloseReason,
) -> RedisResult<()> {
    let notice = Notice { kind: Some(notice::Kind::Closed(reason.into())) }.encode_to_vec();
    let mut everything = redis::pipe();
    everything.atomic().unlink(room.room()).ignore();
    for seat in [Seat::Host, Seat::Guest] {
        everything
            .unlink(&[room.share(seat), room.inbox(seat)])
            .ignore()
            .publish(room.bus(seat), &notice)
            .ignore();
    }
    everything.query_async(connection).await
}

/// Counts something inside a window of time and says whether it still fits.
pub async fn fits(
    connection: &mut Connection,
    counter: &str,
    limit: u32,
    window: Duration,
) -> RedisResult<bool> {
    let count: u32 = Script::new(
        "local count = redis.call('INCR', KEYS[1])
         if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
         return count",
    )
    .key(counter)
    .arg(window.as_secs())
    .invoke_async(connection)
    .await?;
    Ok(count <= limit)
}
