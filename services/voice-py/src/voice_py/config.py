"""Runtime configuration for the voice-py FastAPI service.

Every setting is bound to an explicit environment variable (``VOICE_HOST``,
``VAD_MODE``, ``ENERGY_THRESHOLD``, ``MOCK_*`` ...) so the values line up
one-to-one with the root ``.env.example`` template. The service reads
``services/voice-py/.env`` when present; every field has a safe default so the
app also boots with no configuration at all (offline mock mode).
"""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

#: ``"energy"`` = pure-NumPy RMS gate (default, no extra dependencies).
#: ``"silero"`` = neural VAD, requires ``pip install -e .[silero]`` (torch).
VadMode = Literal["energy", "silero"]

#: Fallbacks used when the matching env var is left empty.
DEFAULT_GROQ_STT_MODEL = "whisper-large-v3-turbo"
DEFAULT_GROQ_LLM_MODEL = "llama-3.3-70b-versatile"
DEFAULT_EDGE_TTS_VOICE = "en-US-AriaNeural"


class Settings(BaseSettings):
    """Env-driven voice-py settings (offline-mock friendly by construction)."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    # --- Server -------------------------------------------------------------
    host: str = Field(default="0.0.0.0", alias="VOICE_HOST")
    port: int = Field(default=8000, ge=1, le=65535, alias="VOICE_PORT")
    cors_origins: list[str] = Field(default_factory=lambda: ["*"], alias="CORS_ORIGINS")

    # --- Voice activity detection -------------------------------------------
    vad_mode: VadMode = Field(default="energy", alias="VAD_MODE")
    energy_threshold: float = Field(default=0.02, ge=0.0, le=1.0, alias="ENERGY_THRESHOLD")
    silence_duration_ms: int = Field(default=300, ge=0, alias="SILENCE_DURATION_MS")

    # --- Live providers (empty key/voice => offline mock) --------------------
    groq_api_key: str = Field(default="", alias="GROQ_API_KEY")
    groq_stt_model: str = Field(default="", alias="GROQ_STT_MODEL")
    groq_llm_model: str = Field(default="", alias="GROQ_LLM_MODEL")
    edge_tts_voice: str = Field(default="", alias="EDGE_TTS_VOICE")

    # --- Deterministic offline-mock per-stage latencies (milliseconds) ---------
    mock_vad_latency_ms: int = Field(default=50, ge=0, alias="MOCK_VAD_LATENCY_MS")
    mock_stt_latency_ms: int = Field(default=100, ge=0, alias="MOCK_STT_LATENCY_MS")
    mock_llm_latency_ms: int = Field(default=200, ge=0, alias="MOCK_LLM_LATENCY_MS")
    mock_tts_latency_ms: int = Field(default=150, ge=0, alias="MOCK_TTS_LATENCY_MS")

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_cors_origins(cls, value: object) -> object:
        """Accept ``CORS_ORIGINS`` as a comma-separated string or a list."""
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @property
    def groq_configured(self) -> bool:
        """True when a Groq key is present (live mode), else offline mock mode."""
        return bool(self.groq_api_key.strip())

    @property
    def stt_model(self) -> str:
        """Groq STT model, falling back to the recommended default when unset."""
        return self.groq_stt_model or DEFAULT_GROQ_STT_MODEL

    @property
    def llm_model(self) -> str:
        """Groq LLM model, falling back to the recommended default when unset."""
        return self.groq_llm_model or DEFAULT_GROQ_LLM_MODEL

    @property
    def tts_voice(self) -> str:
        """Edge-TTS voice, falling back to the recommended default when unset."""
        return self.edge_tts_voice or DEFAULT_EDGE_TTS_VOICE


@lru_cache
def get_settings() -> Settings:
    """Return the process-wide cached settings snapshot."""
    return Settings()


__all__ = [
    "DEFAULT_EDGE_TTS_VOICE",
    "DEFAULT_GROQ_LLM_MODEL",
    "DEFAULT_GROQ_STT_MODEL",
    "Settings",
    "VadMode",
    "get_settings",
]
