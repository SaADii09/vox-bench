"""Shared VAD contract and event types.

The ``VAD`` ABC, ``VadEvent`` / ``VadEventType`` and the ``AudioFrame`` alias
live in their own module so both detectors can import them without a circular
dependency: ``voice_py.vad`` re-exports the contract for callers, while
``voice_py.vad.silero`` subclasses the ABC directly. Importing this module
stays cheap - the heavy optional ``torch`` extra is only probed when
:class:`voice_py.vad.silero.SileroVAD` is constructed.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import AsyncIterator
from dataclasses import dataclass
from enum import Enum
from typing import Any

from numpy.typing import NDArray

#: A PCM frame: int16 or float samples, mono (1-D) or interleaved (N-D).
AudioFrame = NDArray[Any]


class VadEventType(Enum):
    """VAD state-transition event types emitted by ``EnergyVAD``."""

    SPEECH_START = "speech_start"
    SPEECH_END = "speech_end"
    SILENCE_START = "silence_start"
    SILENCE_END = "silence_end"


@dataclass(frozen=True, slots=True)
class VadEvent:
    """A VAD state transition event with frame index and timestamp."""

    type: VadEventType
    frame_index: int
    timestamp_ms: int


class VAD(ABC):
    """Turn-detector contract: per-chunk activity flags plus a reset hook."""

    # Declared without `async`: the contract is "calling this returns an async
    # iterator", which is what an `async def` generator function satisfies.
    @abstractmethod
    def process(self, chunk: AudioFrame) -> AsyncIterator[bool]:
        """Yield one speech-activity flag (``True`` = speech) per audio chunk."""

    @abstractmethod
    def events(self, chunk: AudioFrame) -> AsyncIterator[VadEvent]:
        """Yield VAD state-transition events for ``chunk`` (may be empty)."""

    @abstractmethod
    def reset(self) -> None:
        """Drop all detector state (new utterance, or a barge-in)."""


__all__ = [
    "AudioFrame",
    "VAD",
    "VadEvent",
    "VadEventType",
]
