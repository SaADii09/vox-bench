"""VoxBench voice pipeline (FastAPI): VAD turn detector + streaming adapters.

The service runs fully offline by design: every provider adapter has a
deterministic mock (see :mod:`voice_py.pipeline`), so the pipeline works with
zero API keys in CI and local tests (SPEC.md section 1).
"""

__version__ = "0.1.0"

__all__ = ["__version__"]
