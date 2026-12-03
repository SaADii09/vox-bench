# Step 1 Implementation Plan — Monorepo Scaffold (VoxBench)

> Plan by `planner` (nvidia/ultra-256k) · 2026-12-04 · Single-folder-first execution (AGENTS.md rule).
> Scope: create the monorepo scaffold for `services/relay-rs`, `services/voice-py`, `apps/web`,
> `benchmarks`, `scripts`, `infra/aws-optional`, `.env.example`. Compiles/tests pass — logic lands in Steps 2–3.

## 1. File Tree to Create

```
.env.example, .gitignore (update), README.md (append), docs/superpowers/plans/ (this file)
services/relay-rs/   Cargo.toml, rust-toolchain.toml, .gitignore, src/{main.rs,lib.rs},
                     src/audio/{mod.rs,frame.rs,ring_buffer.rs}, src/chaos/{mod.rs,config.rs,injector.rs},
                     src/relay/{mod.rs,session.rs,ws.rs}, src/api/{mod.rs,health.rs,sessions.rs,chaos.rs},
                     src/timestamp/{mod.rs,hop.rs}, tests/integration_stub.rs, benches/criterion_stub.rs
services/voice-py/   pyproject.toml, .python-version, .gitignore, src/voice_py/{__init__.py,main.py,config.py},
                     vad/{__init__.py,energy.py,silero.py}, pipeline/{__init__.py,offline.py,stt.py,llm.py,tts.py},
                     api/{__init__.py,health.py,vad.py,stream.py}, tests/{__init__.py,conftest.py,test_health.py},
                     requirements/{base.txt,dev.txt,silero.txt}
apps/web/            package.json, package-lock.json, tsconfig.json, next.config.js (or .mjs),
                     eslint config, prettier config, .gitignore, .env.example, postcss config (if Tailwind),
                     src/app/{layout.tsx,page.tsx,globals.css}, src/components/{WaveformCanvas,WaterfallChart,
                     ChaosControls,BargeInTrigger}.tsx, src/lib/{types.ts,relay-client.ts,utils.ts},
                     src/hooks/useRelay.ts, public/favicon.ico
benchmarks/          results.json, REPORT.md, harness/{__init__.py,runner.py,scenarios.py,metrics.py,report.py}, data/.gitkeep
scripts/             test_all.sh, test_all.ps1, run-all-checks.sh, run-all-checks.ps1, dev-relay.sh,
                     dev-voice.sh, dev-web.sh, fmt-all.sh, check-all.sh
infra/aws-optional/  README.md, versions.tf, providers.tf, variables.tf, main.tf, outputs.tf,
                     modules/{alb,ecs-relay,ecs-voice}/{main.tf,variables.tf,outputs.tf}
```

## 2. services/relay-rs

- `Cargo.toml`: package `relay-rs` v0.1.0, edition 2021, rust-version 1.99. Core deps:
  `axum 0.7` (ws, json), `tokio 1.x` (full), `tower-http 0.5` (cors, trace), `serde`, `serde_json`,
  `bytes`, `rand 0.9` (seeded RNG — use `StdRng::seed_from_u64`, no separate rand_chacha pin),
  `anyhow`, `thiserror`, `tracing`, `tracing-subscriber`; dev: `criterion 0.5`, `proptest`.
- `rust-toolchain.toml` pins channel 1.99.1.
- Module skeletons ONLY: audio frame (20ms PCM: 24kHz, 16-bit mono, 480 samples, 960 bytes,
  per-frame `ingest_ns` + metadata hop fields), ring buffer stub, chaos config
  (`jitter_ms`, `packet_loss_pct`, `barge_in_enabled`, `seed`) + injector stub (seeded RNG,
  `todo!()` bodies for Step 2), relay session + ws handler stubs (`todo!()` bodies for Step 3),
  api router with `/health`, `/v1/sessions*`, `/v1/chaos`, `/ws/stream` route stubs,
  timestamp hop struct (`ingest_ns`, `vad_end_ns`, `first_token_ns`, `first_audio_ns`, `barge_in_stop_ns`).
- **Compile-safety requirements (mandatory):** every axum handler returns a type implementing
  `IntoResponse` (never bare `()`); router state types unify (single `AppState` or state-free
  stubs merged before `.with_state()`); no unused imports/variables/bindings; `cargo check`,
  `cargo fmt --check`, and `cargo clippy -- -D warnings` must all PASS in `services/relay-rs`.
- Commit `Cargo.lock` (scripts use `cargo check --locked`).
- `tests/integration_stub.rs` compiles and is empty of real tests (Step 2 adds ≥12 unit tests).

## 3. services/voice-py

- `pyproject.toml`: name `voice-py`, `requires-python >=3.13,<3.14`, deps `fastapi`, `uvicorn[standard]`,
  `pydantic>=2`, `pydantic-settings`, `httpx`, `numpy`, `python-dotenv`; optional extras
  `dev` (pytest, pytest-asyncio, pytest-cov, ruff, mypy), `silero` (torch, silero-vad — never installed
  by default). **Must include setuptools package discovery** (`[tool.setuptools.packages.find] where=["src"]`)
  so `pip install -e .[dev]` works with the src layout.
- pytest ini options (asyncio_mode=auto, testpaths=tests). Ruff + mypy configured so both PASS on the
  scaffold code (no fake passes; adjust config or annotate code).
- Source: FastAPI app factory (`create_app`), pydantic-settings `Settings` (vad_mode energy default,
  mock latencies, optional GROQ_* / EDGE_TTS_* keys), VAD protocol + pure-numpy `EnergyVAD` (no torch),
  lazy Silero import guarded by clear error message, pipeline protocols STT/LLM/TTS + deterministic
  offline mocks with configurable latency, API routers `/health`, `/v1/vad/ws`, `/v1/stream/ws` (stubs),
  `tests/test_health.py` passes via TestClient.
- Gate: `python -m pip install -e .[dev]` then `python -m pytest -v` (≥1 test passes), `ruff check .`,
  `mypy src/voice_py` all pass.

## 4. apps/web

- **Verify versions at runtime** (`npm view next dist-tags` / `npm view react dist-tags`): pin the actual
  current stable Next.js (≥15) + React 19 + TypeScript 5.x; add `package-lock.json`.
- Scripts: `dev`, `build`, `start`, `lint` (working with the pinned Next version — `next lint` only if
  it still exists in that version; otherwise a direct ESLint invocation with eslint-config-next),
  `typecheck` (`tsc --noEmit`). `tsconfig.json` strict with `@/*` → `src/*` paths.
- App Router stubs: root layout, home page wiring `WaveformCanvas`, `WaterfallChart`, `ChaosControls`,
  `BargeInTrigger` components; `src/lib/types.ts` (HopTimestamps, ChaosConfig, AudioFrame),
  `relay-client.ts` (browser WebSocket client), `utils.ts` (ns→ms helpers), `hooks/useRelay.ts`.
- Styling: either Tailwind v4 wired correctly (`tailwindcss` + `@tailwindcss/postcss` + postcss config +
  `@import "tailwindcss";`) OR plain CSS variables in `globals.css`. No half-wired configs.
- Gate: `npm install` (or ci), `npm run typecheck`, `npm run lint`, `npm run build` all pass with zero errors.
- `next.config.js` keeps `reactStrictMode`, `poweredByHeader: false`, `output: "standalone"`, and
  `/api/relay/*`, `/api/voice/*` rewrites to `NEXT_PUBLIC_RELAY_URL` / `NEXT_PUBLIC_VOICE_URL` (with
  localhost fallbacks). No svgr/turbo rules (no such dep).

## 5. benchmarks/

- `results.json`: schema stub (schema_version, environment block, scenarios 0%/5%/15% loss, empty results).
- `REPORT.md`: template with Exec Summary table (TBD placeholders), scenario sections, per-hop breakdown,
  methodology (offline-mock-only note), reproducibility commands. **No fabricated numbers.**
- `harness/runner.py` (argparse: --scenarios/--runs/--output; writes JSON), `scenarios.py`,
  `metrics.py` (percentile + summary), `report.py` (generates markdown from results — use
  package-relative imports so `python -m harness.report` works).
- Smoke test must be non-destructive: run with `--output` to a temp path (e.g. under
  `benchmarks/data/`), verify it runs, delete scratch output; committed `results.json`/`REPORT.md` stay clean.

## 6. scripts/

- `scripts/test_all.sh` + `scripts/test_all.ps1`: full gate — relay-rs (`cargo fmt --check`,
  `cargo clippy -- -D warnings`, `cargo check --locked`, `cargo test`), voice-py (`python -m pytest`),
  web (`npm run typecheck`, `npm run lint`, `npm run build`). Non-zero exit on any failure.
- `run-all-checks.sh/.ps1` (same suite with banners), `dev-relay.sh`, `dev-voice.sh`, `dev-web.sh`,
  `fmt-all.sh`, `check-all.sh`. Each must pass `bash -n` syntax check and reference real paths.

## 7. infra/aws-optional/

- Terraform skeleton (NOT applied): `versions.tf`, `providers.tf`, `variables.tf`, `main.tf`, `outputs.tf`,
  `modules/{alb,ecs-relay,ecs-voice}/` (main/variables/outputs each). Internally consistent HCL: every
  referenced variable declared, every resource argument valid, ECS modules include the
  `data "aws_region" "current"` they reference. README states STRICTLY OPTIONAL + free-first stack
  (Render + HF Spaces + Vercel) and cost warning. `terraform` binary is NOT installed locally — if absent,
  record "verification: terraform fmt -check not run (binary unavailable)" honestly in PROGRESS; never fake it.

## 8. Root files

- `.env.example`: every env var referenced across services (RELAY_*, VOICE_*/VAD_MODE/ENERGY_THRESHOLD/
  SILENCE_DURATION_MS, GROQ_* (empty=offline mock), EDGE_TTS_VOICE, MOCK_* latencies,
  NEXT_PUBLIC_RELAY_URL/VOICE_URL/APP_NAME, BENCHMARK_RUNS/SCENARIOS, AWS_* optional). No secrets.
- `.gitignore`: keep existing entries, add `.mypy_cache/`, `.ruff_cache/`, `*.egg-info/`, `htmlcov/`,
  `.coverage`, `dist/`, `build/`, `*.tsbuildinfo`, `.vercel`, `coverage/`, `*.log`.
- `README.md`: preserve existing content verbatim, append Architecture Overview (service table + data
  flow), Quickstart (3 terminals + env copy), Verify Builds commands, Run Benchmarks (offline mock),
  Free-First Deployment table (Step 9 configs). No fabricated benchmark numbers.

## 9. Verification Commands (Step 1 closure)

```bash
node -e "JSON.parse(require('fs').readFileSync('opencode.json','utf8'))"   # unchanged, still valid
cd services/relay-rs && cargo check --locked && cargo fmt --check && cargo clippy -- -D warnings
cd services/voice-py && python -m pytest -v && ruff check . && mypy src/voice_py
cd apps/web && npm run typecheck && npm run lint && npm run build
cd benchmarks && python -m harness.runner --runs 2 --output data/smoke.json && python -m harness.report --input data/smoke.json --output data/smoke.md && rm -rf data/smoke.json data/smoke.md
bash -n scripts/test_all.sh && bash -n scripts/run-all-checks.sh && bash -n scripts/dev-relay.sh && bash -n scripts/dev-voice.sh && bash -n scripts/dev-web.sh && bash -n scripts/fmt-all.sh && bash -n scripts/check-all.sh
# terraform fmt -check only if terraform installed (it is NOT here)
```

## 10. Dispatch Order (single folder, disjoint scopes, parallel where independent)

| # | Agent | Scope | Verification |
|---|-------|-------|--------------|
| 1 | fast-worker | `.env.example`, `.gitignore`, `README.md` (append) | `git diff --stat` shows only those files |
| 2 | coder | `services/relay-rs/**` | cargo check --locked + fmt + clippy |
| 3 | coder | `services/voice-py/**` | pip install -e .[dev] + pytest + ruff + mypy |
| 4 | coder | `apps/web/**` | npm install + typecheck + lint + build |
| 5 | fast-worker | `benchmarks/**` | non-destructive smoke run |
| 6 | fast-worker | `scripts/**` | bash -n all scripts |
| 7 | fast-worker | `infra/aws-optional/**` | HCL inspection (terraform binary absent) |

1 runs first (root); 2–7 are independent and run in parallel. Orchestrator then runs the full gate,
commits per unit, closes Step 1 in PROGRESS.json/PROGRESS.md, posts the board update, and
fast-forwards into Step 2 without pausing.

## 11. Risk Register

- Next version pinning guesswork → verify with `npm view` at runtime; adapt lint script to pinned version.
- axum handler/router state type mismatches → compile-safety requirements baked into dispatch 2.
- setuptools src-layout discovery missing → package discovery config mandated in dispatch 3.
- report.py import path wrong when run as `python -m harness.report` → relative imports mandated in dispatch 5.
- terraform binary absent → recorded honestly, not fabricated.
- npm/cargo/uvicorn install time → long timeouts allowed; each agent verifies its own scope.

## 12. Commit Message (Step 1 closure)

```
chore: Step 1 — monorepo scaffold for VoxBench (relay-rs, voice-py, web, benchmarks, scripts, infra)
```