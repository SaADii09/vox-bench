"""WebSocket VAD tests: diagnostic speech/silence events."""

from __future__ import annotations

import numpy as np
import pytest
from starlette.testclient import TestClient

from voice_py.config import Settings
from voice_py.main import create_app


def _speech_frame(amplitude: float = 0.1) -> bytes:
    """Generate a speech-like frame (RMS > 0.02)."""
    samples = 480
    t = np.arange(samples) / 24000.0
    wave = amplitude * np.sin(2 * np.pi * 440 * t)
    return (wave * 32767).astype(np.int16).tobytes()


def _silence_frame() -> bytes:
    """Generate a silence frame."""
    return np.zeros(480, dtype=np.int16).tobytes()


class TestWSVAD:
    """WebSocket /v1/vad/ws endpoint tests."""

    @pytest.fixture
    def settings(self) -> Settings:
        return Settings(
            energy_threshold=0.02,
            silence_duration_ms=300,
            vad_mode="energy",
        )

    @pytest.fixture
    def client(self, settings: Settings) -> TestClient:
        return TestClient(create_app(settings))

    def test_vad_ws_ready_message(self, client: TestClient) -> None:
        """VAD connection starts with ready message."""
        with client.websocket_connect("/v1/vad/ws") as ws:
            msg = ws.receive_json()
            assert msg["type"] == "ready"
            assert msg["service"] == "voice-py"
            assert msg["stream"] == "vad"

    def test_vad_ws_emits_speech_start_event(self, client: TestClient) -> None:
        """Speech frame emits speech_start event."""
        speech = _speech_frame()

        with client.websocket_connect("/v1/vad/ws") as ws:
            ws.receive_json()  # ready
            ws.send_bytes(speech)

            msg = ws.receive_json()
            assert msg["type"] == "vad_event"
            assert msg["event"] == "speech_start"
            assert msg["frame_index"] == 1
            assert msg["timestamp_ms"] == 20

    def test_vad_ws_emits_speech_end_and_silence_start(self, client: TestClient) -> None:
        """Speech followed by silence emits speech_end and silence_start."""
        speech = _speech_frame()
        silence = _silence_frame()

        with client.websocket_connect("/v1/vad/ws") as ws:
            ws.receive_json()  # ready
            ws.send_bytes(speech)
            # 1 silence frame to trigger speech_end
            ws.send_bytes(silence)

            events = []
            for _ in range(3):
                msg = ws.receive_json()
                if msg.get("type") == "vad_event":
                    events.append(msg)

            event_types = [e["event"] for e in events]
            assert "speech_start" in event_types
            assert "speech_end" in event_types
            assert "silence_start" in event_types

    def test_vad_ws_emits_silence_end_on_new_speech(self, client: TestClient) -> None:
        """New speech after silence emits silence_end then speech_start."""
        speech = _speech_frame()
        silence = _silence_frame()

        with client.websocket_connect("/v1/vad/ws") as ws:
            ws.receive_json()  # ready
            # Turn 1
            ws.send_bytes(speech)
            for _ in range(16):
                ws.send_bytes(silence)
            # Turn 2
            ws.send_bytes(speech)

            events = []
            # Expect 5 events: speech_start, speech_end, silence_start, silence_end, speech_start
            for _ in range(5):
                msg = ws.receive_json()
                if msg.get("type") == "vad_event":
                    events.append(msg)

            event_types = [e["event"] for e in events]
            assert "silence_end" in event_types
            assert event_types.count("speech_start") == 2

    def test_vad_ws_invalid_frame_length_closes(self, client: TestClient) -> None:
        """Invalid frame length → close with error."""
        short_frame = b"\x00" * 480

        with client.websocket_connect("/v1/vad/ws") as ws:
            ws.receive_json()  # ready
            ws.send_bytes(short_frame)

            close_msg = ws.receive()
            assert close_msg.get("type") == "websocket.close"
            assert close_msg.get("code") == 4000

    def test_vad_ws_text_messages_ignored(self, client: TestClient) -> None:
        """Text messages on VAD websocket are ignored."""
        speech = _speech_frame()

        with client.websocket_connect("/v1/vad/ws") as ws:
            ws.receive_json()  # ready
            ws.send_text("ignored")
            ws.send_bytes(speech)

            msg = ws.receive_json()
            assert msg["type"] == "vad_event"
            assert msg["event"] == "speech_start"
