//! Rooms: opens a room for two, lets one more person in and never a third, keeps the server's
//! half of each device's key and hands out the passes for the relay and for calls.
//!
//! It never learns the invite link, the spoken code or anything the two people say.

mod challenge;
mod limits;
mod routes;
mod store;

use std::{error::Error, sync::Arc};

use ersa_service_kit::{
    bao::Bao,
    config,
    http::{health, serve, stop_signal},
    passes::PassIssuer,
    store::connect,
    telemetry,
};
use redis::aio::SendError;

use challenge::Challenges;
use limits::Limits;
use routes::Rooms;
use store::Store;

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error + Send + Sync>> {
    let _telemetry = telemetry::start("rooms")?;
    let bao = Arc::new(Bao::from_env()?);
    let challenge_key = bao.secret("rooms", "challenge_key").await?;
    let redis =
        connect(&config::secret("REDIS_URL")?, None::<fn(_) -> Result<(), SendError>>).await?;
    let rooms = Rooms {
        store: Store::new(redis.clone()),
        limits: Limits::new(redis, config::or("LIMIT_SCALE", 1)?),
        challenges: Challenges::new(&challenge_key, config::or("CHALLENGE_DIFFICULTY", 18)?),
        passes: PassIssuer::new(bao),
    };
    let routes = routes::routes(rooms).merge(health());
    serve(config::listen(4832)?, routes, stop_signal()).await?;
    Ok(())
}
