"""Health endpoint tests (Step 1 gate: `python -m pytest -v`)."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient

from voice_py import __version__
from voice_py.config import Settings
from voice_py.main import app as module_app
from voice_py.main import create_app


def test_health_reports_ok(test_settings: Settings) -> None:
    """GET /health returns 200 with status=ok and the running version."""
    with TestClient(create_app(test_settings)) as client:
        response = client.get("/health")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "voice-py"
    assert payload["version"] == __version__


def test_module_level_app_is_a_fastapi_instance() -> None:
    """The module-level `app` (used by uvicorn) is a real FastAPI instance."""
    assert isinstance(module_app, FastAPI)
    assert module_app.version == __version__


def test_stub_routes_are_registered(test_settings: Settings) -> None:
    """The VAD / pipeline WebSocket stubs are mounted under /v1."""
    app = create_app(test_settings)
    # Newer FastAPI versions keep `include_router` mounts as wrapper objects
    # without a `.path` attribute; only real routes carry one.
    paths = {route.path for route in app.routes if hasattr(route, "path")}

    assert "/health" in paths
    assert "/v1/vad/ws" in paths
    assert "/v1/stream/ws" in paths


__all__ = [
    "test_health_reports_ok",
    "test_module_level_app_is_a_fastapi_instance",
    "test_stub_routes_are_registered",
]
