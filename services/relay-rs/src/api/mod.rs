//! HTTP + WebSocket router for the relay.

use std::collections::HashMap;
use std::sync::Arc;

use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde_json::json;

use crate::chaos::{ChaosConfig, ChaosConfigError, ChaosInjector};
use crate::relay::voice_sink::{OfflineEcho, VoiceSink};
use crate::relay::Session;

pub mod chaos;
pub mod health;
pub mod sessions;

/// Shared router state: session registry, global chaos injector and the
/// process voice sink.
///
/// Every gate is a `tokio::sync::Mutex` because handlers may hold it across
/// `.await` (WebSocket loops, channel sends), and a `std::sync::Mutex` guard
/// is not `Send`.
#[derive(Debug, Clone)]
pub struct AppState {
    /// Open relay sessions, keyed by session id.
    pub sessions: Arc<tokio::sync::Mutex<HashMap<String, Session>>>,
    /// Live global chaos injector (the default new sessions inherit).
    pub chaos: Arc<tokio::sync::Mutex<ChaosInjector>>,
    /// Process default voice sink.
    ///
    /// [`OfflineEcho`] is the hermetic default; Step 5 swaps it for
    /// `LiveVoiceSink` (tokio-tungstenite to `voice-py`) through
    /// [`AppState::with_voice_sink`]. Live `/ws/stream` connections bind
    /// their own [`OfflineEcho`] loopback channel, so frames always return
    /// to the session that produced them.
    pub voice_sink: Arc<dyn VoiceSink>,
}

impl AppState {
    /// Builds state with the default [`OfflineEcho`] sink.
    pub fn new() -> Self {
        Self::with_voice_sink(Arc::new(OfflineEcho::detached()))
    }

    /// Builds state around an explicit voice sink.
    pub fn with_voice_sink(voice_sink: Arc<dyn VoiceSink>) -> Self {
        Self {
            sessions: Arc::new(tokio::sync::Mutex::new(HashMap::new())),
            chaos: Arc::new(tokio::sync::Mutex::new(ChaosInjector::new(
                ChaosConfig::default(),
            ))),
            voice_sink,
        }
    }
}

impl Default for AppState {
    fn default() -> Self {
        Self::new()
    }
}

/// Builds the relay's HTTP + WebSocket router.
///
/// The state type is applied eagerly via [`Router::with_state`] (axum 0.7
/// pattern): the returned router is `Router<()>`, ready for `axum::serve`.
pub fn router() -> Router {
    let state = AppState::default();

    Router::new()
        .route("/health", get(health::health))
        .route("/ws/stream", get(crate::relay::ws::ws_stream))
        .route(
            "/v1/sessions",
            post(sessions::create_session).get(sessions::list_sessions),
        )
        .route(
            "/v1/sessions/:id",
            get(sessions::get_session).delete(sessions::delete_session),
        )
        .route(
            "/v1/chaos",
            get(chaos::get_chaos).patch(chaos::update_chaos),
        )
        .route("/v1/chaos/barge-in", post(chaos::trigger_barge_in))
        .with_state(state)
}

/// Maps a chaos validation failure onto the documented `400` payload.
pub(crate) fn chaos_config_error_response(error: ChaosConfigError) -> Response {
    let field = match error {
        ChaosConfigError::PacketLossOutOfRange { .. } => "packet_loss_pct",
        ChaosConfigError::JitterOutOfRange { .. } => "jitter_ms",
    };
    (
        StatusCode::BAD_REQUEST,
        Json(json!({ "error": error.to_string(), "field": field })),
    )
        .into_response()
}

#[cfg(test)]
mod tests {
    use bytes::Bytes;
    use tokio::sync::mpsc;

    use super::*;
    use crate::audio::{AudioFrame, BYTES_PER_FRAME};

    #[test]
    fn app_state_starts_clean_and_default_chaos() {
        let state = AppState::default();
        assert!(
            state
                .sessions
                .try_lock()
                .expect("registry starts unlocked")
                .is_empty(),
            "a fresh relay has no sessions"
        );
        assert_eq!(
            state
                .chaos
                .try_lock()
                .expect("injector starts unlocked")
                .config(),
            &ChaosConfig::default()
        );
    }

    #[tokio::test]
    async fn app_state_voice_sink_round_trips_a_frame() {
        let (tx, mut rx) = mpsc::unbounded_channel();
        let state = AppState::with_voice_sink(Arc::new(OfflineEcho::new(tx)));

        state
            .voice_sink
            .send(AudioFrame::new(
                3,
                Bytes::from(vec![0u8; BYTES_PER_FRAME]),
                42,
            ))
            .await
            .expect("sink loopback");

        let frame = rx.recv().await.expect("looped back frame");
        assert_eq!(frame.sequence, 3);
        assert_eq!(frame.payload.len(), BYTES_PER_FRAME);
    }
}
