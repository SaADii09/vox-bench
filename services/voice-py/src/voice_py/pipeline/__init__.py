"""Streaming adapter protocols + the deterministic offline pipeline + VoiceLoop.

Each provider stage (STT / LLM / TTS) is described by a Protocol so the offline
mocks and the live Groq / Edge-TTS clients are interchangeable. The mocks sleep
for the configured ``MOCK_*_LATENCY_MS`` and emit synthetic data, which keeps
the service runnable with zero API keys.

Adapter methods are declared without ``async``: the contract is "calling this
returns an async iterator", which an ``async def`` generator function satisfies.
"""

from __future__ import annotations

from voice_py.pipeline.edge_tts import EdgeTTS
from voice_py.pipeline.groq_llm import GroqLLM
from voice_py.pipeline.groq_stt import GroqSTT
from voice_py.pipeline.llm import MockLLM, get_llm_adapter
from voice_py.pipeline.offline import OfflinePipeline
from voice_py.pipeline.protocols import LLMAdapter, STTAdapter, TTSAdapter
from voice_py.pipeline.stt import MockSTT, get_stt_adapter
from voice_py.pipeline.tts import (
    FRAME_BYTES,
    FRAME_MS,
    FRAME_SAMPLES,
    MOCK_TTS_FRAMES,
    SAMPLE_RATE,
    MockTTS,
    get_tts_adapter,
    silent_frame,
)
from voice_py.pipeline.voice_loop import HopMetadata, VoiceLoop, VoiceLoopState

__all__ = [
    "FRAME_BYTES",
    "FRAME_MS",
    "FRAME_SAMPLES",
    "MOCK_TTS_FRAMES",
    "SAMPLE_RATE",
    "EdgeTTS",
    "GroqLLM",
    "GroqSTT",
    "HopMetadata",
    "LLMAdapter",
    "MockLLM",
    "MockSTT",
    "MockTTS",
    "OfflinePipeline",
    "STTAdapter",
    "TTSAdapter",
    "VoiceLoop",
    "VoiceLoopState",
    "get_stt_adapter",
    "get_llm_adapter",
    "get_tts_adapter",
    "silent_frame",
]
