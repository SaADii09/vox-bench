"""FastAPI application factory + uvicorn entrypoint for voice-py."""

from __future__ import annotations

import inspect
from typing import Any

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from voice_py import __version__
from voice_py.api.health import router as health_router
from voice_py.api.stream import router as stream_router
from voice_py.api.vad import router as vad_router
from voice_py.config import Settings, get_settings

SERVICE_NAME = "voice-py"


def _telemetry_kwargs() -> dict[str, Any]:
    """Disable FastAPI's built-in OpenTelemetry middleware when supported.

    FastAPI >= 0.165 ships a telemetry ASGI middleware whose logs path calls
    ``opentelemetry._logs.get_logger`` with the pre-1.46 signature (3 positional
    args). With opentelemetry-api >= 1.46 -- itself a floating dependency of
    FastAPI 0.165 -- that call raises ``TypeError`` on EVERY HTTP/WebSocket
    request (13 of 88 tests crashed in CI run 47396126089 on exactly that
    combination). We never export OTel telemetry, so the middleware is disabled
    at the source instead of pinning a moving transitive dependency. The
    ``telemetry`` kwarg only exists on FastAPI versions that ship the
    middleware, so older FastAPI (e.g. 0.115) gets no extra kwargs.
    """
    if "telemetry" in inspect.signature(FastAPI.__init__).parameters:
        return {"telemetry": {"tracing": False, "metrics": False, "logs": False}}
    return {}


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the app: ``/health`` plus the stub VAD / pipeline WebSockets."""
    resolved = settings if settings is not None else get_settings()
    app = FastAPI(
        title=SERVICE_NAME,
        version=__version__,
        description=(
            "VoxBench voice pipeline - VAD turn detector and streaming STT/LLM/TTS "
            "adapters (deterministic offline mock when no API keys are set)."
        ),
        **_telemetry_kwargs(),
    )
    app.state.settings = resolved
    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved.cors_origins,
        allow_credentials="*" not in resolved.cors_origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(health_router)
    app.include_router(vad_router, prefix="/v1/vad")
    app.include_router(stream_router, prefix="/v1/stream")
    return app


app = create_app()


def main() -> None:
    """Blocking uvicorn entrypoint: ``python -m voice_py.main``."""
    settings = get_settings()
    uvicorn.run(app, host=settings.host, port=settings.port, log_level="info")


if __name__ == "__main__":
    main()


__all__ = ["SERVICE_NAME", "app", "create_app", "main"]
