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


def _route_paths(app: FastAPI) -> set[str]:
    """Collect every registered route path, across FastAPI versions.

    Older FastAPI flattens `include_router` mounts into `app.routes` with
    their full paths. Newer versions (>= 0.165) keep `_IncludedRouter`
    wrapper objects: the real routes sit on `original_router` with their
    unprefixed path, and the mount prefix lives on `include_context.prefix`.
    This walks both shapes and composes the prefixes back on, so the
    registration assertions below hold on any supported FastAPI.
    """
    paths: set[str] = set()
    seen: set[int] = set()

    def walk(routes: object, prefix: str) -> None:
        for route in routes:  # type: ignore[attr-defined]
            path = getattr(route, "path", None)
            if isinstance(path, str):
                paths.add(prefix + path)
            inner = getattr(route, "original_router", None)
            if inner is not None and id(inner) not in seen:
                seen.add(id(inner))
                context = getattr(route, "include_context", None)
                inner_prefix = prefix + (getattr(context, "prefix", "") or "")
                walk(inner.routes, inner_prefix)

    walk(app.routes, "")
    return paths


def test_stub_routes_are_registered(test_settings: Settings) -> None:
    """The VAD / pipeline WebSocket stubs are mounted under /v1."""
    app = create_app(test_settings)
    paths = _route_paths(app)

    assert "/health" in paths
    assert "/v1/vad/ws" in paths
    assert "/v1/stream/ws" in paths


__all__ = [
    "test_health_reports_ok",
    "test_module_level_app_is_a_fastapi_instance",
    "test_stub_routes_are_registered",
]
