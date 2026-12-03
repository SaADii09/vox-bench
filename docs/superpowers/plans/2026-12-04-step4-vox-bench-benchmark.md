# Step 4 Implementation Plan — Per-Hop TTFA & Barge-In Chaos Benchmark (VoxBench)

> Plan by `planner` (nvidia/ultra-256k) · 2026-12-04 · Single-folder-first. Serial dispatch.
> Target: `benchmarks/results.json` + `benchmarks/REPORT.md`, 200+ turns × 3 scenarios (0/5/15% loss),
> real measured numbers only, explicitly labeled offline-deterministic-mock (NOT live API).

## 0. Orchestrator adjustments to the planner draft (verified against current code)

- Live `/ws/stream` binds a **per-connection sink** in `ws.rs` (hardcoded `OfflineEcho::new(outbound_tx)`); `AppState.voice_sink` is only the Step 5 hook → the bench needs a **sink profile** on `AppState`, not just a swap.
- Sessions are **removed from the registry when the connection ends** (`ws.rs` teardown) → the benchmark must **create a fresh session per turn** (`POST /v1/sessions` with `{chaos: {...seed: scenario_seed + run_index}}`) → 200 independent deterministic samples per scenario.
- Relay `timestamp_ns()` is relay-monotonic (epoch = process start); Python wall/monotonic clocks are a **different domain** → barge-in stop latency is measured **client-side** (POST sent → barge-in metadata frame received over WS); the relay's `barge_in_stop_ns` is recorded as raw evidence per run.

## 1. Architecture: VirtualVoiceSink + bench binary (relay-rs)

New `src/relay/virtual_sink.rs`: `VirtualLatencies { vad_ms, stt_ms, llm_ms, tts_ms }` (defaults 50/100/200/150 mirroring `voice_py.config` MOCK_*), `VirtualVoiceSink` implements `VoiceSink`; `send(frame)` sleeps the stages (`tokio::time::sleep`), stamps `vad_end_ns = ingest_ns + vad_ms*1e6`, `first_token_ns = vad_end_ns + (stt_ms+llm_ms)*1e6` (mock pipeline has no separate LLM stage), `first_audio_ns = first_token_ns + tts_ms*1e6`, forwards the frame with metadata to the session's outbound tx. Unit tests: deterministic hop values, sums, zero-latency case, trait-object compat.

`AppState` gains `virtual_latencies: Option<VirtualLatencies>` + `with_virtual_latencies()` (default `None`). `ws.rs` binds `VirtualVoiceSink::new(outbound_tx, latencies)` when `Some`, else the existing `OfflineEcho` — all 43 existing tests keep the default path.

New `src/bin/bench.rs` + `[[bin]] name = "bench"`: builds `AppState::with_virtual_latencies(Some(...))` (defaults or CLI env `BENCH_VAD_MS` etc.), standard router (`/health`, `/ws/stream`, `/v1/sessions*`, `/v1/chaos*`, `POST /v1/chaos/barge-in`) + `POST /bench/shutdown`; binds `127.0.0.1:0`; prints `BENCH_PORT=<port>` after bind; graceful shutdown on `/bench/shutdown` or SIGINT.

## 2. Driver: Python `benchmarks/harness/runner.py` (rewrite of placeholder)

- New `benchmarks/requirements.txt`: `websockets>=12.0,<13.0` (pip-install before running).
- `run_turn(bench_endpoint, scenario, run_index)`:
  1. `POST /v1/sessions` with `{"chaos": {jitter_ms, packet_loss_pct, barge_in_enabled: true, seed: scenario.seed + run_index}}` → `session_id`.
  2. `websockets.connect(ws://127.0.0.1:{port}/ws/stream?session={session_id})`.
  3. Normal turn: send 10 binary PCM frames (960 B each), receive until 10th echoed frame + its JSON metadata; parse `HopTimestamps`; `ttfa_ms = (first_audio_ns - ingest_ns)/1e6` from frame 1's metadata; hops from frame 1 (`vad_ms`, `stt_ms`, `tts_ms`, sums).
  4. Barge-in turn (every 10th turn, 20 per scenario): stream 5 frames, record `trigger_perf_ns = time.perf_counter_ns()` immediately before `POST /v1/chaos/barge-in {session_id}`, continue reading until the barge-in metadata frame (`barge_in_stop_ns` present) or WS close; `barge_in_stop_ms = (perf_counter_ns() - trigger_perf_ns)/1e6` client-side; record relay `barge_in_stop_ns` raw.
  5. Close WS; return `RunResult` with real measurements (drop frames also counted client-side: echoed frame count < sent count).
- `run_scenario`: one bench server per scenario (spawn once), `asyncio.Semaphore(4)` concurrency, 200 turns (180 normal + 20 barge-in), fresh session per turn; kill bench server after the scenario.
- CLI unchanged: `--scenarios/--runs/--output`; environment block probes os/cpu/rustc/cargo/python/node/npm at runtime (`cpu` = `platform.processor()` or explicit field, never invented); every run tagged `mode: offline-deterministic-mock`.

## 3. Deterministic vs measured fields (documented in REPORT.md)

Deterministic (same seed): drop pattern, jitter sequence, hop offset sums (500 ms base: 50+100+200+150). Wall-clock dependent (small slack): absolute ns stamps, TTFA diff (< a few ms), client-side barge-in latency (HTTP+WS overhead ~1 ms).

## 4. Files

`services/relay-rs/**`: NEW `src/relay/virtual_sink.rs`, NEW `src/bin/bench.rs`; MODIFY `src/relay/mod.rs`, `src/lib.rs`, `src/api/mod.rs`, `src/relay/ws.rs`, `Cargo.toml`. `benchmarks/**`: MODIFY `harness/runner.py`; NEW `requirements.txt`; OUTPUT `results.json`, `REPORT.md`. Nothing else.

## 5. Dispatches (serial)

1. **coder** — relay-rs VirtualVoiceSink + AppState profile + ws.rs sink selection + bench binary. Gate: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test` (43+ PASS incl. new virtual_sink unit tests), `cargo run --bin bench` prints `BENCH_PORT=` and serves `/health`.
2. **coder** — Python runner rewrite + requirements. Gate: `python -m pip install -r benchmarks/requirements.txt`, smoke `python -m harness.runner --runs 2 --output data/smoke.json` produces REAL ttfa/barge-in numbers, `python -m harness.report --input data/smoke.json --output data/smoke.md`, then delete smoke artifacts. relay-rs untouched in this dispatch.
3. **orchestrator** — full run: `python -m harness.runner --scenarios all --runs 200 --output results.json`, `python -m harness.report --input results.json --output REPORT.md`; determinism spot-check (re-run 5% × 10, compare drop counts identical, TTFA within ±5 ms); `bash scripts/test_all.sh` still green.

## 6. results.json schema (per plan §6, plus)

`summary.ttfa` / `summary.barge_in` {count,p50,p95,p99,mean,stdev}; per-run `drops_observed`, `hops`, `barge_in_relay_stop_ns` (raw), `mode: "offline-deterministic-mock"`; `status: completed` only when runs_completed == runs_requested. REPORT.md header: `**OFFLINE DETERMINISTIC MOCK — NOT LIVE API**`; per-hop table targets from README tagged "reference".

## 7. Honesty checklist

- [ ] Every results block + REPORT header labeled offline-deterministic-mock.
- [ ] No number estimated/back-filled; all from actual runs; environment probed at runtime.
- [ ] Client-side vs relay-clock distinction documented for barge-in latency.
- [ ] Reference target bands (200 ms human gap / <300 ms / 400–600 ms) clearly separated from measured values.