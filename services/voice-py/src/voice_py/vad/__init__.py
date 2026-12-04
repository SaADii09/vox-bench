"""Voice-activity detection (turn detection) for the voice pipeline.

``EnergyVAD`` is a pure-NumPy RMS gate and the default detector (no model
weights, no ``torch``). :func:`get_vad` selects the detector from ``VAD_MODE``;
``silero`` requires the optional extra and is imported lazily so the default
install never pays for torch. The ``VAD`` contract and ``VadEvent`` types live
in :mod:`voice_py.vad.base` and are re-exported here.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Any

import numpy as np
from numpy.typing import NDArray

from voice_py.config import Settings
from voice_py.vad.base import VAD, AudioFrame, VadEvent, VadEventType
from voice_py.vad.silero import SileroVAD

#: 24 kHz / 16-bit / mono PCM in 20 ms frames - the VoxBench wire format.
SAMPLE_RATE = 24000
FRAME_MS = 20

DEFAULT_ENERGY_THRESHOLD = 0.02
DEFAULT_SILENCE_DURATION_MS = 300

_INT16_SCALE = 32768.0

SILERO_EXTRA_HINT = 'pip install -e ".[silero]"'


class EnergyVAD(VAD):
    """RMS energy VAD: a frame is speech when its RMS exceeds ``threshold``.

    Pure NumPy - no model download, no ``torch`` - and fully deterministic.
    Emits ``VadEvent`` for each state transition: speech_start, speech_end,
    silence_start, silence_end.
    """

    def __init__(
        self,
        settings: Settings | None = None,
        *,
        threshold: float | None = None,
        silence_duration_ms: int | None = None,
        frame_ms: int = FRAME_MS,
    ) -> None:
        """Build the detector; explicit keyword arguments win over ``settings``."""
        resolved = settings if settings is not None else Settings()
        self._threshold = threshold if threshold is not None else resolved.energy_threshold
        self._silence_duration_ms = (
            silence_duration_ms
            if silence_duration_ms is not None
            else resolved.silence_duration_ms
        )
        self._frame_ms = frame_ms
        if self._threshold <= 0.0:
            raise ValueError("energy_threshold must be > 0")
        if frame_ms <= 0:
            raise ValueError("frame_ms must be > 0")
        self._silence_frames = max(1, round(self._silence_duration_ms / frame_ms))
        self.reset()

    # -- introspection -------------------------------------------------------
    @property
    def threshold(self) -> float:
        """RMS gate above which a frame counts as speech."""
        return self._threshold

    @property
    def frame_ms(self) -> int:
        """Expected frame duration in milliseconds."""
        return self._frame_ms

    @property
    def silence_frames(self) -> int:
        """Consecutive silent frames that close a turn."""
        return self._silence_frames

    @property
    def speaking(self) -> bool:
        """True while a turn is open."""
        return self._speaking

    @property
    def turn_ended(self) -> bool:
        """Latched once the silence window closed the current turn."""
        return self._turn_ended

    @property
    def frame_index(self) -> int:
        """Number of frames processed since last reset."""
        return self._frame_index

    # -- detection -----------------------------------------------------------
    def is_speech(self, chunk: AudioFrame) -> bool:
        """True when the frame RMS (normalised to ``[-1, 1]``) is over threshold."""
        samples = _to_float_samples(chunk)
        if samples.size == 0:
            return False
        rms = float(np.sqrt(np.mean(np.square(samples))))
        return rms > self._threshold

    async def process(self, chunk: AudioFrame) -> AsyncIterator[bool]:
        """Update turn state for ``chunk`` and yield its activity flag.

        ``turn_ended`` latches once ``silence_duration_ms`` of continuous silence
        has passed since the last speech frame, and clears on new speech or
        :meth:`reset`.
        """
        speech = self.is_speech(chunk)

        # Track frame index for event timestamps
        self._frame_index += 1

        if speech:
            self._silence_run = 0
            self._speaking = True
            self._turn_ended = False
        else:
            self._silence_run += 1
            if self._speaking and self._silence_run >= self._silence_frames:
                self._speaking = False
                self._turn_ended = True

        yield speech

    async def events(self, chunk: AudioFrame) -> AsyncIterator[VadEvent]:
        """Yield VAD state-transition events for ``chunk``.

        Events are emitted for speech_start, speech_end, silence_start, silence_end
        transitions. Multiple events may be yielded for a single frame.
        """
        speech = self.is_speech(chunk)

        self._frame_index += 1
        current_time_ms = self._frame_index * self._frame_ms

        if speech:
            # Was silence, now speech -> speech_start
            if not self._speaking and self._silence_run > 0:
                yield VadEvent(
                    VadEventType.SILENCE_END,
                    self._frame_index - 1,
                    current_time_ms - self._frame_ms,
                )
            if not self._speaking:
                yield VadEvent(VadEventType.SPEECH_START, self._frame_index, current_time_ms)
            self._silence_run = 0
            self._speaking = True
            self._turn_ended = False
        else:
            # Was speech, now silence -> silence_start
            if self._speaking and self._silence_run == 0:
                yield VadEvent(
                    VadEventType.SPEECH_END,
                    self._frame_index - 1,
                    current_time_ms - self._frame_ms,
                )
                yield VadEvent(VadEventType.SILENCE_START, self._frame_index, current_time_ms)
            self._silence_run += 1
            if self._speaking and self._silence_run >= self._silence_frames:
                self._speaking = False
                self._turn_ended = True

    def reset(self) -> None:
        """Clear turn state (a barge-in starts a fresh turn)."""
        self._silence_run = 0
        self._speaking = False
        self._turn_ended = False
        self._frame_index: int = 0


def get_vad(settings: Settings | None = None) -> VAD:
    """Build the detector selected by ``VAD_MODE`` (default ``"energy"``)."""
    resolved = settings if settings is not None else Settings()
    if resolved.vad_mode == "silero":
        # Lazy import: torch is a ~1 GB optional extra and must stay off the
        # default import path.
        from voice_py.vad.silero import SileroVAD

        try:
            return SileroVAD(resolved)
        except ImportError as exc:
            raise ImportError(
                f"VAD_MODE='silero' requires the optional extra ({SILERO_EXTRA_HINT}); "
                "torch + silero-vad are not installed."
            ) from exc
    return EnergyVAD(resolved)


def _to_float_samples(chunk: AudioFrame) -> NDArray[np.float64]:
    """Flatten int16 or float PCM into float64 samples in ``[-1, 1]``."""
    raw: NDArray[Any] = np.asarray(chunk)
    flat = raw.reshape(-1)
    if bool(np.issubdtype(flat.dtype, np.integer)):
        scaled: NDArray[np.float64] = flat.astype(np.float64) / _INT16_SCALE
    else:
        scaled = flat.astype(np.float64)
    return np.clip(scaled, -1.0, 1.0)


__all__ = [
    "DEFAULT_ENERGY_THRESHOLD",
    "DEFAULT_SILENCE_DURATION_MS",
    "FRAME_MS",
    "SAMPLE_RATE",
    "AudioFrame",
    "EnergyVAD",
    "SileroVAD",
    "VAD",
    "VadEvent",
    "VadEventType",
    "get_vad",
]
