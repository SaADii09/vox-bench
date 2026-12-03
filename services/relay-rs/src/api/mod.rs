//! HTTP + WebSocket router for the relay.

use std::sync::{Arc, Mutex};

use axum::response::Response;
use axum::routing::{delete, get, post};
use axum::Router;

use crate::chaos::{ChaosConfig, ChaosInjector};
use crate::relay::Session;

pub mod chaos;
pub mod health;
pub mod sessions;

/// Shared router state: session registry + live chaos injector.
#[derive(Debug, Clone)]
pub struct AppState {
    /// Open relay sessions.
    pub sessions: Arc<Mutex<Vec<Session>>>,
    /// Live deterministic chaos injector.
    pub chaos: Arc<Mutex<ChaosInjector>>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            sessions: Arc::new(Mutex::new(Vec::new())),
            chaos: Arc::new(Mutex::new(ChaosInjector::new(ChaosConfig::default()))),
        }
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
        .route("/ws/stream", get(ws_stream))
        .route(
            "/v1/sessions",
            post(sessions::create_session).get(sessions::list_sessions),
        )
        .route("/v1/sessions/{id}", delete(sessions::delete_session))
        .route(
            "/v1/chaos",
            get(chaos::get_chaos).patch(chaos::update_chaos),
        )
        .with_state(state)
}

/// `/ws/stream` placeholder — the WebSocket upgrade lands in Step 3.
async fn ws_stream() -> Response {
    todo!()
}
