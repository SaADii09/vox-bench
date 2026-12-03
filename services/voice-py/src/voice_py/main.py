"""FastAPI application factory + uvicorn entrypoint for voice-py."""

from __future__ import annotations

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from voice_py import __version__
from voice_py.api.health import router as health_router
from voice_py.api.stream import router as stream_router
from voice_py.api.vad import router as vad_router
from voice_py.config import Settings, get_settings

SERVICE_NAME = "voice-py"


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
