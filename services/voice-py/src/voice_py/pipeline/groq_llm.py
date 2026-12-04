"""Live Groq LLM adapter (streaming /chat/completions).

Requires ``GROQ_API_KEY`` at construction (ValueError if empty). Uses the
``llama-3.3-70b-versatile`` model by default (configurable via
``Settings.groq_llm_model``).
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator

import httpx

from voice_py.config import Settings

# Groq Chat Completions endpoint
_GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"


class GroqLLM:
    """Live Groq LLM adapter - streaming chat completions via httpx."""

    def __init__(self, settings: Settings) -> None:
        if not settings.groq_configured:
            raise ValueError(
                "GROQ_API_KEY is empty - run the offline mock (MOCK_LLM_LATENCY_MS) "
                "or set the key to enable live Groq LLM."
            )
        self._settings = settings
        self._model = settings.llm_model
        self._client = httpx.AsyncClient(
            timeout=httpx.Timeout(120.0, connect=10.0),
            headers={
                "Authorization": f"Bearer {settings.groq_api_key}",
                "Content-Type": "application/json",
            },
        )

    async def complete(self, prompt: str) -> AsyncIterator[str]:
        """Stream completion tokens from Groq Chat Completions API."""
        payload = {
            "model": self._model,
            "messages": [{"role": "user", "content": prompt}],
            "stream": True,
            "temperature": 0.7,
            "max_tokens": 1024,
        }

        try:
            async with self._client.stream("POST", _GROQ_CHAT_URL, json=payload) as response:
                response.raise_for_status()
                async for line in response.aiter_lines():
                    if not line or not line.startswith("data: "):
                        continue
                    data = line[6:].strip()
                    if data == "[DONE]":
                        break
                    try:
                        chunk = json.loads(data)
                        delta = chunk.get("choices", [{}])[0].get("delta", {})
                        content = delta.get("content")
                        if content:
                            yield content
                    except json.JSONDecodeError:
                        continue
        except httpx.HTTPStatusError as exc:
            raise RuntimeError(
                f"Groq LLM API error: {exc.response.status_code} {exc.response.text}"
            ) from exc
        except httpx.RequestError as exc:
            raise RuntimeError(f"Groq LLM request failed: {exc}") from exc

    async def aclose(self) -> None:
        """Close the underlying HTTP client."""
        await self._client.aclose()

    async def __aenter__(self) -> "GroqLLM":
        return self

    async def __aexit__(
        self,
        exc_type: type[BaseException] | None,
        exc_val: BaseException | None,
        exc_tb: object | None,
    ) -> None:
        await self.aclose()


__all__ = ["GroqLLM"]

