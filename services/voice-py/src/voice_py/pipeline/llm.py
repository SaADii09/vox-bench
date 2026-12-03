"""LLM adapters: deterministic offline mock + Groq stub."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator

from voice_py.config import Settings

#: Deterministic token stream emitted by the offline mock.
DETERMINISTIC_REPLY_TOKENS: tuple[str, ...] = (
    "VoxBench",
    " offline",
    " pipeline",
    " ready",
    ".",
)

_LIVE_NOT_IMPLEMENTED = (
    "Groq chat completions are not implemented in Step 1 - the scaffold runs the "
    "offline mock pipeline. Wire complete() to the Groq /chat/completions "
    "streaming API in Step 5."
)


class MockLLM:
    """Offline LLM stand-in: a fixed token stream after ``MOCK_LLM_LATENCY_MS``."""

    def __init__(self, settings: Settings) -> None:
        self._latency_s = max(settings.mock_llm_latency_ms, 0) / 1000.0

    async def complete(self, prompt: str) -> AsyncIterator[str]:
        """Sleep ``MOCK_LLM_LATENCY_MS`` then yield the deterministic tokens.

        ``prompt`` is accepted for adapter-contract symmetry; the mock output is
        independent of it so benchmark runs stay reproducible.
        """
        await asyncio.sleep(self._latency_s)
        for token in DETERMINISTIC_REPLY_TOKENS:
            yield token


class GroqLLM:
    """Live Groq LLM adapter - only constructed when ``GROQ_API_KEY`` is set."""

    def __init__(self, settings: Settings) -> None:
        if not settings.groq_configured:
            raise ValueError(
                "GROQ_API_KEY is empty - run the offline mock (MOCK_LLM_LATENCY_MS) "
                "or set the key to enable live Groq LLM."
            )
        self._settings = settings

    async def complete(self, prompt: str) -> AsyncIterator[str]:
        """Stream completion tokens from Groq (Step 5)."""
        raise NotImplementedError(_LIVE_NOT_IMPLEMENTED)
        yield ""  # pragma: no cover - unreachable, keeps this an async generator


__all__ = ["DETERMINISTIC_REPLY_TOKENS", "GroqLLM", "MockLLM"]
