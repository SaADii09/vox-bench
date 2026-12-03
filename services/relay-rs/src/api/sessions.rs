//! `/v1/sessions` route handlers (Step 3 wires the live session registry).

use axum::extract::Path;
use axum::response::Response;

/// `POST /v1/sessions` — opens a relay session.
pub async fn create_session() -> Response {
    todo!()
}

/// `GET /v1/sessions` — lists open relay sessions.
pub async fn list_sessions() -> Response {
    todo!()
}

/// `DELETE /v1/sessions/:id` — closes a relay session.
pub async fn delete_session(Path(_id): Path<String>) -> Response {
    todo!()
}
