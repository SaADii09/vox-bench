"""VoiceLoop: state-machine orchestrator for the streaming voice pipeline.

This module implements the core conversation loop:
  listening → speech → transcribing → generating → speaking → listening

It coordinates VAD, STT, LLM, and TTS adapters with deterministic per-hop
latencies (from Settings MOCK_* fields) and emits (pcm_frame, hop_metadata)
tuples for each 20 ms output frame. Barge-in is a one-shot latch that cancels
speaking and emits a stop event.
"""

from __future__ import annotations

import asyncio
import time
from collections.abc import AsyncIterator
from dataclasses import dataclass
from enum import Enum
from typing import TYPE_CHECKING

import numpy as np

from voice_py.config import Settings
from voice_py.pipeline.protocols import LLMAdapter, STTAdapter, TTSAdapter
from voice_py.vad import VAD, EnergyVAD, VadEvent, VadEventType

if TYPE_CHECKING:
    pass


# ---------------------------------------------------------------------------
# Hop metadata - per-stage timestamps (milliseconds since turn start)
# ---------------------------------------------------------------------------

@dataclass(frozen=True, slots=True)
class HopMetadata:
    """Per-hop latency metadata for one pipeline turn."""

    turn_id: int
    frame_index: int
    # Stage completion timestamps (ms since turn started)
    vad_end_ms: int | None = None
    stt_end_ms: int | None = None
    llm_first_token_ms: int | None = None
    tts_first_audio_ms: int | None = None
    # Barge-in
    barge_in_stop_ms: int | None = None
    # Synthetic flag: True for offline mock, False for live
    is_mock: bool = True


# ---------------------------------------------------------------------------
# State machine
# ---------------------------------------------------------------------------

class VoiceLoopState(Enum):
    """Conversation loop states."""

    LISTENING = "listening"       # Waiting for speech_start
    SPEECH = "speech"             # Accumulating speech frames (VAD active)
    TRANSCRIBING = "transcribing" # STT running on accumulated audio
    GENERATING = "generating"     # LLM streaming tokens
    SPEAKING = "speaking"         # TTS streaming audio frames
    # Transient terminal states handled by transitions back to LISTENING


# ---------------------------------------------------------------------------
# Deterministic synthetic PCM generator
# ---------------------------------------------------------------------------

def _deterministic_pcm_frame(turn_id: int, frame_index: int, samples: int = 480) -> bytes:
    """Generate a deterministic int16 PCM frame from turn_id and frame_index.

    The same (turn_id, frame_index) always produces the same bytes, enabling
    exact test reproducibility.
    """
    # Use a simple but deterministic pseudo-random sequence based on the inputs
    # LCG with fixed parameters - same seed = same sequence
    seed = (turn_id * 1000000 + frame_index) & 0xFFFFFFFF
    state = seed
    out = np.empty(samples, dtype=np.int16)
    for i in range(samples):
        state = (state * 1664525 + 1013904223) & 0xFFFFFFFF
        # Map to int16 range [-32768, 32767], biased toward silence (amplitude ~1000)
        val = ((state >> 16) & 0xFFFF) - 32768
        val = (val * 1000) // 32768  # Scale down amplitude
        out[i] = np.clip(val, -32768, 32767)
    return out.tobytes()


def _silent_frame(samples: int = 480) -> bytes:
    """One 20 ms frame of digital silence as little-endian int16 PCM."""
    return np.zeros(samples, dtype=np.int16).tobytes()


# ---------------------------------------------------------------------------
# VoiceLoop
# ---------------------------------------------------------------------------

class VoiceLoop:
    """Streaming voice conversation loop with per-hop latency accounting.

    The loop consumes 20 ms PCM frames from an async iterator, runs them through
    the VAD to detect turn boundaries, then pipelines the utterance through
    STT → LLM → TTS. Each output frame is yielded with HopMetadata containing
    per-stage timestamps.

    All internal delays use ``asyncio.sleep`` with values from ``Settings``
    (``MOCK_VAD_LATENCY_MS``, ``MOCK_STT_LATENCY_MS``, ``MOCK_LLM_LATENCY_MS``,
    ``MOCK_TTS_LATENCY_MS``). When all latencies are zero (test mode), the loop
    runs synchronously with no wall-clock delay.

    Barge-in: if ``barge_in`` is set while in SPEAKING state, the current turn
    is cancelled immediately, a stop event is emitted, and the loop returns to
    LISTENING.
    """

    # Frame geometry (24 kHz / 16-bit / mono / 20 ms)
    SAMPLE_RATE = 24000
    FRAME_MS = 20
    FRAME_SAMPLES = SAMPLE_RATE * FRAME_MS // 1000  # 480
    FRAME_BYTES = FRAME_SAMPLES * 2  # 960

    def __init__(
        self,
        settings: Settings,
        *,
        vad: VAD | None = None,
        stt: STTAdapter | None = None,
        llm: LLMAdapter | None = None,
        tts: TTSAdapter | None = None,
    ) -> None:
        """Build the loop with the given adapters (or defaults from settings)."""
        self._settings = settings
        self._vad = vad if vad is not None else EnergyVAD(settings)
        self._stt = stt
        self._llm = llm
        self._tts = tts

        # Mock latencies (seconds)
        self._vad_latency_s = max(settings.mock_vad_latency_ms, 0) / 1000.0
        self._stt_latency_s = max(settings.mock_stt_latency_ms, 0) / 1000.0
        self._llm_latency_s = max(settings.mock_llm_latency_ms, 0) / 1000.0
        self._tts_latency_s = max(settings.mock_tts_latency_ms, 0) / 1000.0

        # Runtime state
        self._state = VoiceLoopState.LISTENING
        self._turn_id = 0
        self._speech_frames: list[bytes] = []
        self._stt_transcript = ""
        self._llm_tokens: list[str] = []
        self._tts_frame_count = 0
        self._barge_in = False
        self._frame_index = 0
        self._turn_start_time: float | None = None

    # -----------------------------------------------------------------------
    # Public API
    # -----------------------------------------------------------------------

    async def run(self, audio_in: AsyncIterator[bytes]) -> AsyncIterator[tuple[bytes, HopMetadata]]:
        """Main loop: consume 20 ms PCM frames, yield (pcm_frame, metadata).

        Each input frame must be exactly 960 bytes (480 int16 samples).
        """
        async for frame in audio_in:
            if len(frame) != self.FRAME_BYTES:
                raise ValueError(
                    f"Invalid frame length: {len(frame)} bytes, expected {self.FRAME_BYTES}"
                )

            self._frame_index += 1

            # Process through VAD and handle state transitions
            async for event in self._vad.events(np.frombuffer(frame, dtype=np.int16)):
                await self._handle_vad_event(event)

            # State machine tick
            async for output in self._tick():
                yield output

            # Handle barge-in control (checked each tick)
            if self._barge_in and self._state == VoiceLoopState.SPEAKING:
                async for output in self._handle_barge_in():
                    yield output

        # Flush any pending turn at end of stream
        if self._state != VoiceLoopState.LISTENING:
            async for output in self._finalize_turn():
                yield output

    def inject_barge_in(self) -> None:
        """Signal a barge-in (call from control channel while speaking)."""
        self._barge_in = True

    def reset(self) -> None:
        """Full reset: clear all state, return to LISTENING."""
        self._vad.reset()
        self._state = VoiceLoopState.LISTENING
        self._turn_id = 0
        self._speech_frames.clear()
        self._stt_transcript = ""
        self._llm_tokens.clear()
        self._tts_frame_count = 0
        self._barge_in = False
        self._frame_index = 0
        self._turn_start_time = None

    # -----------------------------------------------------------------------
    # Internal state machine
    # -----------------------------------------------------------------------

    async def _handle_vad_event(self, event: VadEvent) -> None:
        """React to VAD state transitions."""
        if event.type == VadEventType.SPEECH_START:
            if self._state == VoiceLoopState.LISTENING:
                self._state = VoiceLoopState.SPEECH
                self._turn_id += 1
                self._turn_start_time = time.monotonic()
                self._speech_frames.clear()
        elif event.type == VadEventType.SPEECH_END:
            if self._state == VoiceLoopState.SPEECH:
                self._state = VoiceLoopState.TRANSCRIBING
        # SILENCE_START/END are informational for diagnostics

    async def _tick(self) -> AsyncIterator[tuple[bytes, HopMetadata]]:
        """Advance the state machine by one step."""
        if self._state == VoiceLoopState.SPEECH:
            # Accumulate speech frames (pass-through silence while speaking)
            yield await self._make_output_frame(is_speech=True)

        elif self._state == VoiceLoopState.TRANSCRIBING:
            # Run STT on accumulated speech
            async for output in self._run_stt():
                yield output

        elif self._state == VoiceLoopState.GENERATING:
            # Run LLM on transcript
            async for output in self._run_llm():
                yield output

        elif self._state == VoiceLoopState.SPEAKING:
            # Run TTS and stream audio frames
            async for output in self._run_tts():
                yield output

        elif self._state == VoiceLoopState.LISTENING:
            # Output silence while listening
            yield await self._make_output_frame(is_speech=False)

    async def _run_stt(self) -> AsyncIterator[tuple[bytes, HopMetadata]]:
        """Run STT stage with mock latency."""
        if self._turn_start_time is None:
            self._turn_start_time = time.monotonic()

        # Mock VAD latency (time from speech_end to VAD decision)
        if self._vad_latency_s > 0:
            await asyncio.sleep(self._vad_latency_s)
        vad_end_ms = int(self._vad_latency_s * 1000)

        # Mock STT latency
        if self._stt_latency_s > 0:
            await asyncio.sleep(self._stt_latency_s)
        stt_end_ms = vad_end_ms + int(self._stt_latency_s * 1000)

        # Get transcript (use default if no speech frames)
        audio_bytes = b"".join(self._speech_frames) if self._speech_frames else b""
        stt_adapter = self._stt or (await self._get_default_stt())
        async for piece in stt_adapter.transcribe(audio_bytes):
            self._stt_transcript += piece

        # Yield metadata frame marking STT done
        yield _silent_frame(self.FRAME_SAMPLES), HopMetadata(
            turn_id=self._turn_id,
            frame_index=self._frame_index,
            vad_end_ms=vad_end_ms,
            stt_end_ms=stt_end_ms,
            is_mock=self._stt is None,
        )

        self._state = VoiceLoopState.GENERATING

    async def _run_llm(self) -> AsyncIterator[tuple[bytes, HopMetadata]]:
        """Run LLM stage with mock latency."""
        if self._turn_start_time is None:
            self._turn_start_time = time.monotonic()

        # Mock LLM latency (time to first token)
        if self._llm_latency_s > 0:
            await asyncio.sleep(self._llm_latency_s)
        llm_first_token_ms = int(
            (self._vad_latency_s + self._stt_latency_s + self._llm_latency_s) * 1000
        )

        llm_adapter = self._llm or (await self._get_default_llm())
        first_token = True
        async for token in llm_adapter.complete(self._stt_transcript):
            self._llm_tokens.append(token)
            if first_token:
                yield _silent_frame(self.FRAME_SAMPLES), HopMetadata(
                    turn_id=self._turn_id,
                    frame_index=self._frame_index,
                    vad_end_ms=int(self._vad_latency_s * 1000),
                    stt_end_ms=int((self._vad_latency_s + self._stt_latency_s) * 1000),
                    llm_first_token_ms=llm_first_token_ms,
                    is_mock=self._llm is None,
                )
                first_token = False

        self._state = VoiceLoopState.SPEAKING
        self._tts_frame_count = 0

    async def _run_tts(self) -> AsyncIterator[tuple[bytes, HopMetadata]]:
        """Run TTS stage with mock latency, streaming audio frames."""
        if self._turn_start_time is None:
            self._turn_start_time = time.monotonic()

        # Pre-calculated timestamps based on configured latencies
        vad_end_ms = int(self._vad_latency_s * 1000)
        stt_end_ms = int((self._vad_latency_s + self._stt_latency_s) * 1000)
        llm_first_token_ms = int(
            (self._vad_latency_s + self._stt_latency_s + self._llm_latency_s) * 1000
        )
        tts_first_audio_ms = int(
            (
                self._vad_latency_s
                + self._stt_latency_s
                + self._llm_latency_s
                + self._tts_latency_s
            )
            * 1000
        )

        # Mock TTS latency (time to first audio)
        if self._tts_latency_s > 0 and self._tts_frame_count == 0:
            await asyncio.sleep(self._tts_latency_s)

        tts_adapter = self._tts or (await self._get_default_tts())
        reply = "".join(self._llm_tokens)
        first_audio = True

        async for frame in tts_adapter.synthesize(reply):
            if first_audio:
                yield frame, HopMetadata(
                    turn_id=self._turn_id,
                    frame_index=self._frame_index,
                    vad_end_ms=vad_end_ms,
                    stt_end_ms=stt_end_ms,
                    llm_first_token_ms=llm_first_token_ms,
                    tts_first_audio_ms=tts_first_audio_ms,
                    is_mock=self._tts is None,
                )
                first_audio = False
            else:
                yield frame, HopMetadata(
                    turn_id=self._turn_id,
                    frame_index=self._frame_index,
                    is_mock=self._tts is None,
                )
            self._tts_frame_count += 1

        # Turn complete, return to listening
        self._state = VoiceLoopState.LISTENING
        self._stt_transcript = ""
        self._llm_tokens.clear()

    async def _handle_barge_in(self) -> AsyncIterator[tuple[bytes, HopMetadata]]:
        """Handle barge-in: cancel speaking, emit stop event, return to listening."""
        if self._turn_start_time is not None:
            barge_in_stop_ms = int((time.monotonic() - self._turn_start_time) * 1000)
        else:
            barge_in_stop_ms = 0

        yield _silent_frame(self.FRAME_SAMPLES), HopMetadata(
            turn_id=self._turn_id,
            frame_index=self._frame_index,
            barge_in_stop_ms=barge_in_stop_ms,
            is_mock=self._tts is None,
        )

        self._barge_in = False
        self._state = VoiceLoopState.LISTENING
        self._stt_transcript = ""
        self._llm_tokens.clear()
        self._tts_frame_count = 0
        self._speech_frames.clear()

    async def _finalize_turn(self) -> AsyncIterator[tuple[bytes, HopMetadata]]:
        """Flush any incomplete turn at end of stream."""
        # If we have speech but haven't transcribed, run the pipeline
        if self._state in (VoiceLoopState.SPEECH, VoiceLoopState.TRANSCRIBING):
            self._state = VoiceLoopState.TRANSCRIBING
            async for output in self._run_stt():
                yield output
        if self._state == VoiceLoopState.GENERATING:
            async for output in self._run_llm():
                yield output
        if self._state == VoiceLoopState.SPEAKING:
            async for output in self._run_tts():
                yield output

        self._state = VoiceLoopState.LISTENING

    async def _make_output_frame(self, is_speech: bool) -> tuple[bytes, HopMetadata]:
        """Create an output frame with metadata for LISTENING/SPEECH states."""
        frame = (
            _deterministic_pcm_frame(self._turn_id, self._frame_index)
            if is_speech
            else _silent_frame(self.FRAME_SAMPLES)
        )
        return frame, HopMetadata(
            turn_id=self._turn_id,
            frame_index=self._frame_index,
            is_mock=self._stt is None,
        )

    # -----------------------------------------------------------------------
    # Default adapter factories (lazy to avoid circular imports)
    # -----------------------------------------------------------------------

    async def _get_default_stt(self) -> STTAdapter:
        from voice_py.pipeline.stt import MockSTT
        return MockSTT(self._settings)

    async def _get_default_llm(self) -> LLMAdapter:
        from voice_py.pipeline.llm import MockLLM
        return MockLLM(self._settings)

    async def _get_default_tts(self) -> TTSAdapter:
        from voice_py.pipeline.tts import MockTTS
        return MockTTS(self._settings)


# ---------------------------------------------------------------------------
# OfflinePipeline - refactored to delegate to VoiceLoop
# ---------------------------------------------------------------------------

class OfflinePipeline:
    """Deterministic offline pipeline: STT -> LLM -> TTS with mock latencies.

    Refactored to delegate to VoiceLoop for consistency. Kept for backward
    compatibility with existing code.
    """

    def __init__(
        self,
        settings: Settings,
        *,
        stt: STTAdapter | None = None,
        llm: LLMAdapter | None = None,
        tts: TTSAdapter | None = None,
    ) -> None:
        """Build the pipeline; any stage can be swapped for a live adapter."""
        self._settings = settings
        # Use provided adapters or create defaults synchronously
        from voice_py.pipeline.llm import MockLLM
        from voice_py.pipeline.stt import MockSTT
        from voice_py.pipeline.tts import MockTTS

        self._stt: STTAdapter = stt if stt is not None else MockSTT(settings)
        self._llm: LLMAdapter = llm if llm is not None else MockLLM(settings)
        self._tts: TTSAdapter = tts if tts is not None else MockTTS(settings)
        self._voice_loop = VoiceLoop(
            settings,
            vad=EnergyVAD(settings),
            stt=self._stt,
            llm=self._llm,
            tts=self._tts,
        )

    async def run(self, transcript: str = "") -> AsyncIterator[bytes]:
        """Yield 20 ms int16 PCM frames for ``transcript`` (offline, deterministic)."""
        # For backward compat, we accept a transcript string directly and
        # simulate the full pipeline. We feed silence to VAD to trigger the
        # turn, then inject the transcript at STT stage.
        # This is a simplified mode - the full VoiceLoop.run() is the primary API.

        # Create a minimal audio input: one speech frame to trigger VAD, then silence
        speech_frame = _deterministic_pcm_frame(1, 1)
        silence_frame = _silent_frame()

        async def audio_in() -> AsyncIterator[bytes]:
            yield speech_frame  # Trigger speech_start
            # Feed enough silence frames to trigger speech_end
            for _ in range(16):  # 300ms / 20ms = 15 frames, use 16
                yield silence_frame

        # Override the VoiceLoop's STT to return our transcript
        original_stt = self._voice_loop._stt

        class TranscriptSTT:
            def __init__(self, transcript: str, settings: Settings):
                self._transcript = transcript
                self._settings = settings

            async def transcribe(self, audio: bytes) -> AsyncIterator[str]:
                await asyncio.sleep(self._settings.mock_stt_latency_ms / 1000.0)
                yield self._transcript or "vox bench offline smoke check"

        self._voice_loop._stt = TranscriptSTT(transcript, self._settings)

        try:
            async for frame, _meta in self._voice_loop.run(audio_in()):
                yield frame
        finally:
            self._voice_loop._stt = original_stt

    async def run_to_bytes(self, transcript: str = "") -> bytes:
        """Convenience wrapper collecting every frame yielded by :meth:`run`."""
        chunks: list[bytes] = []
        async for frame in self.run(transcript):
            chunks.append(frame)
        return b"".join(chunks)


__all__ = [
    "HopMetadata",
    "VoiceLoop",
    "VoiceLoopState",
    "OfflinePipeline",
    "_deterministic_pcm_frame",
    "_silent_frame",
]

