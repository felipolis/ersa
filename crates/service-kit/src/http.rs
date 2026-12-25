//! Protobuf over HTTP, and the server around every service.

use std::{
    future::Future,
    io,
    net::{IpAddr, SocketAddr},
    time::Duration,
};

use axum::{
    Router,
    body::Bytes,
    extract::{FromRequest, FromRequestParts, Request},
    http::{
        HeaderValue, StatusCode,
        header::{CACHE_CONTROL, CONTENT_TYPE},
        request::Parts,
    },
    response::{IntoResponse, Response},
    routing::get,
};
use ersa_protocol::{
    Message,
    rooms::{Problem, problem},
};
use tokio::net::TcpListener;
use tower_http::{
    limit::RequestBodyLimitLayer, set_header::SetResponseHeaderLayer, timeout::TimeoutLayer,
    trace::TraceLayer,
};

const PROTOBUF: HeaderValue = HeaderValue::from_static("application/x-protobuf");
/// No request of Ersa is close to this size.
const LARGEST_BODY: usize = 4096;
const LONGEST_REQUEST: Duration = Duration::from_secs(10);
/// Written by our gateway, over whatever came from outside with the same name.
const ADDRESS: &str = "x-client-address";

/// A Protobuf message as the body of a request or of a response.
pub struct Proto<T>(pub T);

impl<T: Message + Default, S: Send + Sync> FromRequest<S> for Proto<T> {
    type Rejection = Failure;

    async fn from_request(request: Request, state: &S) -> Result<Self, Failure> {
        let bytes = Bytes::from_request(request, state).await.map_err(|_| Failure::Malformed)?;
        T::decode(bytes).map(Self).map_err(|_| Failure::Malformed)
    }
}

impl<T: Message> IntoResponse for Proto<T> {
    fn into_response(self) -> Response {
        ([(CONTENT_TYPE, PROTOBUF)], self.0.encode_to_vec()).into_response()
    }
}

/// Everything that may go wrong with a request, as far as the device is told.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Failure {
    Malformed,
    Gone,
    Taken,
    Refused,
    TooMany,
    Unavailable,
}

impl IntoResponse for Failure {
    fn into_response(self) -> Response {
        let (status, code) = match self {
            Self::Malformed => (StatusCode::BAD_REQUEST, problem::Code::Malformed),
            Self::Gone => (StatusCode::GONE, problem::Code::Gone),
            Self::Taken => (StatusCode::CONFLICT, problem::Code::Taken),
            Self::Refused => (StatusCode::FORBIDDEN, problem::Code::Refused),
            Self::TooMany => (StatusCode::TOO_MANY_REQUESTS, problem::Code::TooMany),
            Self::Unavailable => (StatusCode::SERVICE_UNAVAILABLE, problem::Code::Unavailable),
        };
        (status, Proto(Problem { code: code.into() })).into_response()
    }
}

/// Keeps the detail in our logs and tells the device only that it may try again.
pub fn unavailable(error: impl std::error::Error + 'static) -> Failure {
    tracing::error!(error = &error as &dyn std::error::Error, "a dependency failed");
    Failure::Unavailable
}

/// Address of whoever asked, used only to count requests and never written anywhere.
pub struct ClientAddress(pub Option<IpAddr>);

impl<S: Send + Sync> FromRequestParts<S> for ClientAddress {
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(parts: &mut Parts, _: &S) -> Result<Self, Self::Rejection> {
        let address =
            parts.headers.get(ADDRESS).and_then(|value| value.to_str().ok()?.parse().ok());
        Ok(Self(address))
    }
}

/// Answers for as long as the process may receive people.
pub fn health<S: Clone + Send + Sync + 'static>() -> Router<S> {
    Router::new().route("/healthz", get(|| async { StatusCode::OK }))
}

/// Limits and traces for the routes that answer at once. Not for sockets, which stay open.
pub fn guard(routes: Router) -> Router {
    routes
        .layer(SetResponseHeaderLayer::overriding(
            CACHE_CONTROL,
            HeaderValue::from_static("no-store"),
        ))
        .layer(RequestBodyLimitLayer::new(LARGEST_BODY))
        .layer(TimeoutLayer::with_status_code(StatusCode::GATEWAY_TIMEOUT, LONGEST_REQUEST))
        // Only the route and the result: neither the headers nor the body.
        .layer(TraceLayer::new_for_http().make_span_with(|request: &Request| {
            tracing::info_span!("request", method = %request.method(), route = request.uri().path())
        }))
}

pub async fn serve(
    address: SocketAddr,
    routes: Router,
    stop: impl Future<Output = ()> + Send + 'static,
) -> io::Result<()> {
    let listener = TcpListener::bind(address).await?;
    tracing::info!(%address, "ready");
    axum::serve(listener, routes).with_graceful_shutdown(stop).await
}

/// Resolves when somebody asks the process to stop.
pub async fn stop_signal() {
    let interrupt = async {
        if tokio::signal::ctrl_c().await.is_err() {
            std::future::pending::<()>().await;
        }
    };
    #[cfg(unix)]
    let terminate = async {
        use tokio::signal::unix::{SignalKind, signal};
        match signal(SignalKind::terminate()) {
            Ok(mut signal) => drop(signal.recv().await),
            Err(_) => std::future::pending().await,
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        () = interrupt => {}
        () = terminate => {}
    }
}
