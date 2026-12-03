# VoxBench

**Rust Tokio Audio Relay & Jitter Chaos Lab + Python VAD/Streaming Voice Pipeline + Next.js TTFA Waterfall UI**

VoxBench measures and stress-tests real-time conversational voice AI pipelines: a Rust Tokio WebSocket/PCM audio relay with deterministic packet-loss/jitter/barge-in chaos injection, a Python streaming VAD + STT/LLM/TTS pipeline (`Groq`/`Edge-TTS` + deterministic offline mock audio mode for zero-key CI), and a Next.js oscilloscope + per-hop Time-To-First-Audio (TTFA) waterfall dashboard.

## Published Internet Benchmark Reference (Benchmark Target)
- **Human Conversation Gap:** Average **~200 ms**, natural comfort up to **500 ms**; **>1,500 ms** breaks UX / causes talk-over.
- **Traditional Cascading Pipelines (2025):** **~1,300–1,600 ms** end-to-end TTFA.
- **Optimized 2025–2026 WebRTC Stacks (LiveKit + Deepgram):** **400–600 ms p50** end-to-end TTFA (**<300 ms** enterprise gold standard; ~50–100 ms VAD + ~100–150 ms STT + ~150–300 ms LLM first-token + ~100–200 ms TTS).
- **VoxBench Goal:** Measure and publish real per-hop TTFA (`p50`/`p95`/`p99` ms) and barge-in interruption stop latency under `0%`, `5%`, `15%` synthetic packet loss (`benchmarks/results.json`) — never fabricate numbers.

## 100% Free Deployment Stack (Zero Credit Card)
- **Rust Relay & Chaos Engine (`services/relay-rs`):** **Render** Free Web Service (Docker)
- **Python Voice/VAD Pipeline (`services/voice-py`):** **Hugging Face Spaces** (Docker CPU) or **Render**
- **Frontend Waterfall UI (`apps/web`):** **Vercel Hobby** or **Cloudflare Pages**
- **Optional AWS Last:** `infra/aws-optional/` Terraform only

Start with [`AGENT_INSTRUCTIONS.md`](./AGENT_INSTRUCTIONS.md) and [`PROGRESS.json`](./PROGRESS.json).

## Architecture Overview

VoxBench is a three-service monorepo: a browser dashboard, a Rust relay that injects
deterministic network chaos, and a Python streaming voice pipeline.

```
 ┌──────────────────────────────────────────────────────────────────┐
 │                       Browser (apps/web, :3000)                   │
 │   Next.js — oscilloscope canvas, Chaos Controls, Barge-In trigger,│
 │   TTFA waterfall (per-hop ms breakdown)                            │
 └───────────────────────────────┬──────────────────────────────────┘
                                 │  WS / HTTP (JSON + raw PCM)
                                 ▼
 ┌──────────────────────────────────────────────────────────────────┐
 │            Rust Relay & Chaos Engine (services/relay-rs)          │
 │                     axum + tokio — :8080                          │
 │                                                                  │
 │   /health    /ws/stream    /v1/sessions    /v1/chaos             │
 │                                                                  │
 │   ┌────────────────────────┐   ┌──────────────────────────────┐  │
 │   │ Chaos Injector (seeded)│   │ Hop timestamps (ns, per      │  │
 │   │  - jitter_ms           │   │ frame / per turn):           │  │
 │   │  - packet_loss_pct     │   │  ingest_ns                   │  │
 │   │  - barge_in_enabled    │   │  vad_end_ns                  │  │
 │   │  (StdRng::seed_from_u64)│  │  first_token_ns              │  │
 │   └────────────────────────┘   │  first_audio_ns              │  │
 │                                 │  barge_in_stop_ns            │  │
 │                                 └──────────────────────────────┘  │
 └───────────────────────────────┬──────────────────────────────────┘
                                 │  20 ms PCM frames
                                 ▼
 ┌──────────────────────────────────────────────────────────────────┐
 │         Python Voice/VAD Pipeline (services/voice-py, :8000)      │
 │                       FastAPI + uvicorn                           │
 │                                                                  │
 │   /health    /v1/vad/ws    /v1/stream/ws                          │
 │                                                                  │
 │        VAD  ->  STT  ->  LLM  ->  TTS  ->  PCM back to relay      │
 │                                                                  │
 │   ┌────────────────────────────┐  ┌────────────────────────────┐  │
 │   │ LIVE (keys present)        │  │ OFFLINE MOCK (keys absent) │  │
 │   │  Groq STT + LLM            │  │  deterministic synthetic   │  │
 │   │  Edge-TTS synthesis       │  │  stream, MOCK_* latencies   │  │
 │   └────────────────────────────┘  └────────────────────────────┘  │
 └──────────────────────────────────────────────────────────────────┘
```

### Services

| Service | Language / framework | Port | Routes / endpoints |
|---------|--------------------|------|--------------------|
| `services/relay-rs` | Rust — `axum` + `tokio` | 8080 | `/health`, `/ws/stream`, `/v1/sessions`, `/v1/chaos` |
| `services/voice-py` | Python — FastAPI + uvicorn | 8000 | `/health`, `/v1/vad/ws`, `/v1/stream/ws` |
| `apps/web` | TypeScript — Next.js (App Router) | 3000 | UI dashboard |

### Data Flow

1. **WebSocket open** — the browser opens `/ws/stream` to the relay and the relay
   opens `/v1/stream/ws` (or `/v1/vad/ws` for the VAD-only channel) to voice-py.
2. **Capture / ingest** — 20 ms PCM frames (24 kHz, 16-bit mono = 480 samples = 960 bytes)
   enter the relay; the relay stamps each frame with `ingest_ns`.
3. **Chaos injection** — the relay's seeded Chaos Injector applies barge-in kill,
   packet loss (%), and jitter (ms) — same `CHAOS_SEED` ⇒ bit-for-bit reproducible runs.
4. **Pipeline** — voice-py runs VAD (energy or silero) → STT → LLM → TTS, stamping
   `vad_end_ns`, `first_token_ns`, and `first_audio_ns`.
5. **Per-hop timestamps** — `ingest_ns`, `vad_end_ns`, `first_token_ns`,
   `first_audio_ns`, `barge_in_stop_ns` are returned per hop (nanoseconds) and folded
   into the TTFA breakdown: VAD + STT + LLM + TTS + Relay.
6. **Render** — the UI draws the live oscilloscope waveform and the TTFA waterfall
   (per-hop ms bars) so degradation under packet loss is visible frame by frame.

## Quickstart (Local Development)

Copy the environment template (`.env` is git-ignored and stays local — never commit it):

```bash
cp .env.example .env
```

Then run three terminals from the repository root:

**Terminal 1 — Rust relay & chaos injector**

```bash
cd services/relay-rs
cargo run
# relay listening on http://localhost:8080
```

**Terminal 2 — Python voice/VAD pipeline**

```bash
cd services/voice-py
python -m pip install -e ".[dev]"
uvicorn voice_py.main:app --reload --host 0.0.0.0 --port 8000
# voice pipeline on http://localhost:8000 (no GROQ_API_KEY => deterministic offline mock)
```

**Terminal 3 — Next.js dashboard**

```bash
cd apps/web
npm install
npm run dev
# open http://localhost:3000
```

Leave `GROQ_API_KEY` empty for offline-mock mode (no API key, no network calls,
fully deterministic). Set it to `GROQ_API_KEY` (e.g. `gsk_...`) to use live Groq
STT/LLM; Edge-TTS synthesis is key-free either way. For silero VAD instead of the
default energy VAD, install the optional extra: `pip install -e ".[silero]"`.

### Verify Builds

Run each suite in its own project directory — all three must pass with zero errors.

**Rust — `services/relay-rs`**

```bash
cd services/relay-rs
cargo check --locked
cargo fmt --check
cargo clippy -- -D warnings
cargo test
```

**Python — `services/voice-py`**

```bash
cd services/voice-py
python -m pytest -v
ruff check .
mypy src/voice_py
```

**Web — `apps/web`**

```bash
cd apps/web
npm run typecheck
npm run lint
npm run build
```

### Run Benchmarks (Offline Mock)

The benchmark harness exercises the relay + pipeline in deterministic offline-mock mode,
so results are reproducible and require no API keys or external network access.

```bash
cd benchmarks
python -m harness.runner --runs 200
python -m harness.report
```

**Published figures come only from `benchmarks/results.json` and `benchmarks/REPORT.md`** —
this repository never fabricates benchmark numbers. Distinguish clearly between
deterministic offline-mock relay/VAD timing and live external STT/LLM/TTS runs (the
exact hardware/OS environment is recorded in `benchmarks/results.json`).

## Free-First Deployment

The default stack is 100% free-tier with zero credit card required.

| Component | Target | Config | Owner step |
|-----------|--------|--------|------------|
| `services/relay-rs` (Rust relay + chaos injector, :8080) | Render Free Web Service (Docker) | `render.yaml` | Step 9 |
| `services/voice-py` (FastAPI VAD/STT/LLM/TTS, :8000) | Hugging Face Spaces (Docker CPU) — or Render | Space repo config | Step 9 |
| `apps/web` (Next.js dashboard, :3000) | Vercel Hobby — or Cloudflare Pages | `apps/web/vercel.json` | Step 9 |
| Optional AWS (ALB + ECS) | Terraform — strictly optional, not required | `infra/aws-optional/` | Optional |

`infra/aws-optional/` is a cost-warning Terraform skeleton for a later AWS deployment; it is
explicitly **not** required for VoxBench to run end-to-end. Render free services and HF Spaces
CPU cold-starts may add latency — the UI surfaces a cold-start warm-up banner, and latency
figures are always taken from committed `benchmarks/results.json`, never invented.
