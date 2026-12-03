"""Energy-VAD module alias.

The detector implementation lives in :mod:`voice_py.vad` next to the ``VAD``
contract it implements; this module re-exports it so callers can import from
either ``voice_py.vad`` or ``voice_py.vad.energy``.
"""

from __future__ import annotations

from voice_py.vad import (
    DEFAULT_ENERGY_THRESHOLD,
    DEFAULT_SILENCE_DURATION_MS,
    FRAME_MS,
    SAMPLE_RATE,
    VAD,
    AudioFrame,
    EnergyVAD,
    get_vad,
)

__all__ = [
    "DEFAULT_ENERGY_THRESHOLD",
    "DEFAULT_SILENCE_DURATION_MS",
    "FRAME_MS",
    "SAMPLE_RATE",
    "AudioFrame",
    "EnergyVAD",
    "VAD",
    "get_vad",
]
