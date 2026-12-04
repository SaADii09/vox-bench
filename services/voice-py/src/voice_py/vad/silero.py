"""Silero VAD adapter (optional extra: ``pip install -e .[silero]``).

``torch`` and ``silero-vad`` are heavy optional dependencies, so they are
imported lazily inside ``__init__``: importing :mod:`voice_py` stays cheap, and
a missing extra raises an actionable :class:`ImportError` instead of an opaque
module error. The neural inference itself lands in Step 5.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Any

from numpy.typing import NDArray

from voice_py.config import Settings
from voice_py.vad.base import VAD

SILERO_HINT = 'pip install -e ".[silero]"'
MISSING_MESSAGE = (
    "silero-vad / torch are not installed. VAD_MODE='silero' needs the optional "
    f"extra: {SILERO_HINT}"
)
STEP5_MESSAGE = (
    "Silero VAD inference lands in Step 5 (VAD_MODE='energy' is the Step 1 default)."
)


class SileroVAD(VAD):
    """Neural VAD backed by Silero; torch is probed on construction only.

    Subclasses the :class:`~voice_py.vad.base.VAD` ABC (process, events,
    reset). The base contract lives in :mod:`voice_py.vad.base`, so importing
    this module stays cheap: ``torch`` is only probed in ``__init__``.
    """

    def __init__(self, settings: Settings | None = None, *, sample_rate: int = 16000) -> None:
        """Store settings and verify the optional extra is importable."""
        self._settings = settings if settings is not None else Settings()
        self._sample_rate = sample_rate
        # torch is a ~1 GB optional extra: probe lazily so `import voice_py` is cheap.
        try:
            import torch  # noqa: F401
        except ImportError as exc:
            raise ImportError(MISSING_MESSAGE) from exc
        self.reset()

    async def process(self, chunk: NDArray[Any]) -> AsyncIterator[bool]:
        """Yield one speech-activity flag per chunk (Step 5 wires the model)."""
        raise NotImplementedError(STEP5_MESSAGE)
        yield False  # pragma: no cover - unreachable, keeps this an async generator

    async def events(self, chunk: NDArray[Any]) -> AsyncIterator[Any]:
        """Yield VAD state-transition events per chunk (Step 5)."""
        raise NotImplementedError(STEP5_MESSAGE)
        yield  # pragma: no cover

    def reset(self) -> None:
        """Drop detector state (new utterance, or a barge-in)."""
        self._speaking = False


__all__ = ["SileroVAD"]
