# VoxBench — Technical Specification (`SPEC.md`)

## 1. Architecture
- **`services/relay-rs` (Rust `axum` + `tokio` WebSockets):**
  - Streams 20ms PCM audio frames over WebSockets with deterministic seeded **jitter (ms)**, **packet-loss (%)**, and **barge-in interruption** injection (`/health`, `/ws/stream`, `/v1/sessions`, `/v1/chaos`).
  - Records exact nanosecond timestamps per frame hop (`ingest_ns`, `vad_end_ns`, `first_token_ns`, `first_audio_ns`, `barge_in_stop_ns`).
- **`services/voice-py` (Python FastAPI):**
  - Energy/Silero VAD turn detector + streaming STT/LLM/TTS adapter (`Groq` / free APIs when keys present, AND deterministic offline synthetic audio/token streamer when keys absent for 100%-reliable CI & local tests).
- **`apps/web` (Next.js TypeScript):**
  - Real-time Canvas audio waveform & TTFA waterfall breakdown (`VAD + STT + LLM + TTS + Relay`), Chaos Slider (`0%–15%` packet loss / jitter), Barge-In Test Trigger, and Free-Tier Cold-Start Warm-Up Banner.
