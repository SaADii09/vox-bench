"""Shared pytest fixtures for voice-py."""

from __future__ import annotations

import pytest

from voice_py.config import Settings


@pytest.fixture
def test_settings() -> Settings:
    """Deterministic, zero-latency settings used by the offline pipeline tests."""
    return Settings(
        host="127.0.0.1",
        port=8000,
        vad_mode="energy",
        energy_threshold=0.02,
        silence_duration_ms=300,
        mock_vad_latency_ms=0,
        mock_stt_latency_ms=0,
        mock_llm_latency_ms=0,
        mock_tts_latency_ms=0,
    )


@pytest.fixture
def fast_settings() -> Settings:
    """Settings with small non-zero latencies for timing tests."""
    return Settings(
        host="127.0.0.1",
        port=8000,
        vad_mode="energy",
        energy_threshold=0.02,
        silence_duration_ms=300,
        mock_vad_latency_ms=1,
        mock_stt_latency_ms=1,
        mock_llm_latency_ms=1,
        mock_tts_latency_ms=1,
    )


__all__ = ["test_settings", "fast_settings"]
