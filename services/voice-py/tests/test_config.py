"""Config tests: env aliases, defaults, groq_configured."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from voice_py.config import (
    DEFAULT_EDGE_TTS_VOICE,
    DEFAULT_GROQ_LLM_MODEL,
    DEFAULT_GROQ_STT_MODEL,
    Settings,
    VadMode,
)


class TestSettingsDefaults:
    """Default value tests."""

    def test_default_host_port(self) -> None:
        settings = Settings()
        assert settings.host == "0.0.0.0"
        assert settings.port == 8000

    def test_default_vad_mode(self) -> None:
        settings = Settings()
        assert settings.vad_mode == "energy"

    def test_default_energy_threshold(self) -> None:
        settings = Settings()
        assert settings.energy_threshold == 0.02

    def test_default_silence_duration_ms(self) -> None:
        settings = Settings()
        assert settings.silence_duration_ms == 300

    def test_default_mock_latencies(self) -> None:
        settings = Settings()
        assert settings.mock_vad_latency_ms == 50
        assert settings.mock_stt_latency_ms == 100
        assert settings.mock_llm_latency_ms == 200
        assert settings.mock_tts_latency_ms == 150

    def test_default_groq_keys_empty(self) -> None:
        settings = Settings()
        assert settings.groq_api_key == ""
        assert settings.groq_stt_model == ""
        assert settings.groq_llm_model == ""

    def test_default_edge_tts_voice_empty(self) -> None:
        settings = Settings()
        assert settings.edge_tts_voice == ""


class TestSettingsEnvAliases:
    """Environment variable alias tests."""

    def test_vad_mode_alias(self) -> None:
        settings = Settings(VAD_MODE="silero")
        assert settings.vad_mode == "silero"

    def test_energy_threshold_alias(self) -> None:
        settings = Settings(ENERGY_THRESHOLD=0.05)
        assert settings.energy_threshold == 0.05

    def test_silence_duration_ms_alias(self) -> None:
        settings = Settings(SILENCE_DURATION_MS=500)
        assert settings.silence_duration_ms == 500

    def test_mock_latency_aliases(self) -> None:
        settings = Settings(
            MOCK_VAD_LATENCY_MS=10,
            MOCK_STT_LATENCY_MS=20,
            MOCK_LLM_LATENCY_MS=30,
            MOCK_TTS_LATENCY_MS=40,
        )
        assert settings.mock_vad_latency_ms == 10
        assert settings.mock_stt_latency_ms == 20
        assert settings.mock_llm_latency_ms == 30
        assert settings.mock_tts_latency_ms == 40

    def test_groq_api_key_alias(self) -> None:
        settings = Settings(GROQ_API_KEY="test-key")
        assert settings.groq_api_key == "test-key"

    def test_cors_origins_string_splitting(self) -> None:
        settings = Settings(CORS_ORIGINS="http://a.com, http://b.com")
        assert settings.cors_origins == ["http://a.com", "http://b.com"]

    def test_cors_origins_list_passthrough(self) -> None:
        settings = Settings(CORS_ORIGINS=["http://a.com", "http://b.com"])
        assert settings.cors_origins == ["http://a.com", "http://b.com"]


class TestSettingsProperties:
    """Computed property tests."""

    def test_groq_configured_false_when_empty(self) -> None:
        settings = Settings(GROQ_API_KEY="")
        assert settings.groq_configured is False

    def test_groq_configured_true_when_set(self) -> None:
        settings = Settings(GROQ_API_KEY="test-key")
        assert settings.groq_configured is True

    def test_groq_configured_false_when_whitespace(self) -> None:
        settings = Settings(GROQ_API_KEY="   ")
        assert settings.groq_configured is False

    def test_stt_model_fallback(self) -> None:
        settings = Settings(GROQ_STT_MODEL="")
        assert settings.stt_model == DEFAULT_GROQ_STT_MODEL

    def test_stt_model_override(self) -> None:
        settings = Settings(GROQ_STT_MODEL="custom-model")
        assert settings.stt_model == "custom-model"

    def test_llm_model_fallback(self) -> None:
        settings = Settings(GROQ_LLM_MODEL="")
        assert settings.llm_model == DEFAULT_GROQ_LLM_MODEL

    def test_llm_model_override(self) -> None:
        settings = Settings(GROQ_LLM_MODEL="custom-llm")
        assert settings.llm_model == "custom-llm"

    def test_tts_voice_fallback(self) -> None:
        settings = Settings(EDGE_TTS_VOICE="")
        assert settings.tts_voice == DEFAULT_EDGE_TTS_VOICE

    def test_tts_voice_override(self) -> None:
        settings = Settings(EDGE_TTS_VOICE="custom-voice")
        assert settings.tts_voice == "custom-voice"


class TestSettingsValidation:
    """Field validation tests."""

    def test_energy_threshold_bounds(self) -> None:
        with pytest.raises(ValidationError):
            Settings(ENERGY_THRESHOLD=-0.1)
        with pytest.raises(ValidationError):
            Settings(ENERGY_THRESHOLD=1.1)

    def test_port_bounds(self) -> None:
        with pytest.raises(ValidationError):
            Settings(VOICE_PORT=0)
        with pytest.raises(ValidationError):
            Settings(VOICE_PORT=65536)

    def test_silence_duration_non_negative(self) -> None:
        with pytest.raises(ValidationError):
            Settings(SILENCE_DURATION_MS=-1)

    def test_mock_latencies_non_negative(self) -> None:
        with pytest.raises(ValidationError):
            Settings(MOCK_VAD_LATENCY_MS=-1)
        with pytest.raises(ValidationError):
            Settings(MOCK_STT_LATENCY_MS=-1)
        with pytest.raises(ValidationError):
            Settings(MOCK_LLM_LATENCY_MS=-1)
        with pytest.raises(ValidationError):
            Settings(MOCK_TTS_LATENCY_MS=-1)


class TestSettingsConstants:
    """Module-level constant tests."""

    def test_default_groq_stt_model(self) -> None:
        assert DEFAULT_GROQ_STT_MODEL == "whisper-large-v3-turbo"

    def test_default_groq_llm_model(self) -> None:
        assert DEFAULT_GROQ_LLM_MODEL == "llama-3.3-70b-versatile"

    def test_default_edge_tts_voice(self) -> None:
        assert DEFAULT_EDGE_TTS_VOICE == "en-US-AriaNeural"

    def test_vad_mode_type(self) -> None:
        # VadMode is a Literal type - just verify it's importable
        assert VadMode.__args__ == ("energy", "silero")


class TestGetSettingsCache:
    """get_settings() caching test."""

    def test_get_settings_returns_cached_instance(self) -> None:
        from voice_py.config import get_settings

        s1 = get_settings()
        s2 = get_settings()
        assert s1 is s2  # lru_cache returns same instance
