# Step 3 Implementation Plan — Tokio WebSocket Relay & Axum API (VoxBench)

> Plan by `planner` (nvidia/ultra-256k) · 2026-12-04 · Single-folder-first (AGENTS.md).
> Scope: `services/relay-rs/**` ONLY. Exposes `/health`, `/ws/stream`, `/v1/sessions`, `/v1/chaos` + 9 integration tests.
> Executed as ONE coder dispatch (single interdependent compile unit) — orchestrator re-verifies.

## 1. Components

- `AppState`: `sessions: Arc<tokio::sync::Mutex<HashMap<String, Session>>>`, global `ChaosConfig`/injector, `voice_sink: Arc<dyn VoiceSink>`.
- `Session`: per-session `Arc<tokio::sync::Mutex<ChaosInjector>>`, barge-in token, outbound `mpsc::UnboundedSender<AudioFrame>`, `hop_timestamps: Arc<tokio::sync::Mutex<VecDeque<HopTimestamps>>>`, created_at.
- `/ws/stream?session=<id>`: upgrade → split → recv loop (validate 960-byte binary frames, stamp `ingest_ns` via `timestamp_ns()`, should_drop → skip, jitter sleep → forward to `VoiceSink`, pre+post-sleep barge-in check → emit `barge_in_stop_ns` metadata + close) → send loop (binary PCM + alternating JSON `HopTimestamps` text frames, METADATA_INTERVAL=1).
- `/v1/sessions`: POST create (optional ChaosConfig body, validate → 400), GET list, GET /{id} detail + recent hops, DELETE close (204, 404 if missing).
- `/v1/chaos`: GET global config, PATCH replace (validate → 400 `{error, ...}`), POST `/v1/chaos/barge-in` {session_id} → trigger token (204 / 404).
- `VoiceSink` trait (`async-trait` for dyn compat): `async fn send(&self, frame: AudioFrame) -> anyhow::Result<()>`; `OfflineEcho` loops frames back in-process (hermetic); `LiveVoiceSink` = Step 5 TODO (tokio-tungstenite to voice-py).

## 2. Files (all inside services/relay-rs/**)

- `Cargo.toml`: + `uuid = { version = "1", features = ["v4", "serde"] }` (prod); dev: `tower = { version = "0.5", features = ["util"] }`, `tokio-tungstenite = { version = "0.21", features = ["native-tls"] }`, `async-trait = "0.1"`.
- `src/api/mod.rs`: AppState restructure (registry HashMap + voice_sink), route `/ws/stream` → real handler.
- `src/api/sessions.rs`: implement create/list/get/delete + request/response types.
- `src/api/chaos.rs`: get/patch global chaos + barge-in trigger handler.
- `src/relay/session.rs`: new Session struct + spawn helper.
- `src/relay/voice_sink.rs` (NEW): trait + OfflineEcho.
- `src/relay/ws.rs`: full recv/send loops + upgrade handler.
- `src/relay/mod.rs`: exports.
- `src/timestamp/hop.rs` + `mod.rs`: `timestamp_ns()` via crate-level `OnceLock<Instant>` (monotonic).
- `src/audio/frame.rs`: `pub const METADATA_INTERVAL: usize = 1;`.
- `src/main.rs`: START_INSTANT OnceLock, pass through router.
- `tests/integration.rs` (REPLACES integration_stub.rs): 9 tests.

## 3. Integration tests (all must pass)

1. `health_returns_ok` — GET /health 200 status ok (tower oneshot).
2. `create_session_returns_id` — POST /v1/sessions 201 {id, chaos}.
3. `list_sessions_includes_created`.
4. `get_session_detail_returns_hops` — 200, hop_timestamps present.
5. `ws_echo_roundtrip_zero_loss` — 10 binary frames in → 10 binary + 10 JSON metadata out, sequence intact.
6. `ws_100_percent_loss_drops_all` — PATCH loss=100 → 0 binary frames out.
7. `chaos_update_validation_400` — PATCH jitter 6000 → 400.
8. `barge_in_stops_stream` — POST /v1/chaos/barge-in → stream stops, final metadata `barge_in_stop_ns > 0`.
9. `delete_session_closes_ws` — DELETE → ws closes (1000).

HTTP tests: `tower::ServiceExt::oneshot` on the `Router`. WS tests: spawn router on `TcpListener::bind("127.0.0.1:0")` + `tokio-tungstenite` client (dev-dep). All hermetic, no external network.

## 4. Hard constraints

- `tokio::sync::Mutex` whenever a lock is held across `.await` (registry, per-session chaos, hop timestamps); `std::sync::Mutex` only for sync guards.
- `axum::serve(listener, Router<()>)` must still compile (state applied via `.with_state(AppState)`).
- Every ws recv iteration: barge-in check BEFORE and AFTER jitter sleep.
- No `#[allow(...)]` without a comment; no `todo!()`/`unimplemented!()` in Step 3 code paths.
- Deterministic seeded chaos preserved (Step 2 guarantees).

## 5. Acceptance gates (from services/relay-rs)

```bash
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test          # expect >= 28 passed: 19 unit + 9 integration
```

## 6. Orchestrator post-steps

Re-run gates, commit, update PROGRESS (Step 3 done), post board update with `--label state=in-progress` (**`state=ready-to-post` stays RESERVED for final Go-Live** per directive), then proceed to Step 4.

## 7. Risks

- axum 0.7.9 ws API (`on_upgrade`, `ws.split()`, `Message::Binary/Text`) — verify against cargo-cached axum source.
- uuid v4 session ids (no ordering needed).
- WS frame size limits fine (960B + ~200B JSON).
- Jitter sleep bounds determinism (sleep occurs AFTER drop decision; loss tests use jitter 0).
- Mutex-across-await → deadlock risk → tokio::sync::Mutex mandate.