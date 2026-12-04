# Build Progress — VoxBench (`PROGRESS.md`)

> **Status:** `in_progress` · **Current Step:** `6` (complete) → `7` in flight · **JSON:** [`PROGRESS.json`](./PROGRESS.json)

| Step | Title | Status | Notes |
|---:|---|---|---|
| 0 | Environment & Toolchain Verification | `completed` | Docs + board reads done; toolchain OK (rustc/cargo 1.99.1, py3.13.1, node 26.14, npm 11.19, git 2.56); NVIDIA-only models verified (a59c220). |
| 1 | Monorepo Scaffold & Env Templates | `completed` | `scripts/test_all.sh` EXIT 0: cargo fmt/clippy/check/test (1 test), pytest 3, ruff+mypy, npm typecheck/lint/build. Commits d9a9d90→093c2f4. |
| 2 | Rust Audio Ring-Buffer & Chaos Injector | `completed` | `cargo fmt --check` + `clippy --all-targets -D warnings` + `cargo test`: 19 lib + 1 integration PASS. Ring-buffer drop-oldest, Bernoulli loss, jitter bounds, barge-in latch, StdRng determinism. |
| 3 | Tokio WebSocket Relay & Axum API | `completed` | 43 tests PASS (33 lib + 10 integration): `/health`, `/ws/stream` (960B PCM + hop metadata frames + drop/jitter/barge-in), `/v1/sessions` CRUD, `/v1/chaos` + barge-in trigger. uuid 1.29.3 added. |
| 4 | Per-Hop TTFA & Barge-In Chaos Benchmark | `completed` | Real 600-turn sweep (200/scenario, 0/5/15% loss). TTFA p50=p95=p99=500.0ms (VAD 50 + STT/LLM 300 + TTS 150 mock); barge-in p50 1052.8/529.7/529.6ms. Labeled offline-deterministic-mock. `test_all.sh` EXIT 0. |
| 5 | Python FastAPI VAD/Streaming Pipeline & Pytest | `completed` | 88 pytest PASS + ruff + mypy clean. VoiceLoop state machine, VAD endpointing, Groq/Edge live adapters (keys-gated, MockTransport-tested), `/v1/stream/ws` + `/v1/vad/ws`. |
| 6 | Next.js TTFA Waterfall & Chaos UI | `completed` | typecheck+lint+test:unit+build PASS. Oscilloscope + waterfall w/ measured-vs-reference bands, chaos sliders, barge-in, cold-start banner. Coder report had fabricated claims → orchestrator corrected + re-verified (recorded). |
| 2 | Rust Audio Ring-Buffer & Chaos Injector | `pending` | |
| 3 | Tokio WebSocket Relay & Axum API | `pending` | |
| 4 | Per-Hop TTFA & Barge-In Chaos Benchmark | `pending` | |
| 5 | Python FastAPI VAD/Streaming Pipeline & Pytest | `pending` | |
| 6 | Next.js TTFA Waterfall & Chaos UI | `pending` | |
| 7 | Full Self-Test Suite & Playwright E2E | `pending` | |
| 8 | GitHub Actions CI & Acceptance Check | `pending` | |
| 9 | Free-First Deploy Manifests & Optional AWS IaC | `pending` | |
