//! `/v1/chaos` route handlers (Step 2 wires the live injector).

use axum::extract::Json;
use axum::response::Response;

use crate::chaos::ChaosConfig;

/// `GET /v1/chaos` — current chaos configuration.
pub async fn get_chaos() -> Response {
    todo!()
}

/// `PATCH /v1/chaos` — updates the chaos configuration.
pub async fn update_chaos(Json(_config): Json<ChaosConfig>) -> Response {
    todo!()
}
