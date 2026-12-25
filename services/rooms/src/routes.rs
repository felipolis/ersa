//! What a device may ask. The room goes in the body, never in the address, so it does not end
//! up in anybody's log.

use std::{net::IpAddr, sync::Arc};

use axum::{Router, extract::State, routing::post};
use ersa_protocol::{
    KEY_BYTES,
    passes::{Audience, Seat},
    rooms::{
        ChallengeReply, CloseReason, CloseRequest, CreateRequest, JoinRequest, SeatReply,
        SeatRequest,
    },
};
use ersa_service_kit::{
    http::{ClientAddress, Failure, Proto, guard, unavailable},
    now_ms,
    passes::PassIssuer,
    store::RoomKeys,
};
use opentelemetry::{global, metrics::Counter};
use sha2::{Digest, Sha256};

use crate::{
    challenge::Challenges,
    limits::{Action, Limits},
    store::{Device, Joined, Store},
};

pub struct Rooms {
    pub store: Store,
    pub limits: Limits,
    pub challenges: Challenges,
    pub passes: PassIssuer,
}

struct App {
    rooms: Rooms,
    created: Counter<u64>,
    joined: Counter<u64>,
}

type Reply<T> = Result<Proto<T>, Failure>;

pub fn routes(rooms: Rooms) -> Router {
    let meter = global::meter("rooms");
    let app = App {
        rooms,
        created: meter.u64_counter("ersa.rooms.created").build(),
        joined: meter.u64_counter("ersa.rooms.joined").build(),
    };
    let routes = Router::new()
        .route("/api/rooms/challenge", post(challenge))
        .route("/api/rooms/create", post(create))
        .route("/api/rooms/join", post(join))
        .route("/api/rooms/seat", post(seat))
        .route("/api/rooms/close", post(close))
        .with_state(Arc::new(app));
    guard(routes)
}

impl Rooms {
    async fn allow(&self, action: Action, address: Option<IpAddr>) -> Result<(), Failure> {
        let allowed = self.limits.allow(action, address).await.map_err(unavailable)?;
        if allowed { Ok(()) } else { Err(Failure::TooMany) }
    }

    async fn reply(
        &self,
        room_id: &[u8],
        seat: Seat,
        audience: Audience,
        key_share: Vec<u8>,
        expires_at_ms: u64,
    ) -> Reply<SeatReply> {
        let pass = self.passes.issue(room_id, seat, audience).await.map_err(unavailable)?;
        Ok(Proto(SeatReply { pass, key_share, expires_at_ms, now_ms: now_ms() }))
    }
}

async fn challenge(
    State(app): State<Arc<App>>,
    ClientAddress(address): ClientAddress,
) -> Reply<ChallengeReply> {
    app.rooms.allow(Action::Other, address).await?;
    Ok(Proto(app.rooms.challenges.issue()))
}

async fn create(
    State(app): State<Arc<App>>,
    ClientAddress(address): ClientAddress,
    Proto(request): Proto<CreateRequest>,
) -> Reply<SeatReply> {
    let room = RoomKeys::new(&request.room_id).ok_or(Failure::Malformed)?;
    keys([&request.entry_hash, &request.seat_key_hash, &request.key_share])?;
    if !app.rooms.challenges.accepts(&request.challenge, &request.room_id, request.answer) {
        return Err(Failure::Refused);
    }
    app.rooms.allow(Action::Create, address).await?;
    let host = Device { seat_key_hash: &request.seat_key_hash, key_share: &request.key_share };
    let created = app.rooms.store.create(&room, &request.entry_hash, host).await;
    let expires_at_ms = created.map_err(unavailable)?.ok_or(Failure::Taken)?;
    app.created.add(1, &[]);
    app.rooms.reply(&request.room_id, Seat::Host, Audience::Relay, Vec::new(), expires_at_ms).await
}

async fn join(
    State(app): State<Arc<App>>,
    ClientAddress(address): ClientAddress,
    Proto(request): Proto<JoinRequest>,
) -> Reply<SeatReply> {
    app.rooms.allow(Action::Join, address).await?;
    let room = RoomKeys::new(&request.room_id).ok_or(Failure::Malformed)?;
    keys([&request.entry_proof, &request.seat_key_hash, &request.key_share])?;
    let guest = Device { seat_key_hash: &request.seat_key_hash, key_share: &request.key_share };
    let entry_hash = Sha256::digest(&request.entry_proof);
    let joined = app.rooms.store.join(&room, &entry_hash, guest).await;
    let expires_at_ms = match joined.map_err(unavailable)? {
        Joined::Yes { expires_at_ms } => expires_at_ms,
        Joined::Gone => return Err(Failure::Gone),
        Joined::Taken => return Err(Failure::Taken),
        Joined::Refused => return Err(Failure::Refused),
    };
    app.joined.add(1, &[]);
    app.rooms.reply(&request.room_id, Seat::Guest, Audience::Relay, Vec::new(), expires_at_ms).await
}

/// A new pass for whoever already has a seat, with the server's half of the device's key.
async fn seat(
    State(app): State<Arc<App>>,
    ClientAddress(address): ClientAddress,
    Proto(request): Proto<SeatRequest>,
) -> Reply<SeatReply> {
    app.rooms.allow(Action::Other, address).await?;
    let room = RoomKeys::new(&request.room_id).ok_or(Failure::Malformed)?;
    let audience = match request.audience() {
        Audience::Unspecified => return Err(Failure::Malformed),
        audience => audience,
    };
    let hash = Sha256::digest(&request.seat_key);
    let owner = app.rooms.store.owner(&room, &hash).await.map_err(unavailable)?;
    let owner = owner.ok_or(Failure::Gone)?;
    let key_share = if audience == Audience::Relay { owner.key_share } else { Vec::new() };
    app.rooms.reply(&request.room_id, owner.seat, audience, key_share, owner.expires_at_ms).await
}

async fn close(
    State(app): State<Arc<App>>,
    ClientAddress(address): ClientAddress,
    Proto(request): Proto<CloseRequest>,
) -> Result<(), Failure> {
    app.rooms.allow(Action::Other, address).await?;
    let room = RoomKeys::new(&request.room_id).ok_or(Failure::Malformed)?;
    let reason = match request.reason() {
        CloseReason::Unspecified => CloseReason::Ended,
        reason => reason,
    };
    let hash = Sha256::digest(&request.seat_key);
    // A room that no longer exists is already closed.
    if app.rooms.store.owner(&room, &hash).await.map_err(unavailable)?.is_some() {
        app.rooms.store.close(&room, reason).await.map_err(unavailable)?;
    }
    Ok(())
}

fn keys<const N: usize>(keys: [&[u8]; N]) -> Result<(), Failure> {
    if keys.iter().all(|key| key.len() == KEY_BYTES) { Ok(()) } else { Err(Failure::Malformed) }
}
