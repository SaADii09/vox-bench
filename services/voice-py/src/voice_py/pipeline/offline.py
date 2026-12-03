"""Deterministic offline pipeline: STT -> LLM -> TTS with mock latencies.

No network calls and no API keys: every stage sleeps for its configured
``MOCK_*_LATENCY_MS`` and emits synthetic data, so the service - and the
benchmark harness - stay 100% reproducible (SPEC.md section 1).
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import TYPE_CHECKING

from voice_py.config import Settings
from voice_py.pipeline.llm import MockLLM
from voice_py.pipeline.stt import MockSTT
from voice_py.pipeline.tts import MockTTS

if TYPE_CHECKING:  # typing only - importing these at runtime would be circular
    from voice_py.pipeline import LLMAdapter, STTAdapter, TTSAdapter


class OfflinePipeline:
    """Runs the deterministic mock stages in order and yields int16 PCM frames."""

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
        self._stt: STTAdapter = stt if stt is not None else MockSTT(settings)
        self._llm: LLMAdapter = llm if llm is not None else MockLLM(settings)
        self._tts: TTSAdapter = tts if tts is not None else MockTTS(settings)

    async def run(self, transcript: str = "") -> AsyncIterator[bytes]:
        """Yield 20 ms int16 PCM frames for ``transcript`` (offline, deterministic)."""
        spoken = ""
        async for piece in self._stt.transcribe(transcript.encode("utf-8")):
            spoken += piece
        reply = ""
        async for token in self._llm.complete(spoken):
            reply += token
        async for frame in self._tts.synthesize(reply):
            yield frame

    async def run_to_bytes(self, transcript: str = "") -> bytes:
        """Convenience wrapper collecting every frame yielded by :meth:`run`."""
        chunks: list[bytes] = []
        async for frame in self.run(transcript):
            chunks.append(frame)
        return b"".join(chunks)


__all__ = ["OfflinePipeline"]
