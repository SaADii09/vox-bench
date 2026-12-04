"""Speech-to-text adapters: deterministic offline mock + live Groq STT."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from typing import TYPE_CHECKING

from voice_py.config import Settings
from voice_py.pipeline.protocols import STTAdapter

if TYPE_CHECKING:
    from voice_py.pipeline.groq_stt import GroqSTT

#: Deterministic transcript emitted by the offline mock (no network, no key).
DETERMINISTIC_TRANSCRIPT = "vox bench offline smoke check"


class MockSTT:
    """Offline STT stand-in: echoes the payload text, else the canned transcript.

    Deterministic by design - the same payload always yields the same text, so
    benchmark runs stay reproducible.
    """

    def __init__(self, settings: Settings) -> None:
        self._latency_s = max(settings.mock_stt_latency_ms, 0) / 1000.0

    async def transcribe(self, audio: bytes) -> AsyncIterator[str]:
        """Sleep ``MOCK_STT_LATENCY_MS`` then yield the transcript."""
        await asyncio.sleep(self._latency_s)
        text = audio.decode("utf-8", errors="replace").strip()
        yield text if text else DETERMINISTIC_TRANSCRIPT


def get_stt_adapter(settings: Settings) -> "STTAdapter":
    """Return the appropriate STT adapter: live GroqSTT when key present, else MockSTT."""
    if settings.groq_configured:
        from voice_py.pipeline.groq_stt import GroqSTT
        return GroqSTT(settings)
    return MockSTT(settings)


__all__ = ["DETERMINISTIC_TRANSCRIPT", "GroqSTT", "MockSTT", "get_stt_adapter"]
