"""Health probe consumed by the relay, the web app and the benchmark harness."""

from __future__ import annotations

from fastapi import APIRouter

from voice_py import __version__

SERVICE_NAME = "voice-py"

router = APIRouter(tags=["health"])


@router.get("/health")
async def health() -> dict[str, str]:
    """Liveness/readiness probe: 200 with ``status: ok`` while the process is up."""
    return {"status": "ok", "service": SERVICE_NAME, "version": __version__}


__all__ = ["SERVICE_NAME", "health", "router"]
