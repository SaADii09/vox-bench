# Sequential Build Steps — VoxBench (`STEPS.md`)

Update `PROGRESS.json` and `PROGRESS.md` before and after every step.

- **Step 0 — Environment Check:** Verify `rustc`, `cargo`, `python`, `node`, `npm`, `git`.
- **Step 1 — Monorepo Scaffold:** Create `services/relay-rs`, `services/voice-py`, `apps/web`, `benchmarks`, `scripts`, `infra/aws-optional`, `.env.example`.
- **Step 2 — Rust Audio Frame Ring-Buffer & Chaos Injector:** Implement 20ms PCM framing, seeded packet-loss/jitter simulator, barge-in cancellation token, and `>=12` unit tests (`cargo test`).
- **Step 3 — Tokio WebSocket Relay & Axum API:** Expose `/health`, `/ws/stream`, `/v1/sessions`, `/v1/chaos` + integration tests.
- **Step 4 — Per-Hop TTFA & Barge-In Chaos Benchmark:** Run 200+ simulated voice turns across `0%`, `5%`, `15%` packet loss; record `p50`/`p95`/`p99` TTFA & barge-in stop latency in `benchmarks/results.json` + `REPORT.md`.
- **Step 5 — Python FastAPI VAD/Streaming Pipeline:** Implement VAD + offline deterministic voice loop + optional live API hooks + `pytest`.
- **Step 6 — Next.js Waterfall & Chaos UI:** Live waveform/waterfall, chaos sliders, benchmark reference bands (`200ms` human gap, `<300ms` / `400-600ms` targets), cold-start banner; verify `npm run build`.
- **Step 7 — Full Self-Test & Playwright E2E:** Run `cargo test`, `pytest`, `npm run build`, and headless Playwright E2E.
- **Step 8 — GitHub Actions CI:** `.github/workflows/ci.yml`.
- **Step 9 — Free-First Deploy + Optional AWS:** `render.yaml`, HF Spaces `Dockerfile`, `apps/web/vercel.json`, and optional `infra/aws-optional/`.
