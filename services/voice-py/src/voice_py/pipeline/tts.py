"""Text-to-speech adapters: deterministic offline silence + Edge-TTS stub.

This module also owns the PCM frame geometry of the VoxBench wire format
(24 kHz / 16-bit / mono / 20 ms), which :mod:`voice_py.pipeline` re-exports as
the package-level contract.
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator

import numpy as np

from voice_py.config import DEFAULT_EDGE_TTS_VOICE, Settings

#: Sample rate of the wire format (Hz).
SAMPLE_RATE = 24000
#: Frame duration (ms) shared with services/relay-rs.
FRAME_MS = 20
#: Samples per frame (480 at 24 kHz).
FRAME_SAMPLES = SAMPLE_RATE * FRAME_MS // 1000
#: Bytes per frame: 480 samples x 2 bytes (little-endian int16) = 960.
FRAME_BYTES = FRAME_SAMPLES * 2

#: Number of 20 ms frames the offline mock emits per synthesis call.
MOCK_TTS_FRAMES = 5

_LIVE_NOT_IMPLEMENTED = (
    "Edge-TTS synthesis is not implemented in Step 1 - the scaffold emits the "
    "offline deterministic silence stream. Wire synthesize() to the edge-tts "
    "client in Step 5."
)


def silent_frame() -> bytes:
    """One 20 ms frame of digital silence as little-endian int16 PCM."""
    return np.zeros(FRAME_SAMPLES, dtype=np.int16).tobytes()


class MockTTS:
    """Offline TTS stand-in: ``MOCK_TTS_FRAMES`` x 20 ms of int16 silence.

    Deterministic by design - the payload never changes the output length, so
    benchmark runs stay reproducible.
    """

    def __init__(self, settings: Settings) -> None:
        self._latency_s = max(settings.mock_tts_latency_ms, 0) / 1000.0

    async def synthesize(self, text: str) -> AsyncIterator[bytes]:
        """Sleep ``MOCK_TTS_LATENCY_MS`` then yield identical silent frames."""
        await asyncio.sleep(self._latency_s)
        for _ in range(MOCK_TTS_FRAMES):
            yield silent_frame()


class EdgeTTS:
    """Live Edge-TTS adapter (key-free) - not implemented in Step 1."""

    def __init__(self, settings: Settings | None = None) -> None:
        """Store the resolved voice name."""
        resolved = settings if settings is not None else Settings()
        self._voice = resolved.edge_tts_voice or DEFAULT_EDGE_TTS_VOICE

    async def synthesize(self, text: str) -> AsyncIterator[bytes]:
        """Stream PCM frames from Edge-TTS (Step 5)."""
        raise NotImplementedError(_LIVE_NOT_IMPLEMENTED)
        yield b""  # pragma: no cover - unreachable, keeps this an async generator


__all__ = [
    "FRAME_BYTES",
    "FRAME_MS",
    "FRAME_SAMPLES",
    "MOCK_TTS_FRAMES",
    "SAMPLE_RATE",
    "EdgeTTS",
    "MockTTS",
    "silent_frame",
]
