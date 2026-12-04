//! VoxBench benchmark binary.
//!
//! Serves the standard relay router (`/health`, `/ws/stream`, `/v1/sessions*`,
//! `/v1/chaos*`) with the virtual mock-latency pipeline armed, so the Python
//! harness measures deterministic per-hop timings without any network hop.
//! Differences from the `relay-rs` binary:
//!
//! * `AppState` carries a [`VirtualLatencies`] profile, so every live
//!   `/ws/stream` connection binds a `VirtualVoiceSink` instead of the plain
//!   `OfflineEcho` loopback.
//! * It listens on `127.0.0.1:0` and prints `BENCH_PORT=<port>` to stdout
//!   once the listener is bound, which is how the harness spawns it.
//! * `POST /bench/shutdown` answers `200` and then drains and exits.
//!
//! Latency overrides are optional environment variables; anything missing or
//! unparsable falls back to the `voice-py` offline-mock defaults.

use std::sync::{Arc, Mutex};

use axum::http::StatusCode;
use axum::routing::post;
use tokio::net::TcpListener;
use tokio::signal;
use tokio::sync::oneshot;

use relay_rs::api::{router_with_state, AppState};
use relay_rs::relay::VirtualLatencies;

/// VAD stage override (ms), defaulting to `MOCK_VAD_LATENCY_MS`.
const VAD_VAR: &str = "BENCH_VAD_MS";
/// STT stage override (ms), defaulting to `MOCK_STT_LATENCY_MS`.
const STT_VAR: &str = "BENCH_STT_MS";
/// LLM stage override (ms), defaulting to `MOCK_LLM_LATENCY_MS`.
const LLM_VAR: &str = "BENCH_LLM_MS";
/// TTS stage override (ms), defaulting to `MOCK_TTS_LATENCY_MS`.
const TTS_VAR: &str = "BENCH_TTS_MS";

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    // Same fmt subscriber as `main.rs`, but written to stderr: stdout is the
    // machine channel the harness reads, so it must carry exactly the
    // `BENCH_PORT=<port>` line and nothing else.
    tracing_subscriber::fmt()
        .with_writer(std::io::stderr)
        .init();

    // Pin the hop-timestamp origin at process start so every reported
    // nanosecond is relative to it, whatever order traffic arrives in.
    let start_instant = relay_rs::timestamp::start_instant();
    tracing::info!("bench hop clock pinned at {start_instant:?}");

    let defaults = VirtualLatencies::default();
    let latencies = VirtualLatencies {
        vad_ms: stage_ms(VAD_VAR, defaults.vad_ms),
        stt_ms: stage_ms(STT_VAR, defaults.stt_ms),
        llm_ms: stage_ms(LLM_VAR, defaults.llm_ms),
        tts_ms: stage_ms(TTS_VAR, defaults.tts_ms),
    };
    tracing::info!(
        "bench virtual pipeline armed: {latencies:?} (total {} ms)",
        latencies.total_ms()
    );

    let state = AppState::new().with_virtual_latencies(Some(latencies));
    let mut app = router_with_state(state);

    // `POST /bench/shutdown` answers 200 and releases the graceful-shutdown
    // future below, so the harness can retire the server per scenario.
    let (shutdown_tx, shutdown_rx) = oneshot::channel::<()>();
    // The trigger is shared because an axum handler has to be `Clone`; the
    // `Mutex` never crosses an await, it only guards the one-shot handoff.
    let trigger: Arc<Mutex<Option<oneshot::Sender<()>>>> = Arc::new(Mutex::new(Some(shutdown_tx)));
    app = app.route(
        "/bench/shutdown",
        post(move || {
            let trigger = trigger.clone();
            async move {
                let signal = trigger.lock().ok().and_then(|mut guard| guard.take());
                if let Some(signal) = signal {
                    let _ = signal.send(());
                }
                (StatusCode::OK, "bench server draining")
            }
        }),
    );

    let listener = TcpListener::bind("127.0.0.1:0").await?;
    let port = listener.local_addr()?.port();
    println!("BENCH_PORT={port}");

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal(shutdown_rx))
        .await?;

    tracing::info!("bench server shut down cleanly");
    Ok(())
}

/// Reads one stage latency override from the environment.
///
/// The variable is a pure override: a missing or unparsable value falls back
/// to the `voice-py` offline-mock default (and reports the fallback), so the
/// harness only needs to set the stages it actually varies.
fn stage_ms(var: &str, default: u64) -> u64 {
    match std::env::var(var) {
        Ok(raw) => match raw.trim().parse::<u64>() {
            Ok(ms) => ms,
            Err(error) => {
                tracing::warn!(
                    "{var}={raw:?} is not a millisecond count ({error}); using {default}"
                );
                default
            }
        },
        Err(_) => default,
    }
}

/// Completes on `POST /bench/shutdown`, Ctrl+C (all platforms) or SIGTERM.
async fn shutdown_signal(mut shutdown_rx: oneshot::Receiver<()>) {
    let ctrl_c = async {
        signal::ctrl_c()
            .await
            .expect("failed to install Ctrl+C handler");
    };

    #[cfg(unix)]
    let terminate = async {
        signal::unix::signal(signal::unix::SignalKind::terminate())
            .expect("failed to install SIGTERM handler")
            .recv()
            .await;
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = &mut shutdown_rx => tracing::info!("POST /bench/shutdown received, draining connections"),
        _ = ctrl_c => tracing::info!("Ctrl+C received, draining connections"),
        _ = terminate => tracing::info!("SIGTERM received, draining connections"),
    }
}
