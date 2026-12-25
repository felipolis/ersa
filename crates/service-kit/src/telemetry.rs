//! Traces, metrics and logs, sent with OpenTelemetry when there is somewhere to send them.

use std::{env, error::Error};

use opentelemetry::{global, trace::TracerProvider};
use opentelemetry_appender_tracing::layer::OpenTelemetryTracingBridge;
use opentelemetry_otlp::{LogExporter, MetricExporter, SpanExporter};
use opentelemetry_sdk::{
    Resource, logs::SdkLoggerProvider, metrics::SdkMeterProvider, trace::SdkTracerProvider,
};
use tracing_subscriber::{EnvFilter, Layer, layer::SubscriberExt, util::SubscriberInitExt};

/// Sends what is left when it goes out of scope.
pub struct Telemetry {
    exporters: Option<(SdkTracerProvider, SdkMeterProvider, SdkLoggerProvider)>,
}

pub fn start(service: &'static str) -> Result<Telemetry, Box<dyn Error + Send + Sync>> {
    let filter = || EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    let console = tracing_subscriber::fmt::layer().compact().with_target(false);
    let registry = tracing_subscriber::registry().with(console.with_filter(filter()));
    if env::var("OTEL_EXPORTER_OTLP_ENDPOINT").is_err() {
        registry.init();
        return Ok(Telemetry { exporters: None });
    }

    let resource = Resource::builder().with_service_name(service).build();
    let traces = SdkTracerProvider::builder()
        .with_batch_exporter(SpanExporter::builder().with_http().build()?)
        .with_resource(resource.clone())
        .build();
    let metrics = SdkMeterProvider::builder()
        .with_periodic_exporter(MetricExporter::builder().with_http().build()?)
        .with_resource(resource.clone())
        .build();
    let logs = SdkLoggerProvider::builder()
        .with_batch_exporter(LogExporter::builder().with_http().build()?)
        .with_resource(resource)
        .build();
    global::set_tracer_provider(traces.clone());
    global::set_meter_provider(metrics.clone());

    let spans = tracing_opentelemetry::layer().with_tracer(traces.tracer(service));
    registry
        .with(spans.with_filter(filter()))
        .with(OpenTelemetryTracingBridge::new(&logs).with_filter(filter()))
        .init();
    Ok(Telemetry { exporters: Some((traces, metrics, logs)) })
}

impl Drop for Telemetry {
    fn drop(&mut self) {
        if let Some((traces, metrics, logs)) = &self.exporters {
            // Nothing else can be done about a failure at this point.
            let _ = (traces.shutdown(), metrics.shutdown(), logs.shutdown());
        }
    }
}
