"""Live Groq STT adapter (httpx streaming to /audio/transcriptions).

Requires ``GROQ_API_KEY`` at construction (ValueError if empty). Uses the
``whisper-large-v3-turbo`` model by default (configurable via
``Settings.groq_stt_model``).
"""

from __future__ import annotations

from collections.abc import AsyncIterator

import httpx

from voice_py.config import Settings

# Groq STT endpoint
_GROQ_STT_URL = "https://api.groq.com/openai/v1/audio/transcriptions"

# Streaming chunk size for sending audio
_CHUNK_SIZE = 8192


class GroqSTT:
    """Live Groq STT adapter - streaming transcription via httpx."""

    def __init__(self, settings: Settings) -> None:
        if not settings.groq_configured:
            raise ValueError(
                "GROQ_API_KEY is empty - run the offline mock (MOCK_STT_LATENCY_MS) "
                "or set the key to enable live Groq STT."
            )
        self._settings = settings
        self._model = settings.stt_model
        self._client = httpx.AsyncClient(
            timeout=httpx.Timeout(60.0, connect=10.0),
            headers={"Authorization": f"Bearer {settings.groq_api_key}"},
        )

    async def transcribe(self, audio: bytes) -> AsyncIterator[str]:
        """Stream transcript fragments from Groq Whisper API.

        The Groq /audio/transcriptions endpoint doesn't support true streaming,
        so we send the complete audio and yield the single result. This matches
        the adapter contract (async iterator of str fragments).
        """
        if not audio:
            return

        # Prepare multipart form data
        files = {"file": ("audio.raw", audio, "application/octet-stream")}
        data = {
            "model": self._model,
            "response_format": "text",
            "language": "en",
        }

        try:
            response = await self._client.post(_GROQ_STT_URL, files=files, data=data)
            response.raise_for_status()
            text = response.text.strip()
            if text:
                yield text
        except httpx.HTTPStatusError as exc:
            # Re-raise with context
            raise RuntimeError(
                f"Groq STT API error: {exc.response.status_code} {exc.response.text}"
            ) from exc
        except httpx.RequestError as exc:
            raise RuntimeError(f"Groq STT request failed: {exc}") from exc

    async def aclose(self) -> None:
        """Close the underlying HTTP client."""
        await self._client.aclose()

    async def __aenter__(self) -> "GroqSTT":
        return self

    async def __aexit__(
        self,
        exc_type: type[BaseException] | None,
        exc_val: BaseException | None,
        exc_tb: object | None,
    ) -> None:
        await self.aclose()


__all__ = ["GroqSTT"]

