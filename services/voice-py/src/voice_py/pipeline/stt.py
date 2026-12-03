"""Speech-to-text adapters: deterministic offline mock + Groq stub."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator

from voice_py.config import Settings

#: Deterministic transcript emitted by the offline mock (no network, no key).
DETERMINISTIC_TRANSCRIPT = "vox bench offline smoke check"

_LIVE_NOT_IMPLEMENTED = (
    "Groq STT is not implemented in Step 1 - the scaffold runs the offline mock "
    "pipeline. Wire transcribe() to the Groq /audio/transcriptions API in Step 5."
)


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


class GroqSTT:
    """Live Groq STT adapter - only constructed when ``GROQ_API_KEY`` is set."""

    def __init__(self, settings: Settings) -> None:
        if not settings.groq_configured:
            raise ValueError(
                "GROQ_API_KEY is empty - run the offline mock (MOCK_STT_LATENCY_MS) "
                "or set the key to enable live Groq STT."
            )
        self._settings = settings

    async def transcribe(self, audio: bytes) -> AsyncIterator[str]:
        """Stream transcript fragments from Groq (Step 5)."""
        raise NotImplementedError(_LIVE_NOT_IMPLEMENTED)
        yield ""  # pragma: no cover - unreachable, keeps this an async generator


__all__ = ["DETERMINISTIC_TRANSCRIPT", "GroqSTT", "MockSTT"]
