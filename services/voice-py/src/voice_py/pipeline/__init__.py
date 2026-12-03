"""Streaming adapter protocols + the deterministic offline pipeline.

Each provider stage (STT / LLM / TTS) is described by a Protocol so the offline
mocks and the live Groq / Edge-TTS clients are interchangeable. The mocks sleep
for the configured ``MOCK_*_LATENCY_MS`` and emit synthetic data, which keeps
the service runnable with zero API keys.

Adapter methods are declared without ``async``: the contract is "calling this
returns an async iterator", which an ``async def`` generator function satisfies.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Protocol, runtime_checkable

from voice_py.pipeline.llm import GroqLLM, MockLLM
from voice_py.pipeline.offline import OfflinePipeline
from voice_py.pipeline.stt import GroqSTT, MockSTT
from voice_py.pipeline.tts import (
    FRAME_BYTES,
    FRAME_MS,
    FRAME_SAMPLES,
    MOCK_TTS_FRAMES,
    SAMPLE_RATE,
    EdgeTTS,
    MockTTS,
    silent_frame,
)


@runtime_checkable
class STTAdapter(Protocol):
    """Streaming speech-to-text adapter contract."""

    def transcribe(self, audio: bytes) -> AsyncIterator[str]:
        """Yield transcript fragments for a single utterance."""
        ...


@runtime_checkable
class LLMAdapter(Protocol):
    """Streaming LLM adapter contract."""

    def complete(self, prompt: str) -> AsyncIterator[str]:
        """Yield generated tokens for ``prompt``."""
        ...


@runtime_checkable
class TTSAdapter(Protocol):
    """Streaming text-to-speech adapter contract."""

    def synthesize(self, text: str) -> AsyncIterator[bytes]:
        """Yield 20 ms int16 PCM frames for ``text``."""
        ...


__all__ = [
    "FRAME_BYTES",
    "FRAME_MS",
    "FRAME_SAMPLES",
    "MOCK_TTS_FRAMES",
    "SAMPLE_RATE",
    "EdgeTTS",
    "GroqLLM",
    "GroqSTT",
    "LLMAdapter",
    "MockLLM",
    "MockSTT",
    "MockTTS",
    "OfflinePipeline",
    "STTAdapter",
    "TTSAdapter",
    "silent_frame",
]
