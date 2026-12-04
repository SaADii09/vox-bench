"""Live Edge-TTS adapter (Microsoft Edge TTS, key-free).

Optional extra: ``pip install edge-tts``. Network-only, no API key required.
Uses ``en-US-AriaNeural`` voice by default (configurable via
``Settings.edge_tts_voice``).

Note: edge-tts is not installed by default. Tests exercise code paths via
MockTransport; live usage requires the extra.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from importlib import import_module
from typing import Protocol

from voice_py.config import DEFAULT_EDGE_TTS_VOICE, Settings
from voice_py.pipeline.tts import FRAME_BYTES


class _EdgeTTSCommunicate(Protocol):
    """Protocol for edge-tts Communicate object."""

    def stream(self) -> AsyncIterator[dict[str, object]]: ...


class _EdgeTTSModule(Protocol):
    """Protocol for edge-tts module."""

    def Communicate(self, text: str, voice: str) -> _EdgeTTSCommunicate: ...


def _get_edge_tts_module() -> _EdgeTTSModule | None:
    """Import edge_tts at runtime to allow test mocking."""
    try:
        return import_module("edge_tts")
    except ImportError:
        return None


class EdgeTTS:
    """Live Edge-TTS adapter - streams PCM frames from Microsoft Edge TTS.

    Requires the ``edge-tts`` package (``pip install edge-tts``). No API key
    needed. Synthesizes text to 24 kHz 16-bit mono PCM in 20 ms frames.
    """

    def __init__(self, settings: Settings | None = None) -> None:
        """Store the resolved voice name and verify edge-tts is available."""
        resolved = settings if settings is not None else Settings()
        self._voice = resolved.edge_tts_voice or DEFAULT_EDGE_TTS_VOICE
        self._edge_tts = _get_edge_tts_module()
        if self._edge_tts is None:
            raise ImportError(
                "edge-tts is not installed. Install the optional extra: "
                'pip install edge-tts'
            )

    async def synthesize(self, text: str) -> AsyncIterator[bytes]:
        """Stream 20 ms int16 PCM frames from Edge-TTS.

        The edge-tts library yields audio chunks of varying sizes. We buffer
        and re-chunk to exactly 20 ms frames (480 samples = 960 bytes).
        """
        if not text.strip():
            return

        edge_tts = self._edge_tts
        # Type assertion: _edge_tts is validated as not None in __init__
        assert edge_tts is not None
        communicate = edge_tts.Communicate(text, self._voice)

        # Buffer for re-chunking to exact frame size
        buffer = bytearray()

        async for chunk in communicate.stream():
            if chunk["type"] != "audio":
                continue
            audio_data = chunk["data"]
            # edge-tts returns bytes for audio data
            buffer.extend(audio_data)  # type: ignore[arg-type]

            # Yield complete frames
            while len(buffer) >= FRAME_BYTES:
                frame = bytes(buffer[:FRAME_BYTES])
                del buffer[:FRAME_BYTES]
                yield frame

        # Pad final partial frame with silence
        if buffer:
            padding = bytes(FRAME_BYTES - len(buffer))
            yield bytes(buffer) + padding

    async def __aenter__(self) -> "EdgeTTS":
        return self

    async def __aexit__(
        self,
        exc_type: type[BaseException] | None,
        exc_val: BaseException | None,
        exc_tb: object | None,
    ) -> None:
        pass  # No persistent resources to clean up


__all__ = ["EdgeTTS"]
