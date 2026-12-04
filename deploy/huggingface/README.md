---
title: VoxBench Voice
emoji: 🎙️
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
---

# VoxBench Voice

Voice-analysis service for the VoxBench benchmark lab: FastAPI VAD endpointing
plus a deterministic offline-mock streaming pipeline (VAD / STT / LLM / TTS
stages with configurable mock latencies), used to measure Time-To-First-Audio
under seeded packet-loss/jitter chaos.

## Endpoints

- `GET /health` — service health
- `/v1/stream/ws`, `/v1/vad/ws`, `/v1/vad` — voice pipeline APIs

## Offline by default

No API keys are required: with `GROQ_API_KEY` unset the service runs its
offline mock with `MOCK_*_LATENCY_MS` stage budgets (defaults 50/100/200/150 ms).
Set `GROQ_API_KEY` as a Space secret to enable the live Groq stages.

Part of the VoxBench monorepo (Rust relay + Python voice + Next.js bench UI).