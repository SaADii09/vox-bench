"""VAD tests: endpointing timing, reset, Silero guard."""

from __future__ import annotations

import numpy as np
import pytest

from voice_py.config import Settings
from voice_py.vad import EnergyVAD, SileroVAD, VadEventType, get_vad


def _speech_frame(amplitude: float = 0.1) -> np.ndarray:
    """Generate a speech-like frame (RMS > 0.02)."""
    samples = 480
    # Sine wave at ~440 Hz with given amplitude
    t = np.arange(samples) / 24000.0
    wave = amplitude * np.sin(2 * np.pi * 440 * t)
    return (wave * 32767).astype(np.int16)


def _silence_frame() -> np.ndarray:
    """Generate a silence frame (RMS ≈ 0)."""
    return np.zeros(480, dtype=np.int16)


class TestEnergyVAD:
    """EnergyVAD behavior tests."""

    @pytest.fixture
    def vad(self) -> EnergyVAD:
        settings = Settings(
            energy_threshold=0.02,
            silence_duration_ms=300,
        )
        return EnergyVAD(settings)

    @pytest.mark.asyncio
    async def test_speech_start_event(self, vad: EnergyVAD) -> None:
        """First speech frame emits speech_start."""
        frame = _speech_frame()
        events = []
        async for event in vad.events(frame):
            events.append(event)

        assert len(events) == 1
        assert events[0].type == VadEventType.SPEECH_START
        assert events[0].frame_index == 1
        assert events[0].timestamp_ms == 20

    @pytest.mark.asyncio
    async def test_speech_end_event_after_silence(self, vad: EnergyVAD) -> None:
        """Speech followed by 300ms silence emits speech_end and silence_start."""
        # Feed one speech frame
        speech = _speech_frame()
        events = []
        async for event in vad.events(speech):
            events.append(event)

        # Feed 15 silence frames (300ms / 20ms = 15)
        for _ in range(15):
            silence = _silence_frame()
            async for event in vad.events(silence):
                events.append(event)

        # Find speech_end and silence_start
        speech_end_events = [e for e in events if e.type == VadEventType.SPEECH_END]
        silence_start_events = [e for e in events if e.type == VadEventType.SILENCE_START]

        assert len(speech_end_events) == 1
        assert len(silence_start_events) == 1
        assert speech_end_events[0].frame_index == 1
        assert silence_start_events[0].frame_index == 2

    @pytest.mark.asyncio
    async def test_turn_ended_after_silence_duration(self, vad: EnergyVAD) -> None:
        """turn_ended latches after silence_duration_ms of silence."""
        speech = _speech_frame()
        silence = _silence_frame()

        # Start speech
        async for _ in vad.events(speech):
            pass
        assert vad.speaking is True
        assert vad.turn_ended is False

        # Feed 14 silence frames (280ms) - not enough
        for _ in range(14):
            async for _ in vad.events(silence):
                pass
        assert vad.speaking is True
        assert vad.turn_ended is False

        # Feed 1 more silence frame (300ms total) - should end turn
        async for _ in vad.events(silence):
            pass
        assert vad.speaking is False
        assert vad.turn_ended is True

    @pytest.mark.asyncio
    async def test_reset_clears_state(self, vad: EnergyVAD) -> None:
        """reset() clears speaking, turn_ended, and frame_index."""
        speech = _speech_frame()
        silence = _silence_frame()

        # Start speech and end turn
        async for _ in vad.events(speech):
            pass
        for _ in range(15):
            async for _ in vad.events(silence):
                pass

        assert vad.turn_ended is True
        assert vad.frame_index == 16

        # Reset
        vad.reset()
        assert vad.speaking is False
        assert vad.turn_ended is False
        assert vad.frame_index == 0

        # New speech should start fresh
        events = []
        async for event in vad.events(speech):
            events.append(event)
        assert len(events) == 1
        assert events[0].type == VadEventType.SPEECH_START
        assert events[0].frame_index == 1

    @pytest.mark.asyncio
    async def test_process_yields_bool_flag(self, vad: EnergyVAD) -> None:
        """process() yields True for speech, False for silence."""
        speech = _speech_frame()
        silence = _silence_frame()

        flags = []
        async for flag in vad.process(speech):
            flags.append(flag)
        assert flags == [True]

        flags = []
        async for flag in vad.process(silence):
            flags.append(flag)
        assert flags == [False]

    @pytest.mark.asyncio
    async def test_barge_in_scenario(self, vad: EnergyVAD) -> None:
        """Simulate barge-in: speaking -> reset -> new speech_start."""
        speech = _speech_frame()

        # Start speaking
        async for _ in vad.events(speech):
            pass
        assert vad.speaking is True

        # Barge-in: reset mid-speech
        vad.reset()
        assert vad.speaking is False
        assert vad.frame_index == 0

        # New speech after reset
        events = []
        async for event in vad.events(speech):
            events.append(event)
        assert events[0].type == VadEventType.SPEECH_START
        assert events[0].frame_index == 1


class TestSileroVAD:
    """SileroVAD lazy import guard tests."""

    def test_silero_raises_import_error_without_torch(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """SileroVAD raises actionable ImportError when torch not available."""
        # Ensure torch is not importable
        monkeypatch.setitem(__import__("sys").modules, "torch", None)

        settings = Settings(vad_mode="silero")
        with pytest.raises(ImportError) as exc_info:
            SileroVAD(settings)

        assert "silero-vad / torch are not installed" in str(exc_info.value)
        assert 'pip install -e ".[silero]"' in str(exc_info.value)

    def test_get_vad_energy_default(self) -> None:
        """get_vad() returns EnergyVAD by default."""
        settings = Settings(vad_mode="energy")
        vad = get_vad(settings)
        assert isinstance(vad, EnergyVAD)

    def test_get_vad_silero_requires_extra(self, monkeypatch: pytest.MonkeyPatch) -> None:
        """get_vad() with silero mode raises ImportError without extra."""
        monkeypatch.setitem(__import__("sys").modules, "torch", None)

        settings = Settings(vad_mode="silero")
        with pytest.raises(ImportError) as exc_info:
            get_vad(settings)

        assert "VAD_MODE='silero' requires the optional extra" in str(exc_info.value)


class TestVADFrameGeometry:
    """VAD frame geometry constants."""

    def test_frame_ms_constant(self) -> None:
        from voice_py.vad import FRAME_MS
        assert FRAME_MS == 20

    def test_sample_rate_constant(self) -> None:
        from voice_py.vad import SAMPLE_RATE
        assert SAMPLE_RATE == 24000

    def test_frame_bytes(self) -> None:
        """20ms @ 24kHz 16-bit mono = 960 bytes."""
        from voice_py.pipeline.tts import FRAME_BYTES
        assert FRAME_BYTES == 960
