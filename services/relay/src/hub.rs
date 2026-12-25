//! Joins the connections of this copy of the relay to the channels in Redis, so the two people
//! may be connected to different copies.

use std::{
    collections::HashMap,
    hash::{BuildHasher, RandomState},
    sync::{Mutex, MutexGuard, PoisonError},
};

use ersa_protocol::{
    ENVELOPE_BYTES, Message,
    relay::{Notice, notice},
};
use ersa_service_kit::store::Connection;
use redis::{PushInfo, PushKind, RedisResult, from_redis_value_ref};
use tokio::sync::mpsc;

/// Notices that may wait for a slow device.
const WAITING: usize = 1024;
/// Pieces of files are large, so far fewer of them may wait. A lost one is asked for again.
const WAITING_PIECES: usize = 32;
const LOCKS: usize = 64;

pub struct Hub {
    listeners: Mutex<HashMap<String, Vec<Listener>>>,
    /// Entering and leaving the same channel have to happen one at a time.
    changing: [tokio::sync::Mutex<()>; LOCKS],
    hasher: RandomState,
}

struct Listener {
    connection: u64,
    notices: mpsc::Sender<notice::Kind>,
}

impl Default for Hub {
    fn default() -> Self {
        Self {
            listeners: Mutex::default(),
            changing: std::array::from_fn(|_| tokio::sync::Mutex::default()),
            hasher: RandomState::new(),
        }
    }
}

impl Hub {
    /// Starts to listen. The channel closes if this side is too slow to keep up.
    pub async fn listen(
        &self,
        redis: &mut Connection,
        channel: &str,
        connection: u64,
    ) -> RedisResult<mpsc::Receiver<notice::Kind>> {
        let (notices, receiver) = mpsc::channel(WAITING);
        let _changing = self.lock(channel).await;
        let first = {
            let mut listeners = self.listeners();
            let here = listeners.entry(channel.to_owned()).or_default();
            here.push(Listener { connection, notices });
            here.len() == 1
        };
        if first && let Err(error) = redis.subscribe(channel).await {
            self.remove(channel, connection);
            return Err(error);
        }
        Ok(receiver)
    }

    pub async fn stop_listening(&self, redis: &mut Connection, channel: &str, connection: u64) {
        let _changing = self.lock(channel).await;
        if self.remove(channel, connection) {
            // If this fails the connection to Redis is gone, and the subscription with it.
            let _ = redis.unsubscribe(channel).await;
        }
    }

    /// Receives everything that Redis publishes.
    pub fn hear(&self, push: &PushInfo) {
        let (PushKind::Message, [channel, payload]) = (&push.kind, &push.data[..]) else { return };
        let (Ok(channel), Ok(payload)) =
            (from_redis_value_ref::<String>(channel), from_redis_value_ref::<Vec<u8>>(payload))
        else {
            return;
        };
        let Ok(Notice { kind: Some(notice) }) = Notice::decode(&payload[..]) else { return };
        let is_piece =
            matches!(&notice, notice::Kind::Frame(frame) if frame.len() > 2 * ENVELOPE_BYTES);
        let mut listeners = self.listeners();
        let Some(here) = listeners.get_mut(&channel) else { return };
        here.retain(|listener| {
            let waiting = WAITING - listener.notices.capacity();
            if is_piece && waiting >= WAITING_PIECES {
                return true;
            }
            listener.notices.try_send(notice.clone()).is_ok()
        });
    }

    /// Returns whether nobody else is listening to the channel.
    fn remove(&self, channel: &str, connection: u64) -> bool {
        let mut listeners = self.listeners();
        let Some(here) = listeners.get_mut(channel) else { return false };
        here.retain(|listener| listener.connection != connection);
        let empty = here.is_empty();
        if empty {
            listeners.remove(channel);
        }
        empty
    }

    fn listeners(&self) -> MutexGuard<'_, HashMap<String, Vec<Listener>>> {
        self.listeners.lock().unwrap_or_else(PoisonError::into_inner)
    }

    async fn lock(&self, channel: &str) -> tokio::sync::MutexGuard<'_, ()> {
        let position = self.hasher.hash_one(channel) % LOCKS as u64;
        self.changing[position as usize].lock().await
    }
}

#[cfg(test)]
mod tests {
    use redis::Value;

    use super::*;

    fn push(channel: &str, size: usize) -> PushInfo {
        let notice = Notice { kind: Some(notice::Kind::Frame(vec![7; size])) };
        let data = [channel.as_bytes().to_vec(), notice.encode_to_vec()];
        PushInfo {
            kind: PushKind::Message,
            data: data.into_iter().map(Value::BulkString).collect(),
        }
    }

    fn listening(hub: &Hub, connection: u64) -> mpsc::Receiver<notice::Kind> {
        let (notices, receiver) = mpsc::channel(WAITING);
        let listener = Listener { connection, notices };
        hub.listeners().entry("bus".into()).or_default().push(listener);
        receiver
    }

    #[test]
    fn everybody_on_the_channel_hears_and_nobody_else() {
        let hub = Hub::default();
        let (mut one, mut two) = (listening(&hub, 1), listening(&hub, 2));
        hub.hear(&push("bus", 10));
        hub.hear(&push("another bus", 10));
        for listener in [&mut one, &mut two] {
            assert!(listener.try_recv().is_ok());
            assert!(listener.try_recv().is_err());
        }
    }

    #[test]
    fn a_slow_device_loses_pieces_before_envelopes() {
        let hub = Hub::default();
        let slow = listening(&hub, 1);
        for _ in 0..100 {
            hub.hear(&push("bus", 64 * 1024));
        }
        assert_eq!(slow.len(), WAITING_PIECES);
        for _ in 0..100 {
            hub.hear(&push("bus", ENVELOPE_BYTES));
        }
        assert_eq!(slow.len(), WAITING_PIECES + 100);
        assert!(!slow.is_closed());
        for _ in 0..WAITING {
            hub.hear(&push("bus", ENVELOPE_BYTES));
        }
        assert!(slow.is_closed(), "too slow to keep up");
    }

    #[test]
    fn the_last_one_out_is_noticed() {
        let hub = Hub::default();
        let _receivers = (listening(&hub, 1), listening(&hub, 2));
        assert!(!hub.remove("bus", 1));
        assert!(hub.remove("bus", 2));
        assert!(hub.listeners().is_empty());
    }
}
