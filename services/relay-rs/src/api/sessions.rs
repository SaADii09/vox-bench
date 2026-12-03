//! `/v1/sessions` route handlers.

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::Serialize;
use uuid::Uuid;

use super::{chaos_config_error_response, AppState};
use crate::chaos::{ChaosConfig, ChaosInjector};
use crate::relay::Session;
use crate::timestamp::HopTimestamps;

/// Hop records returned by `GET /v1/sessions/{id}`.
///
/// The per-session log holds `MAX_HOP_HISTORY` entries; the API surfaces the
/// most recent window so the web UI's waterfall stays cheap to poll.
pub const RECENT_HOPS_IN_DETAIL: usize = 64;

/// Body of `POST /v1/sessions`.
#[derive(Debug, Serialize)]
pub struct SessionCreated {
    /// Session id to carry in `/ws/stream?session=<id>`.
    pub id: String,
    /// Chaos configuration the session was opened with.
    pub chaos: ChaosConfig,
}

/// One entry of `GET /v1/sessions`.
#[derive(Debug, Serialize)]
pub struct SessionSummary {
    /// Session id.
    pub id: String,
    /// Creation time in nanoseconds since process start.
    pub created_at: u64,
    /// Active chaos configuration.
    pub chaos: ChaosConfig,
    /// Ingested frames recorded so far.
    pub hops: usize,
}

/// Body of `GET /v1/sessions/{id}`.
#[derive(Debug, Serialize)]
pub struct SessionDetail {
    /// Session id.
    pub id: String,
    /// Creation time in nanoseconds since process start.
    pub created_at: u64,
    /// Active chaos configuration.
    pub chaos: ChaosConfig,
    /// Recent hop timestamps, oldest first.
    pub hop_timestamps: Vec<HopTimestamps>,
}

/// `POST /v1/sessions` — opens a relay session.
///
/// The body is optional: supplied chaos is validated first (`400` on an
/// out-of-range value), an omitted body inherits the global chaos config.
/// The response is `201` with the session id and the effective config.
pub async fn create_session(
    State(state): State<AppState>,
    body: Option<Json<ChaosConfig>>,
) -> Response {
    let chaos_config = match body {
        Some(Json(config)) => {
            if let Err(error) = config.validate() {
                return chaos_config_error_response(error);
            }
            config
        }
        // No (or unparsable) body: fall back to the live global config.
        None => state.chaos.lock().await.config().clone(),
    };

    let id = Uuid::new_v4().to_string();
    // The receiver half is dropped here: only a live WebSocket connection
    // binds an outbound channel (see `relay::ws::run_connection`).
    let (session, _rx) = Session::spawn(id.clone(), ChaosInjector::new(chaos_config.clone()));
    state.sessions.lock().await.insert(id.clone(), session);

    (
        StatusCode::CREATED,
        Json(SessionCreated {
            id,
            chaos: chaos_config,
        }),
    )
        .into_response()
}

/// `GET /v1/sessions` — summarizes every open relay session.
pub async fn list_sessions(State(state): State<AppState>) -> Response {
    let mut summaries = Vec::new();
    for session in state.sessions.lock().await.values() {
        summaries.push(SessionSummary {
            id: session.id.clone(),
            created_at: session.created_at,
            chaos: session.chaos_config().await,
            hops: session.hop_count().await,
        });
    }

    Json(summaries).into_response()
}

/// `GET /v1/sessions/{id}` — session detail with recent hop timestamps.
pub async fn get_session(State(state): State<AppState>, Path(id): Path<String>) -> Response {
    let Some(session) = state.sessions.lock().await.get(&id).cloned() else {
        return StatusCode::NOT_FOUND.into_response();
    };

    let detail = SessionDetail {
        id: session.id.clone(),
        created_at: session.created_at,
        chaos: session.chaos_config().await,
        hop_timestamps: session.recent_hops(RECENT_HOPS_IN_DETAIL).await,
    };

    Json(detail).into_response()
}

/// `DELETE /v1/sessions/{id}` — closes a relay session.
///
/// `204` when the session existed, `404` otherwise. Any live WebSocket
/// notices the removal within one teardown poll and closes with code 1000.
pub async fn delete_session(State(state): State<AppState>, Path(id): Path<String>) -> Response {
    let removed = state.sessions.lock().await.remove(&id).is_some();
    if removed {
        StatusCode::NO_CONTENT.into_response()
    } else {
        StatusCode::NOT_FOUND.into_response()
    }
}
