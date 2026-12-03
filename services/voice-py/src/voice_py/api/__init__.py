"""HTTP + WebSocket API surface of the voice-py service."""

from __future__ import annotations

from voice_py.api.health import router as health_router
from voice_py.api.stream import router as stream_router
from voice_py.api.vad import router as vad_router

__all__ = ["health_router", "stream_router", "vad_router"]
