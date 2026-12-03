//! Step 3 integration suite: 10 hermetic tests over the real relay router.
//!
//! HTTP is driven with `tower::ServiceExt::oneshot` on [`relay_rs::api::router`];
//! WebSocket tests bind `TcpListener::bind("127.0.0.1:0")`, serve the same
//! router with `axum::serve`, and speak the protocol with the
//! `tokio-tungstenite` dev-client. Nothing touches the outside network, so
//! the suite runs identically offline and in CI.
//!
//! The first nine tests are the ones the Step 3 plan mandates; the tenth
//! guards the pre-upgrade `404` contract of `/ws/stream`.

use std::net::SocketAddr;
use std::time::Duration;

use axum::body::Body;
use axum::http::{Request, StatusCode};
use axum::response::Response;
use futures_util::{SinkExt, StreamExt};
use relay_rs::api::router;
use relay_rs::audio::{BYTES_PER_FRAME, METADATA_INTERVAL};
use relay_rs::chaos::{ChaosConfig, DEFAULT_CHAOS_SEED};
use relay_rs::timestamp::HopTimestamps;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::time::timeout;
use tokio_tungstenite::tungstenite::Message as ClientMessage;
use tower::ServiceExt;

/// How long a single relay reaction may take (echo, close, barge-in).
const STEP: Duration = Duration::from_millis(500);

/// Longest a whole test may take.
const TEST_TIMEOUT: Duration = Duration::from_secs(10);

/// The relay's WebSocket client stream over a plain loopback TCP socket.
type ClientSocket = tokio_tungstenite::WebSocketStream<TcpStream>;

/// One relay instance: a served router plus the same app served over HTTP.
struct Harness {
    app: axum::Router,
    addr: SocketAddr,
    server: tokio::task::JoinHandle<()>,
}

impl Harness {
    /// Serves the real router on an ephemeral loopback port.
    async fn spawn() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind 127.0.0.1:0");
        let addr = listener.local_addr().expect("local addr");

        let app = router();
        let served = app.clone();
        let server = tokio::spawn(async move {
            axum::serve(listener, served)
                .await
                .expect("serve the relay");
        });

        Self { app, addr, server }
    }

    /// Drives one request through the router without a socket.
    async fn call(&self, request: Request<Body>) -> Response {
        timeout(TEST_TIMEOUT, self.app.clone().oneshot(request))
            .await
            .expect("router answers within the test timeout")
            .expect("router serves the request")
    }

    /// `POST /v1/sessions`, optionally with a chaos body; returns the id.
    async fn create_session(&self, chaos: Option<ChaosConfig>) -> String {
        let request = match chaos {
            Some(config) => Request::builder()
                .method("POST")
                .uri("/v1/sessions")
                .header("content-type", "application/json")
                .body(Body::from(
                    serde_json::to_vec(&config).expect("serialize chaos config"),
                ))
                .expect("build create request"),
            None => Request::builder()
                .method("POST")
                .uri("/v1/sessions")
                .body(Body::empty())
                .expect("build create request"),
        };

        let response = self.call(request).await;
        assert_eq!(response.status(), StatusCode::CREATED);
        let body = json_body(response).await;
        body["id"].as_str().expect("session id string").to_string()
    }

    /// `PATCH /v1/chaos` with `config`.
    async fn patch_chaos(&self, config: &ChaosConfig) -> Response {
        self.call(
            Request::builder()
                .method("PATCH")
                .uri("/v1/chaos")
                .header("content-type", "application/json")
                .body(Body::from(
                    serde_json::to_vec(config).expect("serialize chaos config"),
                ))
                .expect("build patch request"),
        )
        .await
    }

    /// `GET /v1/chaos` as a JSON value.
    async fn global_chaos(&self) -> serde_json::Value {
        let response = self
            .call(
                Request::builder()
                    .method("GET")
                    .uri("/v1/chaos")
                    .body(Body::empty())
                    .expect("build chaos request"),
            )
            .await;
        assert_eq!(response.status(), StatusCode::OK);
        json_body(response).await
    }

    /// Opens a WebSocket to a live session.
    async fn connect(&self, session_id: &str) -> ClientSocket {
        let stream = TcpStream::connect(self.addr)
            .await
            .expect("connect to the relay");
        let url = format!("ws://{}/ws/stream?session={session_id}", self.addr);
        tokio_tungstenite::client_async(url, stream)
            .await
            .expect("WebSocket handshake")
            .0
    }

    /// Sends one 960-byte binary PCM frame tagged by `marker`.
    async fn send_pcm(ws: &mut ClientSocket, marker: u8) {
        ws.send(ClientMessage::Binary(vec![marker; BYTES_PER_FRAME]))
            .await
            .expect("send PCM frame");
    }

    /// Reads the next client message, failing the test if it never arrives.
    async fn next_message(ws: &mut ClientSocket) -> ClientMessage {
        let message = timeout(STEP, ws.next())
            .await
            .expect("relay responds within one step")
            .expect("client stream is live")
            .expect("client frame decodes");
        message
    }

    /// Reads messages until the socket closes, returning every frame seen.
    async fn drain(ws: &mut ClientSocket) -> Vec<ClientMessage> {
        let mut seen = Vec::new();
        while let Ok(Some(message)) = timeout(STEP, ws.next()).await {
            let message = message.expect("client frame decodes");
            let closed = matches!(message, ClientMessage::Close(_));
            seen.push(message);
            if closed {
                break;
            }
        }
        seen
    }
}

impl Drop for Harness {
    fn drop(&mut self) {
        self.server.abort();
    }
}

/// Reads a response body as JSON.
async fn json_body(response: Response) -> serde_json::Value {
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .expect("response body");
    serde_json::from_slice(&bytes).expect("JSON body")
}

/// Builds a JSON request with no body.
fn request(method: &str, uri: &str) -> Request<Body> {
    Request::builder()
        .method(method)
        .uri(uri)
        .body(Body::empty())
        .expect("build request")
}

/// Builds a JSON request carrying `body`.
fn json_request(method: &str, uri: &str, body: serde_json::Value) -> Request<Body> {
    Request::builder()
        .method(method)
        .uri(uri)
        .header("content-type", "application/json")
        .body(Body::from(
            serde_json::to_vec(&body).expect("serialize json"),
        ))
        .expect("build json request")
}

/// The chaos config the chaos tests use.
fn chaos(jitter_ms: u32, packet_loss_pct: u8) -> ChaosConfig {
    ChaosConfig {
        jitter_ms,
        packet_loss_pct,
        barge_in_enabled: false,
        seed: DEFAULT_CHAOS_SEED,
    }
}

/// Test 1 — `GET /health` answers `200 {"status":"ok"}`.
#[tokio::test]
async fn health_returns_ok() {
    let harness = Harness::spawn().await;

    let response = harness.call(request("GET", "/health")).await;

    assert_eq!(response.status(), StatusCode::OK);
    let body = json_body(response).await;
    assert_eq!(body["status"], "ok");
}

/// Test 2 — `POST /v1/sessions` answers `201` with a uuid v4 id and the chaos
/// config the session was opened with.
#[tokio::test]
async fn create_session_returns_id() {
    let harness = Harness::spawn().await;

    let response = harness.call(request("POST", "/v1/sessions")).await;

    assert_eq!(response.status(), StatusCode::CREATED);
    let body = json_body(response).await;
    let id = body["id"].as_str().expect("id string");
    let parsed = uuid::Uuid::parse_str(id).expect("id is a uuid");
    assert_eq!(parsed.get_version_num(), 4, "session ids are uuid v4");

    // No body: the session inherits the default global chaos config.
    assert_eq!(body["chaos"]["jitter_ms"], 0);
    assert_eq!(body["chaos"]["packet_loss_pct"], 0);
    assert_eq!(body["chaos"]["seed"], DEFAULT_CHAOS_SEED);
}

/// Test 3 — the created session shows up in `GET /v1/sessions`.
#[tokio::test]
async fn list_sessions_includes_created() {
    let harness = Harness::spawn().await;

    // A supplied body overrides the global config.
    let id = harness.create_session(Some(chaos(5, 25))).await;

    let response = harness.call(request("GET", "/v1/sessions")).await;
    assert_eq!(response.status(), StatusCode::OK);
    let list = json_body(response).await;
    let sessions = list.as_array().expect("sessions array");
    assert_eq!(sessions.len(), 1, "exactly one session is open");

    let summary = &sessions[0];
    assert_eq!(summary["id"], id.as_str());
    assert_eq!(summary["chaos"]["packet_loss_pct"], 25);
    assert_eq!(summary["chaos"]["jitter_ms"], 5);
    assert_eq!(summary["hops"], 0);
}

/// Test 4 — `GET /v1/sessions/{id}` returns the recent hop timestamps that the
/// relay logged while streaming.
#[tokio::test]
async fn get_session_detail_returns_hops() {
    let harness = Harness::spawn().await;
    let id = harness.create_session(None).await;

    // Ingest three frames so the hop log has entries.
    let mut ws = harness.connect(&id).await;
    for marker in 0..3u8 {
        Harness::send_pcm(&mut ws, marker).await;
    }
    for _ in 0..(3 * (1 + METADATA_INTERVAL)) {
        Harness::next_message(&mut ws).await;
    }

    // Queried while the stream is still open.
    let response = harness
        .call(request("GET", &format!("/v1/sessions/{id}")))
        .await;
    assert_eq!(response.status(), StatusCode::OK);

    let detail = json_body(response).await;
    assert_eq!(detail["id"], id.as_str());
    let hops = detail["hop_timestamps"]
        .as_array()
        .expect("hop_timestamps array");
    assert_eq!(hops.len(), 3, "one hop per ingested frame");
    for hop in hops {
        assert!(
            hop["ingest_ns"].as_u64().is_some_and(|ns| ns > 0),
            "ingest_ns must be stamped"
        );
    }
}

/// Test 5 — with zero loss, ten binary frames come back as ten binary frames
/// plus ten JSON metadata frames, in order.
#[tokio::test]
async fn ws_echo_roundtrip_zero_loss() {
    let harness = Harness::spawn().await;
    let id = harness.create_session(None).await;

    let mut ws = harness.connect(&id).await;
    for marker in 0..10u8 {
        Harness::send_pcm(&mut ws, marker).await;
    }

    let mut payloads = Vec::new();
    let mut metadata = Vec::new();
    for _ in 0..(10 * (1 + METADATA_INTERVAL)) {
        match Harness::next_message(&mut ws).await {
            ClientMessage::Binary(payload) => {
                assert_eq!(payload.len(), BYTES_PER_FRAME, "one 20ms frame");
                payloads.push(payload);
            }
            ClientMessage::Text(text) => {
                let hops: HopTimestamps =
                    serde_json::from_str(&text).expect("metadata frame is HopTimestamps");
                metadata.push(hops);
            }
            other => panic!("expected PCM or metadata, got {other:?}"),
        }
    }

    assert_eq!(payloads.len(), 10, "zero loss echoes every frame");
    assert_eq!(metadata.len(), 10, "metadata follows every PCM frame");
    for (index, payload) in payloads.iter().enumerate() {
        assert_eq!(
            payload[0], index as u8,
            "frame order must survive the relay"
        );
    }
    assert!(
        metadata.iter().all(|hop| hop.ingest_ns > 0),
        "every metadata frame carries an ingest stamp"
    );
}

/// Test 6 — at 100% packet loss nothing is echoed back.
#[tokio::test]
async fn ws_100_percent_loss_drops_all() {
    let harness = Harness::spawn().await;
    let id = harness.create_session(None).await;

    // The live config reaches a running session too.
    let patch = harness.patch_chaos(&chaos(0, 100)).await;
    assert_eq!(patch.status(), StatusCode::OK);

    let mut ws = harness.connect(&id).await;
    for marker in 0..10u8 {
        Harness::send_pcm(&mut ws, marker).await;
    }

    for _ in 0..10 {
        assert!(
            timeout(STEP, ws.next()).await.is_err(),
            "no frame may reach the client at 100% loss"
        );
    }

    ws.close(None).await.expect("client closes cleanly");
}

/// Test 7 — an out-of-range chaos update is rejected with `400` and leaves
/// the live configuration untouched.
#[tokio::test]
async fn chaos_update_validation_400() {
    let harness = Harness::spawn().await;

    let before = harness.global_chaos().await;

    let rejected = harness.patch_chaos(&chaos(MAX_JITTER_MS + 1_000, 0)).await;
    assert_eq!(rejected.status(), StatusCode::BAD_REQUEST);
    let error = json_body(rejected).await;
    assert!(
        error["error"]
            .as_str()
            .is_some_and(|message| !message.is_empty()),
        "the 400 body explains the rejection: {error}"
    );
    assert_eq!(error["field"], "jitter_ms");

    assert_eq!(
        harness.global_chaos().await,
        before,
        "a rejected patch must not change the live config"
    );

    // A valid patch does replace it.
    let accepted = harness.patch_chaos(&chaos(100, 10)).await;
    assert_eq!(accepted.status(), StatusCode::OK);
    let updated = json_body(accepted).await;
    assert_eq!(updated["jitter_ms"], 100);
    assert_eq!(updated["packet_loss_pct"], 10);
}

/// Test 8 — a barge-in trigger stops the stream and the final metadata frame
/// carries `barge_in_stop_ns > 0`.
#[tokio::test]
async fn barge_in_stops_stream() {
    let harness = Harness::spawn().await;
    let id = harness.create_session(None).await;

    let mut ws = harness.connect(&id).await;

    // Two clean round trips prove the stream is alive.
    for marker in 0..2u8 {
        Harness::send_pcm(&mut ws, marker).await;
    }
    for _ in 0..(2 * (1 + METADATA_INTERVAL)) {
        Harness::next_message(&mut ws).await;
    }

    let trigger = harness
        .call(json_request(
            "POST",
            "/v1/chaos/barge-in",
            serde_json::json!({ "session_id": id }),
        ))
        .await;
    assert_eq!(trigger.status(), StatusCode::NO_CONTENT);

    // Keep streaming: the relay consumes the latch on the next frame.
    for marker in 10..15u8 {
        Harness::send_pcm(&mut ws, marker).await;
    }

    let mut metadata = Vec::new();
    let mut closed = false;
    for message in Harness::drain(&mut ws).await {
        match message {
            ClientMessage::Text(text) => {
                let hops: HopTimestamps =
                    serde_json::from_str(&text).expect("metadata frame is HopTimestamps");
                metadata.push(hops);
            }
            ClientMessage::Close(_) => {
                closed = true;
                break;
            }
            ClientMessage::Binary(_) => panic!("no PCM may follow a barge-in"),
            other => panic!("unexpected frame {other:?}"),
        }
    }

    assert!(closed, "the stream must close after a barge-in");
    let last = metadata.last().expect("final metadata frame");
    assert!(
        last.barge_in_stop_ns > 0,
        "the final metadata frame stamps barge_in_stop_ns: {last:?}"
    );
}

/// Test 9 — deleting a session closes its WebSocket with code 1000.
#[tokio::test]
async fn delete_session_closes_ws() {
    let harness = Harness::spawn().await;
    let id = harness.create_session(None).await;

    let mut ws = harness.connect(&id).await;
    Harness::send_pcm(&mut ws, 0).await;
    for _ in 0..(1 + METADATA_INTERVAL) {
        Harness::next_message(&mut ws).await;
    }

    let response = harness
        .call(request("DELETE", &format!("/v1/sessions/{id}")))
        .await;
    assert_eq!(response.status(), StatusCode::NO_CONTENT);

    let closing = timeout(TEST_TIMEOUT, ws.next())
        .await
        .expect("server closes the socket after DELETE")
        .expect("client stream is live")
        .expect("client frame decodes");
    match closing {
        ClientMessage::Close(Some(frame)) => assert_eq!(
            u16::from(frame.code),
            1000,
            "server-initiated teardown is a normal close"
        ),
        other => panic!("expected a close frame, got {other:?}"),
    }
}

/// Test 10 — `/ws/stream` without a `session` parameter refuses the upgrade
/// with a plain `404` (checked over a raw socket, no client library).
#[tokio::test]
async fn ws_missing_session_is_404() {
    let harness = Harness::spawn().await;

    let mut stream = TcpStream::connect(harness.addr)
        .await
        .expect("connect to the relay");
    stream
        .write_all(
            b"GET /ws/stream HTTP/1.1\r\n\
              Host: 127.0.0.1\r\n\
              Upgrade: websocket\r\n\
              Connection: upgrade\r\n\
              Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\
              Sec-WebSocket-Version: 13\r\n\r\n",
        )
        .await
        .expect("send upgrade request");

    let mut buffer = [0u8; 512];
    let mut status_line = String::new();
    while !status_line.contains("\r\n") {
        let read = timeout(STEP, stream.read(&mut buffer))
            .await
            .expect("relay answers the handshake")
            .expect("read the status line");
        if read == 0 {
            break;
        }
        status_line.push_str(&String::from_utf8_lossy(&buffer[..read]));
    }

    assert!(
        status_line.starts_with("HTTP/1.1 404"),
        "an upgrade without a session must be refused, got: {status_line:?}"
    );
}

/// One second past the documented jitter ceiling: always out of range.
const MAX_JITTER_MS: u32 = relay_rs::chaos::config::MAX_JITTER_MS;
