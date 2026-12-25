//! Relay: carries sealed envelopes and pieces of files between the two devices of a room.
//!
//! It sees which seat sends, when, and bytes that all have the same size. It never sees a key.

mod hub;
mod pace;
mod socket;
mod store;

use std::{error::Error, sync::Arc, time::Duration};

use axum::{Router, routing::get};
use ersa_protocol::passes::Audience;
use ersa_service_kit::{
    bao::Bao,
    config,
    http::{health, serve, stop_signal},
    passes::PassVerifier,
    store::connect,
    telemetry,
};
use tokio_util::{sync::CancellationToken, task::TaskTracker};

use hub::Hub;
use socket::{Metrics, Relay};
use store::Store;

/// Time for the open connections to say goodbye when the process stops.
const FAREWELL: Duration = Duration::from_secs(10);

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error + Send + Sync>> {
    let _telemetry = telemetry::start("relay")?;
    let bao = Arc::new(Bao::from_env()?);
    let hub = Arc::new(Hub::default());
    let listener = Arc::clone(&hub);
    let redis = connect(
        &config::secret("REDIS_URL")?,
        Some(move |push| {
            listener.hear(&push);
            Ok::<_, redis::aio::SendError>(())
        }),
    )
    .await?;
    let relay = Arc::new(Relay {
        store: Store::new(redis),
        hub,
        passes: PassVerifier::new(bao, Audience::Relay).await?,
        origins: config::list("ORIGINS")?,
        metrics: Metrics::new(),
        stopping: CancellationToken::new(),
        conversations: TaskTracker::new(),
    });

    let routes = Router::new()
        .route("/relay", get(socket::open))
        .with_state(Arc::clone(&relay))
        .merge(health());
    let stopping = relay.stopping.clone();
    let stop = async move {
        stop_signal().await;
        stopping.cancel();
    };
    serve(config::listen(4833)?, routes, stop).await?;
    relay.conversations.close();
    let _ = tokio::time::timeout(FAREWELL, relay.conversations.wait()).await;
    Ok(())
}
