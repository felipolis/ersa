//! One connection, from the first frame to the goodbye.

use std::{
    convert::Infallible,
    sync::Arc,
    time::{Duration, Instant},
};

use axum::{
    extract::{
        State as AppState, WebSocketUpgrade,
        ws::{CloseFrame, Message as Frame, WebSocket},
    },
    http::{HeaderMap, StatusCode, header::ORIGIN},
    response::{IntoResponse, Response},
};
use bytes::Bytes;
use ersa_protocol::{
    ENVELOPE_BYTES, Message, SEALED_PIECE_BYTES, TRANSFER_ID_BYTES,
    passes::Pass,
    relay::{
        ClientFrame, Closed, Pong, Ready, Refused, ServerFrame, Stored, client_frame, notice,
        refused, server_frame,
    },
    rooms::CloseReason,
};
use ersa_service_kit::{now_ms, passes::PassVerifier, store::RoomKeys};
use opentelemetry::{
    global,
    metrics::{Counter, UpDownCounter},
};
use redis::RedisError;
use tokio::{
    sync::mpsc,
    time::{MissedTickBehavior, interval, sleep_until, timeout},
};
use tokio_util::{sync::CancellationToken, task::TaskTracker};

use crate::{
    hub::Hub,
    pace::Pace,
    store::{Delivered, Other, Place, State, Store, encode},
};

/// A sealed piece and the few bytes around it.
const LARGEST_FRAME: usize = SEALED_PIECE_BYTES + 128;
const FIRST_FRAME: Duration = Duration::from_secs(10);
const TICK: Duration = Duration::from_secs(15);
/// Three ticks without a sign of life.
const SILENCE: Duration = Duration::from_secs(45);
/// A device that takes longer than this to receive one frame is not there any more.
const SLOWEST_SEND: Duration = Duration::from_secs(20);

/// WebSocket codes: the browser only shows them to our own code.
const RESTARTING: u16 = 1012;
const TRY_AGAIN: u16 = 1013;
const DONE: u16 = 1000;

pub struct Relay {
    pub store: Store,
    pub hub: Arc<Hub>,
    pub passes: PassVerifier,
    pub origins: Vec<String>,
    pub metrics: Metrics,
    pub stopping: CancellationToken,
    pub conversations: TaskTracker,
}

pub struct Metrics {
    connections: UpDownCounter<i64>,
    envelopes: Counter<u64>,
    pieces: Counter<u64>,
}

impl Metrics {
    pub fn new() -> Self {
        let meter = global::meter("relay");
        Self {
            connections: meter.i64_up_down_counter("ersa.relay.connections").build(),
            envelopes: meter.u64_counter("ersa.relay.envelopes").build(),
            pieces: meter.u64_counter("ersa.relay.pieces").build(),
        }
    }
}

/// Why a connection ends.
#[derive(Debug, thiserror::Error)]
enum Goodbye {
    #[error("Redis failed")]
    Store(#[from] RedisError),
    /// The device left, is too slow or stopped answering.
    #[error("the device is gone")]
    Lost,
    #[error("the relay is restarting")]
    Restarting,
    #[error("refused")]
    Refused(refused::Reason),
    #[error("the room ended")]
    Closed(CloseReason),
}

pub async fn open(
    AppState(relay): AppState<Arc<Relay>>,
    headers: HeaderMap,
    upgrade: WebSocketUpgrade,
) -> Response {
    // Another site cannot use the browser of a visitor to talk to us.
    let origin = headers.get(ORIGIN).and_then(|origin| origin.to_str().ok());
    if !origin.is_some_and(|origin| relay.origins.iter().any(|ours| ours == origin)) {
        return StatusCode::FORBIDDEN.into_response();
    }
    upgrade
        .max_message_size(LARGEST_FRAME)
        .max_frame_size(LARGEST_FRAME)
        .write_buffer_size(0)
        .on_upgrade(async move |socket| {
            let conversations = relay.conversations.clone();
            conversations.track_future(attend(relay, socket)).await;
        })
}

async fn attend(relay: Arc<Relay>, mut socket: WebSocket) {
    let place = match enter(&relay, &mut socket).await {
        Ok(place) => place,
        Err(goodbye) => return say_goodbye(&mut socket, goodbye).await,
    };
    relay.metrics.connections.add(1, &[]);
    let channel = place.room.bus(place.seat);
    let mut redis = relay.store.redis.clone();
    let mut last = Other { joined: false, present: false, expires_at_ms: 0 };
    // Listens before looking at what was waiting, so nothing falls in between.
    let goodbye = match relay.hub.listen(&mut redis, &channel, place.connection).await {
        Ok(notices) => {
            let mut conversation = Conversation {
                relay: &relay,
                socket: &mut socket,
                place: &place,
                other: &mut last,
            };
            conversation.run(notices).await
        }
        Err(error) => Goodbye::Store(error),
    };
    relay.hub.stop_listening(&mut redis, &channel, place.connection).await;
    if let Err(error) = relay.store.leave(&place, last).await {
        tracing::warn!(error = &error as &dyn std::error::Error, "could not say that a seat left");
    }
    relay.metrics.connections.add(-1, &[]);
    say_goodbye(&mut socket, goodbye).await;
}

/// The first frame has to bring a pass that was never used.
async fn enter(relay: &Relay, socket: &mut WebSocket) -> Result<Place, Goodbye> {
    let first = timeout(FIRST_FRAME, socket.recv()).await.map_err(|_| Goodbye::Lost)?;
    let Some(Ok(Frame::Binary(bytes))) = first else { return Err(Goodbye::Lost) };
    let Ok(ClientFrame { kind: Some(client_frame::Kind::Hello(hello)) }) =
        ClientFrame::decode(bytes)
    else {
        return Err(Goodbye::Refused(refused::Reason::Malformed));
    };
    let refused = Goodbye::Refused(refused::Reason::Pass);
    let Some(pass) = relay.passes.verify(&hello.pass).await else { return Err(refused) };
    if !relay.store.spend_pass(&pass.id).await? {
        return Err(refused);
    }
    place(&pass).ok_or(refused)
}

fn place(pass: &Pass) -> Option<Place> {
    let room = RoomKeys::new(&pass.room_id)?;
    Some(Place { room, seat: pass.seat(), connection: rand::random() })
}

struct Conversation<'a> {
    relay: &'a Relay,
    socket: &'a mut WebSocket,
    place: &'a Place,
    /// What this device was last told about the other person.
    other: &'a mut Other,
}

impl Conversation<'_> {
    async fn run(&mut self, notices: mpsc::Receiver<notice::Kind>) -> Goodbye {
        match self.talk(notices).await {
            Ok(never) => match never {},
            Err(goodbye) => goodbye,
        }
    }

    async fn talk(
        &mut self,
        mut notices: mpsc::Receiver<notice::Kind>,
    ) -> Result<Infallible, Goodbye> {
        *self.other = here(self.relay.store.arrive(self.place).await?)?;
        let ready = Ready {
            seat: self.place.seat.into(),
            now_ms: now_ms(),
            other: Some((*self.other).into()),
        };
        self.send(server_frame::Kind::Ready(ready)).await?;
        self.send_waiting().await?;

        // An ordinary conversation never gets near these.
        let (mut small, mut pieces) = (Pace::new(60, 600), Pace::new(400, 64));
        let mut read_again_at = Instant::now();
        let mut heard_at = Instant::now();
        let mut tick = interval(TICK);
        tick.set_missed_tick_behavior(MissedTickBehavior::Delay);
        tick.reset();
        loop {
            let now = Instant::now();
            tokio::select! {
                biased;
                () = self.relay.stopping.cancelled() => return Err(Goodbye::Restarting),
                notice = notices.recv() => {
                    self.pass_notice(notice.ok_or(Goodbye::Lost)?).await?;
                }
                _ = tick.tick() => {
                    if heard_at.elapsed() > SILENCE {
                        return Err(Goodbye::Lost);
                    }
                    self.renew().await?;
                }
                () = sleep_until(read_again_at.into()), if read_again_at > now => {}
                frame = self.socket.recv(), if read_again_at <= now => {
                    heard_at = now;
                    let bytes = match frame {
                        Some(Ok(Frame::Binary(bytes))) => bytes,
                        Some(Ok(Frame::Ping(_) | Frame::Pong(_))) => continue,
                        _ => return Err(Goodbye::Lost),
                    };
                    let pace = if bytes.len() > 2 * ENVELOPE_BYTES { &mut pieces } else { &mut small };
                    if let Some(until) = pace.spend(now) {
                        read_again_at = until;
                    }
                    self.obey(bytes).await?;
                }
            }
        }
    }

    async fn obey(&mut self, bytes: Bytes) -> Result<(), Goodbye> {
        let malformed = Goodbye::Refused(refused::Reason::Malformed);
        let Ok(ClientFrame { kind: Some(kind) }) = ClientFrame::decode(bytes) else {
            return Err(malformed);
        };
        let Relay { store, metrics, .. } = self.relay;
        match kind {
            client_frame::Kind::Envelope(envelope) if envelope.sealed.len() == ENVELOPE_BYTES => {
                let number = envelope.number;
                let answer = match store.deliver(self.place, envelope).await? {
                    Delivered::Yes => {
                        metrics.envelopes.add(1, &[]);
                        server_frame::Kind::Stored(Stored { number })
                    }
                    Delivered::Full => {
                        let reason = refused::Reason::Full.into();
                        server_frame::Kind::Refused(Refused { reason, number })
                    }
                    Delivered::Gone => return Err(Goodbye::Closed(CloseReason::Ended)),
                };
                self.send(answer).await
            }
            client_frame::Kind::Received(received) => {
                Ok(store.forget(self.place, received.up_to).await?)
            }
            client_frame::Kind::Piece(piece)
                if piece.sealed.len() <= SEALED_PIECE_BYTES
                    && piece.transfer.len() == TRANSFER_ID_BYTES =>
            {
                metrics.pieces.add(1, &[]);
                Ok(store.pass_on(self.place, server_frame::Kind::Piece(piece)).await?)
            }
            client_frame::Kind::PieceReceived(received)
                if received.transfer.len() == TRANSFER_ID_BYTES =>
            {
                let kind = server_frame::Kind::PieceReceived(received);
                Ok(store.pass_on(self.place, kind).await?)
            }
            client_frame::Kind::Ping(_) => self.send(server_frame::Kind::Pong(Pong {})).await,
            _ => Err(malformed),
        }
    }

    async fn pass_notice(&mut self, notice: notice::Kind) -> Result<(), Goodbye> {
        match notice {
            notice::Kind::Frame(frame) => {
                // Remembers what the device now knows, to repeat it only when it changes.
                if let Ok(ServerFrame { kind: Some(server_frame::Kind::Presence(presence)) }) =
                    ServerFrame::decode(&frame[..])
                {
                    *self.other = presence.into();
                }
                self.send_bytes(frame.into()).await
            }
            notice::Kind::ReplacedBy(connection) => {
                if connection == self.place.connection.to_be_bytes() {
                    return Ok(());
                }
                Err(Goodbye::Refused(refused::Reason::Replaced))
            }
            notice::Kind::Closed(reason) => {
                let reason = CloseReason::try_from(reason).unwrap_or(CloseReason::Ended);
                Err(Goodbye::Closed(reason))
            }
        }
    }

    /// Every few seconds: still here, is the other person, did anything get lost on the way.
    async fn renew(&mut self) -> Result<(), Goodbye> {
        let other = here(self.relay.store.stay(self.place).await?)?;
        if *self.other != other {
            *self.other = other;
            self.send(server_frame::Kind::Presence(other.into())).await?;
        }
        self.send_waiting().await?;
        self.write(Frame::Ping(Bytes::new())).await
    }

    /// A repeated envelope does no harm: the device notices the number.
    async fn send_waiting(&mut self) -> Result<(), Goodbye> {
        for envelope in self.relay.store.waiting(self.place).await? {
            self.send(server_frame::Kind::Envelope(envelope)).await?;
        }
        Ok(())
    }

    async fn send(&mut self, kind: server_frame::Kind) -> Result<(), Goodbye> {
        self.send_bytes(encode(kind)).await
    }

    async fn send_bytes(&mut self, bytes: Bytes) -> Result<(), Goodbye> {
        self.write(Frame::Binary(bytes)).await
    }

    async fn write(&mut self, frame: Frame) -> Result<(), Goodbye> {
        match timeout(SLOWEST_SEND, self.socket.send(frame)).await {
            Ok(Ok(())) => Ok(()),
            _ => Err(Goodbye::Lost),
        }
    }
}

fn here(state: State) -> Result<Other, Goodbye> {
    match state {
        State::Here(other) => Ok(other),
        State::Replaced => Err(Goodbye::Refused(refused::Reason::Replaced)),
        State::Closed(reason) => Err(Goodbye::Closed(reason)),
    }
}

async fn say_goodbye(socket: &mut WebSocket, goodbye: Goodbye) {
    let (last_words, code) = match goodbye {
        Goodbye::Lost => return,
        Goodbye::Restarting => (None, RESTARTING),
        Goodbye::Store(error) => {
            tracing::error!(error = &error as &dyn std::error::Error, "Redis failed");
            (None, TRY_AGAIN)
        }
        Goodbye::Refused(reason) => {
            let refused = Refused { reason: reason.into(), number: 0 };
            (Some(server_frame::Kind::Refused(refused)), DONE)
        }
        Goodbye::Closed(reason) => {
            (Some(server_frame::Kind::Closed(Closed { reason: reason.into() })), DONE)
        }
    };
    let farewell = async {
        if let Some(kind) = last_words {
            socket.send(Frame::Binary(encode(kind))).await?;
        }
        let close = CloseFrame { code, reason: "".into() };
        socket.send(Frame::Close(Some(close))).await
    };
    // The device may already be gone, and then there is nobody to tell.
    let _ = timeout(SLOWEST_SEND, farewell).await;
}
