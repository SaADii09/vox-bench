"""Text-to-speech adapters: deterministic offline silence + live Edge-TTS.

This module also owns the PCM frame geometry of the VoxBench wire format
(24 kHz / 16-bit / mono / 20 ms), which :mod:`voice_py.pipeline` re-exports as
the package-level contract.
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from typing import TYPE_CHECKING

import numpy as np

from voice_py.config import Settings
from voice_py.pipeline.protocols import TTSAdapter

if TYPE_CHECKING:
    from voice_py.pipeline.edge_tts import EdgeTTS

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


def get_tts_adapter(settings: Settings) -> "TTSAdapter":
    """Return the appropriate TTS adapter: live EdgeTTS when voice configured, else MockTTS.

    Note: EdgeTTS requires the optional ``edge-tts`` extra. If the extra is not
    installed, falls back to MockTTS.
    """
    if settings.edge_tts_voice:
        try:
            from voice_py.pipeline.edge_tts import EdgeTTS
            return EdgeTTS(settings)
        except ImportError:
            pass
    return MockTTS(settings)


__all__ = [
    "FRAME_BYTES",
    "FRAME_MS",
    "FRAME_SAMPLES",
    "MOCK_TTS_FRAMES",
    "SAMPLE_RATE",
    "EdgeTTS",
    "MockTTS",
    "get_tts_adapter",
    "silent_frame",
]
