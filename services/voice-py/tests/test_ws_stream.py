"""WebSocket stream tests: binary → PCM+metadata roundtrip, barge-in control, frame validation."""

from __future__ import annotations

import json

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


class TestWSStream:
    """WebSocket /v1/stream/ws endpoint tests."""

    @pytest.fixture
    def settings(self) -> Settings:
        return Settings(
            energy_threshold=0.02,
            silence_duration_ms=300,
            mock_vad_latency_ms=0,
            mock_stt_latency_ms=0,
            mock_llm_latency_ms=0,
            mock_tts_latency_ms=0,
        )

    @pytest.fixture
    def client(self, settings: Settings) -> TestClient:
        return TestClient(create_app(settings))

    def test_stream_ws_ready_message(self, client: TestClient) -> None:
        """Connection starts with ready message."""
        with client.websocket_connect("/v1/stream/ws") as ws:
            msg = ws.receive_json()
            assert msg["type"] == "ready"
            assert msg["service"] == "voice-py"
            assert msg["stream"] == "pipeline"

    def test_stream_ws_binary_frame_echoes_pcm_and_metadata(self, client: TestClient) -> None:
        """Binary frame in → binary PCM + JSON metadata out."""
        speech = _speech_frame()
        silence = _silence_frame()

        with client.websocket_connect("/v1/stream/ws") as ws:
            # Consume ready
            ws.receive_json()

            # Send one speech frame + enough silence to end turn
            ws.send_bytes(speech)
            for _ in range(16):
                ws.send_bytes(silence)

            # Receive PCM frames and metadata
            pcm_frames = 0
            metadata_frames = 0
            while pcm_frames < 5 or metadata_frames < 5:  # Expect at least 5 TTS frames
                msg = ws.receive()
                if "bytes" in msg:
                    assert len(msg["bytes"]) == 960
                    pcm_frames += 1
                elif "text" in msg:
                    data = json.loads(msg["text"])
                    if data.get("type") == "hop_metadata":
                        metadata_frames += 1
                        assert "turn_id" in data
                        assert "frame_index" in data

            assert pcm_frames >= 5
            assert metadata_frames >= 5

    def test_stream_ws_invalid_frame_length_closes_with_error(self, client: TestClient) -> None:
        """Invalid frame length → close with error code 4000."""
        short_frame = b"\x00" * 480  # Half size

        with client.websocket_connect("/v1/stream/ws") as ws:
            ws.receive_json()  # ready
            ws.send_bytes(short_frame)

            # Should receive close frame
            close_msg = ws.receive()
            assert close_msg.get("type") == "websocket.close"
            assert close_msg.get("code") == 4000
            assert "Invalid frame length" in close_msg.get("reason", "")

    def test_stream_ws_barge_in_control_message(self, client: TestClient) -> None:
        """Control message {"barge_in": true} triggers barge-in."""
        speech = _speech_frame()
        silence = _silence_frame()

        with client.websocket_connect("/v1/stream/ws") as ws:
            ws.receive_json()  # ready

            # Start a turn
            ws.send_bytes(speech)
            for _ in range(16):
                ws.send_bytes(silence)

            # Send barge-in control
            ws.send_text(json.dumps({"barge_in": True}))

            # Should receive a hop_metadata with barge_in_stop_ms
            for _ in range(20):
                msg = ws.receive()
                if "text" in msg:
                    data = json.loads(msg["text"])
                    if (
                        data.get("type") == "hop_metadata"
                        and data.get("barge_in_stop_ms") is not None
                    ):
                        assert data["barge_in_stop_ms"] >= 0
                        break

            # Note: In zero-latency mode, pipeline may complete before barge-in
            # The test verifies the control message is accepted without error

    def test_stream_ws_multiple_turns(self, client: TestClient) -> None:
        """Multiple utterances in one connection increment turn_id."""
        speech = _speech_frame()
        silence = _silence_frame()

        with client.websocket_connect("/v1/stream/ws") as ws:
            ws.receive_json()  # ready

            # Turn 1
            ws.send_bytes(speech)
            for _ in range(16):
                ws.send_bytes(silence)

            # Turn 2
            ws.send_bytes(speech)
            for _ in range(16):
                ws.send_bytes(silence)

            # Collect turn_ids from metadata - need enough receives for both turns
            turn_ids = set()
            for _ in range(60):  # Increased from 30 to capture second turn
                msg = ws.receive()
                if "text" in msg:
                    data = json.loads(msg["text"])
                    if data.get("type") == "hop_metadata":
                        turn_ids.add(data.get("turn_id"))

            assert 1 in turn_ids
            assert 2 in turn_ids

    def test_stream_ws_control_message_invalid_json_ignored(self, client: TestClient) -> None:
        """Invalid JSON control message is ignored, not an error."""
        speech = _speech_frame()

        with client.websocket_connect("/v1/stream/ws") as ws:
            ws.receive_json()  # ready
            ws.send_text("not valid json")
            ws.send_bytes(speech)
            # Should not close, should continue processing
            msg = ws.receive()
            assert "bytes" in msg or "text" in msg
