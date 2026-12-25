//! Rooms in Redis. Each step is a script, so two people arriving at the same instant can never
//! take the same seat.

use ersa_protocol::{passes::Seat, rooms::CloseReason};
use ersa_service_kit::{
    now_ms,
    store::{self, ABSENCE, Connection, LIFETIME, RoomKeys},
};
use redis::{AsyncCommands, RedisResult, Script, ScriptInvocation};
use subtle::ConstantTimeEq;

pub struct Store {
    redis: Connection,
    create: Script,
    join: Script,
}

pub enum Joined {
    Yes { expires_at_ms: u64 },
    Gone,
    Taken,
    Refused,
}

/// What one device brings to its seat.
pub struct Device<'a> {
    pub seat_key_hash: &'a [u8],
    pub key_share: &'a [u8],
}

/// Somebody who proved to own a seat.
pub struct Owner {
    pub seat: Seat,
    pub key_share: Vec<u8>,
    pub expires_at_ms: u64,
}

impl Store {
    pub fn new(redis: Connection) -> Self {
        Self {
            redis,
            // A device that did not hear the first answer may ask again.
            create: Script::new(
                "if redis.call('EXISTS', KEYS[1]) == 1 then
                   local host = redis.call('HGET', KEYS[1], 'host')
                   if host ~= ARGV[2] then return 0 end
                   return tonumber(redis.call('HGET', KEYS[1], 'expires'))
                 end
                 redis.call('HSET', KEYS[1], 'entry', ARGV[1], 'host', ARGV[2], 'expires', ARGV[4])
                 redis.call('PEXPIREAT', KEYS[1], ARGV[4])
                 redis.call('SET', KEYS[2], ARGV[3], 'PXAT', ARGV[4])
                 return tonumber(ARGV[4])",
            ),
            join: Script::new(
                "local room = redis.call('HMGET', KEYS[1], 'entry', 'guest', 'expires')
                 if not room[3] then return -1 end
                 if room[2] then
                   if room[2] ~= ARGV[2] then return -2 end
                   return tonumber(room[3])
                 end
                 if room[1] ~= ARGV[1] then return -3 end
                 redis.call('HSET', KEYS[1], 'guest', ARGV[2], 'expires', ARGV[4])
                 redis.call('HDEL', KEYS[1], 'entry')
                 redis.call('PEXPIREAT', KEYS[1], ARGV[4])
                 redis.call('SET', KEYS[2], ARGV[3], 'PX', ARGV[5])
                 return tonumber(ARGV[4])",
            ),
        }
    }

    /// Returns when the invite expires, or nothing if the room belongs to somebody else.
    pub async fn create(
        &self,
        room: &RoomKeys,
        entry_hash: &[u8],
        host: Device<'_>,
    ) -> RedisResult<Option<u64>> {
        let expires_at_ms = now_ms() + millis(LIFETIME);
        let mut call = self.create.key(room.room());
        call.key(room.share(Seat::Host))
            .arg(entry_hash)
            .arg(host.seat_key_hash)
            .arg(host.key_share)
            .arg(expires_at_ms);
        let expires_at_ms: u64 = self.run(&call).await?;
        Ok((expires_at_ms > 0).then_some(expires_at_ms))
    }

    /// Takes the only free seat. From here the conversation has one day.
    pub async fn join(
        &self,
        room: &RoomKeys,
        entry_hash: &[u8],
        guest: Device<'_>,
    ) -> RedisResult<Joined> {
        let mut call = self.join.key(room.room());
        call.key(room.share(Seat::Guest))
            .arg(entry_hash)
            .arg(guest.seat_key_hash)
            .arg(guest.key_share)
            .arg(now_ms() + millis(LIFETIME))
            .arg(millis(ABSENCE));
        let answer: i64 = self.run(&call).await?;
        Ok(match answer {
            -1 => Joined::Gone,
            -2 => Joined::Taken,
            -3 => Joined::Refused,
            expires => Joined::Yes { expires_at_ms: expires.unsigned_abs() },
        })
    }

    /// Runs a script that changes who may enter, and waits for a second Redis to have it too:
    /// if the first one dies now, nobody loses their seat.
    async fn run<T: redis::FromRedisValue>(&self, call: &ScriptInvocation<'_>) -> RedisResult<T> {
        let mut redis = self.redis.clone();
        let answer = call.invoke_async(&mut redis).await?;
        let _: i64 = redis::cmd("WAIT").arg(1).arg(100).query_async(&mut redis).await?;
        Ok(answer)
    }

    pub async fn owner(&self, room: &RoomKeys, seat_key_hash: &[u8]) -> RedisResult<Option<Owner>> {
        let mut redis = self.redis.clone();
        let (host, guest, expires): (Option<Vec<u8>>, Option<Vec<u8>>, Option<u64>) =
            redis.hmget(room.room(), &["host", "guest", "expires"]).await?;
        let owns = |hash: &Option<Vec<u8>>| {
            hash.as_ref().is_some_and(|hash| bool::from(hash.ct_eq(seat_key_hash)))
        };
        let seat = match (owns(&host), owns(&guest)) {
            (true, _) => Seat::Host,
            (_, true) => Seat::Guest,
            _ => return Ok(None),
        };
        let share: Option<Vec<u8>> = redis.get(room.share(seat)).await?;
        match (share, expires) {
            (Some(key_share), Some(expires_at_ms)) => {
                Ok(Some(Owner { seat, key_share, expires_at_ms }))
            }
            // Away for too long: the device can no longer open what it kept.
            _ => {
                store::close(&mut redis, room, CloseReason::Absent).await?;
                Ok(None)
            }
        }
    }

    pub async fn close(&self, room: &RoomKeys, reason: CloseReason) -> RedisResult<()> {
        store::close(&mut self.redis.clone(), room, reason).await
    }
}

fn millis(duration: std::time::Duration) -> u64 {
    duration.as_secs() * 1000
}
