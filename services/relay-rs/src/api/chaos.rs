//! `/v1/chaos` route handlers.

use axum::extract::{Json, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::Deserialize;

use super::{chaos_config_error_response, AppState};
use crate::chaos::ChaosConfig;

/// Body of `POST /v1/chaos/barge-in`.
#[derive(Debug, Deserialize)]
pub struct BargeInRequest {
    /// Session whose turn should be interrupted.
    pub session_id: String,
}

/// `GET /v1/chaos` — current global chaos configuration.
pub async fn get_chaos(State(state): State<AppState>) -> Response {
    let config = state.chaos.lock().await.config().clone();
    Json(config).into_response()
}

/// `PATCH /v1/chaos` — replaces the global chaos configuration.
///
/// The body is validated first: an out-of-range value answers `400` with
/// `{error, field}` and leaves the live configuration untouched. A valid
/// update is applied to the global injector and to every open session, so
/// the web panel's sliders reach streams that are already running.
pub async fn update_chaos(
    State(state): State<AppState>,
    Json(config): Json<ChaosConfig>,
) -> Response {
    if let Err(error) = config.validate() {
        return chaos_config_error_response(error);
    }

    // Global injector first, then every live session, so the two gates are
    // never held at the same time (registry -> session ordering only).
    {
        let mut global = state.chaos.lock().await;
        global.set_config(config.clone());
    }
    let sessions = state.sessions.lock().await;
    for session in sessions.values() {
        session.chaos.lock().await.set_config(config.clone());
    }

    Json(config).into_response()
}

/// `POST /v1/chaos/barge-in` — triggers a session's barge-in latch.
///
/// `204` when the latch was armed, `404` when the session is unknown. The
/// relay consumes the latch on the next frame it processes and then closes
/// the stream with the `barge_in_stop_ns` metadata frame.
pub async fn trigger_barge_in(
    State(state): State<AppState>,
    Json(body): Json<BargeInRequest>,
) -> Response {
    let Some(session) = state.sessions.lock().await.get(&body.session_id).cloned() else {
        return StatusCode::NOT_FOUND.into_response();
    };

    session.trigger_barge_in().await;
    StatusCode::NO_CONTENT.into_response()
}
