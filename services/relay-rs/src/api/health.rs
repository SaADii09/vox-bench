//! Liveness / readiness probe.

use axum::Json;
use serde_json::{json, Value};

/// `GET /health` — always-available liveness payload.
pub async fn health() -> Json<Value> {
    Json(json!({ "status": "ok" }))
}
