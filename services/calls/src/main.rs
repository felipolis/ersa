//! Calls: whoever has a seat in a room gets a short-lived password for coturn, the server that
//! relays voice and video so that neither person learns the address of the other.
//!
//! It keeps nothing and does not know which room a password was for.

mod access;

use std::{error::Error, sync::Arc};

use axum::{Router, extract::State, routing::post};
use ersa_protocol::{
    calls::{AccessReply, AccessRequest},
    passes::Audience,
};
use ersa_service_kit::{
    bao::Bao,
    config,
    http::{Failure, Proto, guard, health, serve, stop_signal},
    now_ms,
    passes::PassVerifier,
    telemetry,
};
use opentelemetry::{global, metrics::Counter};

use access::Access;

struct Calls {
    passes: PassVerifier,
    access: Access,
    started: Counter<u64>,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error + Send + Sync>> {
    let _telemetry = telemetry::start("calls")?;
    let bao = Arc::new(Bao::from_env()?);
    let calls = Calls {
        access: Access::new(bao.secret("calls", "turn_secret").await?, config::list("TURN_URLS")?),
        passes: PassVerifier::new(bao, Audience::Calls).await?,
        started: global::meter("calls").u64_counter("ersa.calls.access").build(),
    };
    let routes = Router::new().route("/api/calls/access", post(give_access));
    let routes = guard(routes.with_state(Arc::new(calls))).merge(health());
    serve(config::listen(4834)?, routes, stop_signal()).await?;
    Ok(())
}

async fn give_access(
    State(calls): State<Arc<Calls>>,
    Proto(request): Proto<AccessRequest>,
) -> Result<Proto<AccessReply>, Failure> {
    calls.passes.verify(&request.pass).await.ok_or(Failure::Refused)?;
    calls.started.add(1, &[]);
    Ok(Proto(calls.access.issue(now_ms())))
}
