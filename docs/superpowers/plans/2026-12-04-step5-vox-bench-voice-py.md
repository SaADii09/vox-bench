# Step 5 Implementation Plan — Python FastAPI VAD/Streaming Pipeline (voice-py)

> Plan by `planner` (nvidia/ultra-256k) · 2026-12-04 · Single-folder-first. Serial dispatch.
> Scope: `services/voice-py/**` ONLY. Relay-side LiveVoiceSink wiring NOT in scope.

## 0. Execution decision (orchestrator)

The planner's 6 phases are sequentially dependent inside one package. Executed as ONE serial coder dispatch implementing the whole step (VAD completion → VoiceLoop → live adapters → WS endpoints → tests) with a single verification gate. Fewer dispatches = fewer 429 exposures.

## 1. VAD Completion (`vad/**`)

- EnergyVAD (default, no torch): turn-boundary endpointing — speech ends after `Settings.silence_duration_ms` of silence; events speech_start/speech_end/silence_start/silence_end; `reset()` clears turn state (barge-in).
- SileroVAD: optional extra, lazy import, actionable ImportError naming `pip install -e ".[silero]"`.
- `get_vad()` factory by `VAD_MODE` (energy default).
- Frame unit: 20ms @ 24kHz (480 samples, 960 bytes as int16).

## 2. VoiceLoop (`pipeline/voice_loop.py` NEW)

- Orchestrator over the existing STT/LLM/TTS protocols + VAD; async generator yielding `(pcm_frame, hop_metadata)`.
- State machine: listening → speech → transcribing → generating → speaking → listening.
- Per-hop latencies from Settings MOCK_* defaults (VAD 50 / STT 100 / LLM 200 / TTS 150 ms) — align with relay VirtualVoiceSink.
- Barge-in: one-shot latch semantics (while speaking, an incoming flag cancels and emits a stop event).
- Deterministic synthetic PCM; two runs with identical input produce identical output.
- `OfflinePipeline` refactored to delegate to VoiceLoop (or cleanly deprecated — no dead code).

## 3. Live API Hooks (DEFAULT OFF, never in tests)

- NEW `pipeline/groq_stt.py` (httpx streaming to `/audio/transcriptions`, whisper-large-v3-turbo), `pipeline/groq_llm.py` (streaming `/chat/completions`, llama model from Settings), `pipeline/edge_tts.py` (edge-tts extra, key-free, network only — documented).
- All live adapters: require `GROQ_API_KEY` non-empty at construction (ValueError otherwise); selected automatically when keys present; tests exercise code paths via `httpx.MockTransport` — zero network.

## 4. WebSocket Endpoints (`api/stream.py`, `api/vad.py`, `api/__init__.py`, `main.py`)

- `/v1/stream/ws`: binary 20ms frames (960B) in → VoiceLoop (offline default / live when keys) → binary PCM + JSON hop-metadata text frames out; control text message `{"barge_in": true}` honored; invalid frame length → close with error.
- `/v1/vad/ws`: diagnostic speech/silence events per frame.
- Frame geometry relay-compatible (24kHz/16-bit/mono/960B).

## 5. Tests (≥12 new; ≥15 total; hermetic; <5s)

NEW `tests/test_vad.py` (endpointing timing, reset, Silero guard), `test_voice_loop.py` (determinism, hop latencies, state machine, barge-in), `test_live_adapters.py` (MockTransport, key enforcement), `test_ws_stream.py` (binary → PCM+metadata roundtrip, barge-in control, frame validation via starlette TestClient), `test_ws_vad.py` (events), `test_config.py` (env aliases, defaults, groq_configured). MODIFY `tests/conftest.py` (small ms latencies fixture).

## 6. Gates (from services/voice-py)

`python -m pytest -v` (≥15 PASS) · `ruff check .` · `mypy src/voice_py` · then orchestrator re-runs `scripts/test_all.sh` (relay 53 + pytest + web build) unchanged.

## 7. Risks

- starlette TestClient for WS (no aiohttp/websockets in voice-py) — TestClient.websocket_connect works with httpx (already a dep).
- Async generator tests: small ms latencies in fixtures.
- Mock determinism under asyncio.sleep: deterministic payloads + fixed latencies.
- No network in tests: MockTransport seam for live adapters; never construct live adapters without keys.
- mypy strict: full annotations on the state machine + events.