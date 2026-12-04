"""Live adapter tests: MockTransport, key enforcement."""

from __future__ import annotations

import httpx
import pytest

from voice_py.config import Settings
from voice_py.pipeline import get_llm_adapter, get_stt_adapter, get_tts_adapter
from voice_py.pipeline.edge_tts import EdgeTTS
from voice_py.pipeline.groq_llm import GroqLLM
from voice_py.pipeline.groq_stt import GroqSTT


class TestGroqSTT:
    """Groq STT adapter tests."""

    def test_requires_groq_api_key(self) -> None:
        """GroqSTT raises ValueError when GROQ_API_KEY is empty."""
        settings = Settings(groq_api_key="")
        with pytest.raises(ValueError) as exc_info:
            GroqSTT(settings)
        assert "GROQ_API_KEY is empty" in str(exc_info.value)

    @pytest.mark.asyncio
    async def test_mock_transport_returns_transcript(self) -> None:
        """MockTransport simulates successful transcription."""
        settings = Settings(groq_api_key="test-key")

        # Create mock transport that returns a fixed response
        def mock_handler(request: httpx.Request) -> httpx.Response:
            assert request.url.path == "/openai/v1/audio/transcriptions"
            return httpx.Response(200, text="mocked transcript")

        transport = httpx.MockTransport(mock_handler)
        client = httpx.AsyncClient(transport=transport)

        # Monkey-patch the client in GroqSTT
        stt = GroqSTT(settings)
        stt._client = client

        audio = b"fake audio data"
        results = []
        async for text in stt.transcribe(audio):
            results.append(text)

        assert results == ["mocked transcript"]
        await client.aclose()

    @pytest.mark.asyncio
    async def test_mock_transport_handles_http_error(self) -> None:
        """MockTransport simulates API error."""
        settings = Settings(groq_api_key="test-key")

        def mock_handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(401, text="Unauthorized")

        transport = httpx.MockTransport(mock_handler)
        client = httpx.AsyncClient(transport=transport)

        stt = GroqSTT(settings)
        stt._client = client

        audio = b"fake audio data"
        with pytest.raises(RuntimeError) as exc_info:
            async for _ in stt.transcribe(audio):
                pass
        assert "Groq STT API error: 401" in str(exc_info.value)
        await client.aclose()


class TestGroqLLM:
    """Groq LLM adapter tests."""

    def test_requires_groq_api_key(self) -> None:
        """GroqLLM raises ValueError when GROQ_API_KEY is empty."""
        settings = Settings(groq_api_key="")
        with pytest.raises(ValueError) as exc_info:
            GroqLLM(settings)
        assert "GROQ_API_KEY is empty" in str(exc_info.value)

    @pytest.mark.asyncio
    async def test_mock_transport_streams_tokens(self) -> None:
        """MockTransport simulates streaming chat completion."""
        settings = Settings(groq_api_key="test-key")

        # SSE-style streaming response
        sse_response = (
            'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n'
            'data: {"choices":[{"delta":{"content":" world"}}]}\n\n'
            "data: [DONE]\n\n"
        )

        def mock_handler(request: httpx.Request) -> httpx.Response:
            assert request.url.path == "/openai/v1/chat/completions"
            assert request.method == "POST"
            return httpx.Response(
                200, text=sse_response, headers={"Content-Type": "text/event-stream"}
            )

        transport = httpx.MockTransport(mock_handler)
        client = httpx.AsyncClient(transport=transport)

        llm = GroqLLM(settings)
        llm._client = client

        tokens = []
        async for token in llm.complete("test prompt"):
            tokens.append(token)

        assert tokens == ["Hello", " world"]
        await client.aclose()

    @pytest.mark.asyncio
    async def test_mock_transport_handles_http_error(self) -> None:
        """MockTransport simulates API error."""
        settings = Settings(groq_api_key="test-key")

        def mock_handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(429, text="Rate limited")

        transport = httpx.MockTransport(mock_handler)
        client = httpx.AsyncClient(transport=transport)

        llm = GroqLLM(settings)
        llm._client = client

        with pytest.raises(RuntimeError) as exc_info:
            async for _ in llm.complete("test"):
                pass
        assert "Groq LLM API error: 429" in str(exc_info.value)
        await client.aclose()


class TestEdgeTTS:
    """Edge-TTS adapter tests."""

    def test_requires_edge_tts_extra(self, monkeypatch: pytest.MonkeyPatch) -> None:
        """EdgeTTS raises ImportError when edge-tts not installed."""
        monkeypatch.setitem(__import__("sys").modules, "edge_tts", None)

        settings = Settings(edge_tts_voice="en-US-AriaNeural")
        with pytest.raises(ImportError) as exc_info:
            EdgeTTS(settings)
        assert "edge-tts is not installed" in str(exc_info.value)


class TestAdapterSelection:
    """Automatic adapter selection based on keys."""

    def test_get_stt_adapter_returns_mock_when_no_key(self) -> None:
        """get_stt_adapter returns MockSTT when no Groq key."""
        settings = Settings(groq_api_key="")
        adapter = get_stt_adapter(settings)
        assert adapter.__class__.__name__ == "MockSTT"

    def test_get_stt_adapter_returns_live_when_key_present(self) -> None:
        """get_stt_adapter returns GroqSTT when key present."""
        settings = Settings(groq_api_key="test-key")
        adapter = get_stt_adapter(settings)
        assert adapter.__class__.__name__ == "GroqSTT"

    def test_get_llm_adapter_returns_mock_when_no_key(self) -> None:
        """get_llm_adapter returns MockLLM when no Groq key."""
        settings = Settings(groq_api_key="")
        adapter = get_llm_adapter(settings)
        assert adapter.__class__.__name__ == "MockLLM"

    def test_get_llm_adapter_returns_live_when_key_present(self) -> None:
        """get_llm_adapter returns GroqLLM when key present."""
        settings = Settings(groq_api_key="test-key")
        adapter = get_llm_adapter(settings)
        assert adapter.__class__.__name__ == "GroqLLM"

    def test_get_tts_adapter_returns_mock_when_no_voice(self) -> None:
        """get_tts_adapter returns MockTTS when no Edge-TTS voice."""
        settings = Settings(edge_tts_voice="")
        adapter = get_tts_adapter(settings)
        assert adapter.__class__.__name__ == "MockTTS"

    def test_get_tts_adapter_returns_live_when_voice_configured(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """get_tts_adapter returns EdgeTTS when voice configured and extra installed."""
        # Mock edge_tts as available
        import types
        mock_edge_tts = types.ModuleType("edge_tts")
        mock_edge_tts.Communicate = lambda text, voice: MockCommunicate(text, voice)
        monkeypatch.setitem(__import__("sys").modules, "edge_tts", mock_edge_tts)

        settings = Settings(edge_tts_voice="en-US-AriaNeural")
        adapter = get_tts_adapter(settings)
        assert adapter.__class__.__name__ == "EdgeTTS"

    def test_get_tts_adapter_falls_back_to_mock_when_extra_missing(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """get_tts_adapter falls back to MockTTS when edge-tts not installed."""
        monkeypatch.setitem(__import__("sys").modules, "edge_tts", None)

        settings = Settings(edge_tts_voice="en-US-AriaNeural")
        adapter = get_tts_adapter(settings)
        assert adapter.__class__.__name__ == "MockTTS"


class MockCommunicate:
    """Mock edge_tts.Communicate for testing."""

    def __init__(self, text: str, voice: str):
        self.text = text
        self.voice = voice

    async def stream(self):
        # Yield one audio chunk (10 frames worth)
        yield {"type": "audio", "data": b"\x00" * 9600}
