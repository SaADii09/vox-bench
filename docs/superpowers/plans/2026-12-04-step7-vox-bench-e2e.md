# Step 7 Implementation Plan — Full Self-Test & Playwright E2E (VoxBench)

> Plan by `planner` (nvidia/ultra-256k) · 2026-12-04 · Single-folder-first. Serial dispatch.
> Orchestrator corrections applied (see §0) after review against the real relay/UI code.

## 0. Orchestrator corrections to the planner draft (verified against current code)

1. **WS driving:** the relay's `/ws/stream` accepts **binary 960B frames only** (text frames are ignored/closed) and requires **`?session=<uuid>`** (pre-upgrade 404 otherwise). The E2E fixture MUST: POST `/v1/sessions` → connect `ws://…/ws/stream?session=<id>` → send binary 960B frames → read binary echoes + JSON metadata text frames.
2. **DOM test hooks:** the waterfall is a canvas. For non-brittle assertions the UI must expose measured values in the DOM: `data-testid="waterfall-summary"` with text like `TTFA 500.0 ms · VAD 50.0 · STT+LLM 300.0 · TTS 150.0 (measured)` plus `data-measured="true|false"`; `data-testid="relay-status"` with the connection status; `data-testid="bargein-trigger"`; stable `aria-label`s. ADD these hooks in the E2E dispatch (apps/web scope).
3. **API contracts (verify against relay code, do not invent):** `GET /v1/chaos` returns the global ChaosConfig (no query param); `PATCH /v1/chaos` replaces global + propagates to live sessions, 400 `{error,...}` on invalid; `POST /v1/chaos/barge-in` body `{session_id}` returns **204** (no body) or **404**; `GET /v1/sessions` returns an ARRAY of session summaries; `POST /v1/sessions` 201 `{id, chaos}`.
4. **Windows/CI portability:** no `ss`/`lsof`; no `uv`. voice-py runs via plain `uvicorn` (installed via `pip install -e .[dev]`); free port via python one-liner (`python -c "import socket; s=socket.socket(); s.bind(('127.0.0.1',0)); print(s.getsockname()[1]); s.close()"` — racy but acceptable with a liveness poll + retry). Bench binary binds 127.0.0.1:0 itself and prints `BENCH_PORT=`.
5. **Bench build profile:** DEBUG (not release — release has LTO, slow to build; hop timestamps are computed, not wall-clock, so debug timing fidelity is irrelevant).
6. **Cold-start banner spec** (dead relay port) stays a separate opt-in mode (`--cold-start`), not in the default gate.

## 1. Deterministic values for assertions (from the real offline-mock pipeline)

VAD 50 / STT 100 / LLM 200 / TTS 150 → **total TTFA 500 ms**; `ChaosConfig::default().seed = 0xC0FFEE` (3235822); frame = 960 bytes; loss 0–15% and jitter 0–500 ms UI ranges. All assertion tolerances ±5 ms (scheduling) except exact seed/geometry. NO fabricated numbers; all values from MOCK_* settings + VirtualVoiceSink.

## 2. File scope

`apps/web/**` (playwright.config.ts, e2e/, package.json +devDep +scripts, DOM test hooks in existing components) · `scripts/**` (e2e.sh, extend test_all.sh with opt-in E2E gate, e2e.ps1 optional) · root `.gitignore` (verify playwright-report/ + test-results/ already covered — they are; also add `apps/web/.env.local`). NO changes to relay-rs/voice-py/benchmarks/infra.

## 3. E2E specs (apps/web/e2e/)

- `01-page-load.spec.ts` — title, section headings, canvas testids present, no console errors.
- `02-health.spec.ts` — healthy backends → cold-start banner absent; relay status dot live.
- `03-session.spec.ts` — Connect → status open; session id visible; `/v1/sessions` via API contains it.
- `04-audio-flow.spec.ts` (core) — fixture: POST session → binary WS → push 3×960B frames → assert `waterfall-summary` shows measured TTFA ≈ 500 (VAD 50 / STT+LLM 300 / TTS 150) within tolerance, `data-measured="true"`, relay-status open.
- `05-chaos.spec.ts` — sliders 10% / 100ms → Apply → UI shows applied config; `GET /v1/chaos` reflects values (poll, not fixed sleep); invalid (loss 99 via direct API PATCH) → 400 error surfaced in UI.
- `06-barge-in.spec.ts` — trigger → 204 accepted; relay-status closes; last metadata shows barge_in_stop_ns > 0 (assert via waterfall-summary or relay-status text).
- `07-reference-bands.spec.ts` — before audio: `waterfall-summary data-measured="false"` + 'ref' hint text visible; after audio: measured replaces ref; assert the ref hint text remains for the reference bands (honesty separation).

All polling-based (`expect.poll` / `waitForFunction`), NO fixed sleeps in specs; global timeouts 30s/test, expect timeout 10s.

## 4. Orchestrator script (scripts/e2e.sh)

1. Pre-flight: `npx playwright install chromium` if missing (`--dry-run` check).
2. Build bench binary DEBUG: `cargo build --bin bench --manifest-path <root>/services/relay-rs/Cargo.toml`.
3. Spawn `…/target/debug/bench`, poll stdout for `BENCH_PORT=` (5s).
4. Free voice port via python socket bind(0) one-liner; spawn `uvicorn voice_py.main:app --host 127.0.0.1 --port $VOICE_PORT` with `MOCK_*_LATENCY_MS` at defaults (50/100/200/150) and NO GROQ_API_KEY; poll `GET /health` until ok (30s).
5. Write `apps/web/.env.local` (NEXT_PUBLIC_RELAY_URL/VOICE_URL at the discovered ports) BEFORE `npm run build`; build; start `npm run start`; poll http://localhost:3000 until 200.
6. `npx playwright test` with env NEXT_PUBLIC_APP_URL etc.; capture exit; `trap` teardown kills all spawned PIDs (bench, uvicorn, next); report artifacts at apps/web/playwright-report + test-results.
7. Exit with Playwright's exit code. `--cold-start` mode: rewrite only NEXT_PUBLIC_RELAY_URL to a dead port, un-skip spec 08.

`scripts/test_all.sh`: append opt-in E2E gate `if [[ "${VOXBENCH_RUN_E2E:-false}" == "true" ]]; then scripts/e2e.sh; fi` — default fast path unchanged.

## 5. Gates (Step 7 closure, run by orchestrator)

`cargo fmt --check && cargo clippy -- -D warnings && cargo check --locked && cargo test` (relay, 53+) · `python -m pytest` (88) · `npm run typecheck && npm run lint && npm run build && npm run test:unit` · `scripts/e2e.sh` exit 0 with all 7 specs green (evidence: playwright-report/index.html + exit code) · `VOXBENCH_RUN_E2E=true bash scripts/test_all.sh` EXIT 0 · benchmark spot-check optional (skip if results.json already committed — Step 4 did the real run).

## 6. Dispatches (serial)

1. **fast-worker** — apps/web: @playwright/test devDep (pin via `npm view @playwright/test version`), playwright.config.ts (headless chromium, no webServer, reporters html+list), e2e/fixtures.ts (binary WS driver with session create), e2e/01–07 specs, DOM test hooks (data-testid + aria-labels + waterfall-summary measured/ref separation) added to existing components. Gate: `npm run typecheck && npm run lint && npm run build`.
2. **fast-worker** — scripts: e2e.sh (+ Windows-compatible; bash), extend test_all.sh, .gitignore additions. Gate: `bash -n` + dry review.
3. **orchestrator** — run `scripts/e2e.sh` for real (chromium download may take minutes), verify exit 0 + report HTML, then full gate suite, commit, PROGRESS, board update.

## 7. Risks

- Chromium download (one-time, CI caches) · port races (ephemeral + liveness polls) · 500ms sleeps (polling assertions only) · canvas opacity (DOM summary hooks instead of pixels) · `output: standalone` + `npm run start` (verified working in Step 1 with a benign warning) · WS binary framing (corrected fixture) · text-frame handling in relay recv loop (binary-only per Step 3 — fixture sends binary).