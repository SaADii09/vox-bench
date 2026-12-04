"""LLM adapters: deterministic offline mock + live Groq LLM."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from typing import TYPE_CHECKING

from voice_py.config import Settings
from voice_py.pipeline.protocols import LLMAdapter

if TYPE_CHECKING:
    from voice_py.pipeline.groq_llm import GroqLLM

#: Deterministic token stream emitted by the offline mock.
DETERMINISTIC_REPLY_TOKENS: tuple[str, ...] = (
    "VoxBench",
    " offline",
    " pipeline",
    " ready",
    ".",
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


def get_llm_adapter(settings: Settings) -> "LLMAdapter":
    """Return the appropriate LLM adapter: live GroqLLM when key present, else MockLLM."""
    if settings.groq_configured:
        from voice_py.pipeline.groq_llm import GroqLLM
        return GroqLLM(settings)
    return MockLLM(settings)


__all__ = ["DETERMINISTIC_REPLY_TOKENS", "GroqLLM", "MockLLM", "get_llm_adapter"]
