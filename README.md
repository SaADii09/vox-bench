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
