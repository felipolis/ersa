//! What the relay does in Redis. Each step is one script: one trip, and nothing in between.

use std::time::Duration;

use bytes::Bytes;
use ersa_protocol::{
    Message,
    passes::Seat,
    relay::{Envelope, Notice, Presence, ServerFrame, notice, server_frame},
    rooms::CloseReason,
};
use ersa_service_kit::{
    now_ms,
    store::{self, ABSENCE, Connection, RoomKeys, other},
};
use redis::{AsyncCommands, FromRedisValue, RedisResult, Script, ScriptInvocation};

/// How long the server keeps an envelope that nobody fetched. The sender keeps its own copy.
const WAIT: Duration = Duration::from_secs(10 * 60);
/// Envelopes that may wait for one person: half a megabyte. The sender keeps the rest.
const FULL: u32 = 128;
/// Who stops renewing is gone, even if this process died without saying goodbye.
const PRESENT: Duration = Duration::from_secs(40);
const PASS: Duration = Duration::from_secs(60);

pub struct Store {
    pub redis: Connection,
    renew: Script,
    leave: Script,
    deliver: Script,
    forget: Script,
}

/// One seat of one room, held by one connection.
pub struct Place {
    pub room: RoomKeys,
    pub seat: Seat,
    pub connection: u64,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum State {
    Here(Other),
    Replaced,
    /// The room ended.
    Closed(CloseReason),
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub struct Other {
    pub joined: bool,
    pub present: bool,
    pub expires_at_ms: u64,
}

impl From<Other> for Presence {
    fn from(other: Other) -> Self {
        Self { joined: other.joined, present: other.present, expires_at_ms: other.expires_at_ms }
    }
}

impl From<Presence> for Other {
    fn from(presence: Presence) -> Self {
        Self {
            joined: presence.joined,
            present: presence.present,
            expires_at_ms: presence.expires_at_ms,
        }
    }
}

pub enum Delivered {
    Yes,
    Full,
    Gone,
}

impl Store {
    pub fn new(redis: Connection) -> Self {
        Self {
            redis,
            // Keys: room, present, other's present.
            // Arguments: connection, whether it is arriving, how long present lasts.
            renew: Script::new(
                "local room = redis.call('HMGET', KEYS[1], 'expires', 'guest')
                 if not room[1] then return {'gone', 0, 0, 0} end
                 local holder = redis.call('GET', KEYS[2])
                 if ARGV[2] == '0' and holder and holder ~= ARGV[1] then
                   return {'replaced', 0, 0, 0}
                 end
                 redis.call('SET', KEYS[2], ARGV[1], 'PX', ARGV[3])
                 return {'here', room[1], room[2] and 1 or 0, redis.call('EXISTS', KEYS[3])}",
            ),
            leave: Script::new(
                "if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
                 return redis.call('DEL', KEYS[1])",
            ),
            deliver: Script::new(
                "if redis.call('EXISTS', KEYS[1]) == 0 then return -1 end
                 if redis.call('HLEN', KEYS[2]) >= tonumber(ARGV[4])
                   and redis.call('HEXISTS', KEYS[2], ARGV[1]) == 0 then return 0 end
                 redis.call('HSETEX', KEYS[2], 'EX', ARGV[3], 'FIELDS', 1, ARGV[1], ARGV[2])
                 return 1",
            ),
            forget: Script::new(
                "local done = {}
                 for _, number in ipairs(redis.call('HKEYS', KEYS[1])) do
                   if tonumber(number) <= tonumber(ARGV[1]) then done[#done + 1] = number end
                 end
                 if #done > 0 then redis.call('HDEL', KEYS[1], unpack(done)) end
                 return #done",
            ),
        }
    }

    async fn run<T: FromRedisValue>(&self, call: &ScriptInvocation<'_>) -> RedisResult<T> {
        call.invoke_async(&mut self.redis.clone()).await
    }

    /// Whether this is the first time the pass is used.
    pub async fn spend_pass(&self, id: &[u8]) -> RedisResult<bool> {
        let name: String = id.iter().map(|byte| format!("{byte:02x}")).collect();
        let answer: Option<String> = redis::cmd("SET")
            .arg(format!("pass:{name}"))
            .arg(1)
            .arg("NX")
            .arg("EX")
            .arg(PASS.as_secs())
            .query_async(&mut self.redis.clone())
            .await?;
        Ok(answer.is_some())
    }

    /// Takes the seat, whoever had it before.
    pub async fn arrive(&self, place: &Place) -> RedisResult<State> {
        let state = self.renew(place, true).await?;
        if let State::Here(other) = state {
            let replaced = notice::Kind::ReplacedBy(place.connection.to_be_bytes().to_vec());
            self.notify(place.room.bus(place.seat), replaced).await?;
            self.announce(place, other, true).await?;
        }
        Ok(state)
    }

    pub async fn stay(&self, place: &Place) -> RedisResult<State> {
        self.renew(place, false).await
    }

    async fn renew(&self, place: &Place, arriving: bool) -> RedisResult<State> {
        let Place { room, seat, connection } = place;
        let mut call = self.renew.key(room.room());
        call.key(room.present(*seat))
            .key(room.present(other(*seat)))
            .arg(connection)
            .arg(u8::from(arriving))
            .arg(millis(PRESENT));
        let (state, expires_at_ms, joined, present): (String, u64, bool, bool) =
            self.run(&call).await?;
        Ok(match state.as_str() {
            "here" if joined && !self.keep_key(place, expires_at_ms).await? => {
                store::close(&mut self.redis.clone(), room, CloseReason::Absent).await?;
                State::Closed(CloseReason::Absent)
            }
            "here" => State::Here(Other { joined, present, expires_at_ms }),
            "replaced" => State::Replaced,
            _ => State::Closed(CloseReason::Expired),
        })
    }

    /// Postpones the end of the server's half of this device's key. Returns whether the other
    /// person's half still exists: without it they can never come back.
    async fn keep_key(&self, place: &Place, expires_at_ms: u64) -> RedisResult<bool> {
        let until = expires_at_ms.min(now_ms() + millis(ABSENCE));
        redis::pipe()
            .cmd("PEXPIREAT")
            .arg(place.room.share(place.seat))
            .arg(until)
            .ignore()
            .exists(place.room.share(other(place.seat)))
            .query_async::<(bool,)>(&mut self.redis.clone())
            .await
            .map(|(exists,)| exists)
    }

    pub async fn leave(&self, place: &Place, last: Other) -> RedisResult<()> {
        let mut call = self.leave.key(place.room.present(place.seat));
        call.arg(place.connection);
        let was_here: bool = self.run(&call).await?;
        if was_here { self.announce(place, last, false).await } else { Ok(()) }
    }

    /// Tells the other person that this one arrived or left.
    async fn announce(&self, place: &Place, last: Other, present: bool) -> RedisResult<()> {
        let presence = Presence { joined: true, present, expires_at_ms: last.expires_at_ms };
        self.pass_on(place, server_frame::Kind::Presence(presence)).await
    }

    /// Keeps an envelope until it is received, and sends it right away if the person is there.
    pub async fn deliver(&self, place: &Place, envelope: Envelope) -> RedisResult<Delivered> {
        let to = other(place.seat);
        let mut call = self.deliver.key(place.room.room());
        call.key(place.room.inbox(to))
            .arg(envelope.number)
            .arg(&envelope.sealed)
            .arg(WAIT.as_secs())
            .arg(FULL);
        match self.run(&call).await? {
            1 => {
                self.pass_on(place, server_frame::Kind::Envelope(envelope)).await?;
                Ok(Delivered::Yes)
            }
            0 => Ok(Delivered::Full),
            _ => Ok(Delivered::Gone),
        }
    }

    pub async fn waiting(&self, place: &Place) -> RedisResult<Vec<Envelope>> {
        let inbox = place.room.inbox(place.seat);
        let found: Vec<(u64, Vec<u8>)> = self.redis.clone().hgetall(inbox).await?;
        let mut envelopes: Vec<_> =
            found.into_iter().map(|(number, sealed)| Envelope { number, sealed }).collect();
        envelopes.sort_by_key(|envelope| envelope.number);
        Ok(envelopes)
    }

    pub async fn forget(&self, place: &Place, up_to: u64) -> RedisResult<()> {
        let mut call = self.forget.key(place.room.inbox(place.seat));
        call.arg(up_to);
        self.run::<u32>(&call).await.map(drop)
    }

    /// Sends to the other person without keeping anything.
    pub async fn pass_on(&self, place: &Place, kind: server_frame::Kind) -> RedisResult<()> {
        let frame = ServerFrame { kind: Some(kind) }.encode_to_vec();
        self.notify(place.room.bus(other(place.seat)), notice::Kind::Frame(frame)).await
    }

    async fn notify(&self, channel: String, kind: notice::Kind) -> RedisResult<()> {
        let notice = Notice { kind: Some(kind) }.encode_to_vec();
        self.redis.clone().publish(channel, notice).await
    }
}

pub fn encode(kind: server_frame::Kind) -> Bytes {
    ServerFrame { kind: Some(kind) }.encode_to_vec().into()
}

fn millis(duration: Duration) -> u64 {
    duration.as_secs() * 1000
}
