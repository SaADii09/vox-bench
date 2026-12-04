"""Streaming WebSocket route (``/v1/stream/ws``).

Binary 20 ms frames (960 bytes) in → VoiceLoop → binary PCM + JSON hop-metadata
text frames out. Control text message ``{"barge_in": true}`` honored. Invalid
frame length → close with error.
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from voice_py.config import Settings, get_settings
from voice_py.pipeline import VoiceLoop

router = APIRouter(tags=["stream"])

READY_PAYLOAD = {"type": "ready", "service": "voice-py", "stream": "pipeline"}
FRAME_BYTES = 960  # 24kHz * 20ms * 2bytes = 960


async def _audio_iterator(websocket: WebSocket) -> AsyncIterator[bytes]:
    """Yield binary frames from websocket, handling control messages."""
    while True:
        message = await websocket.receive()
        if "bytes" in message:
            frame = message["bytes"]
            if len(frame) != FRAME_BYTES:
                await websocket.close(
                    code=4000,
                    reason=f"Invalid frame length: {len(frame)} bytes, expected {FRAME_BYTES}",
                )
                return
            yield frame
        elif "text" in message:
            try:
                control = json.loads(message["text"])
                if control.get("barge_in") is True:
                    # Signal barge-in via a special sentinel
                    yield b"__BARGE_IN__"
            except json.JSONDecodeError:
                # Ignore invalid JSON control messages
                pass


async def _single_frame_iterator(frame: bytes) -> AsyncIterator[bytes]:
    """Yield a single frame as an async iterator."""
    yield frame


async def _frame_generator(websocket: WebSocket, voice_loop: VoiceLoop) -> AsyncIterator[bytes]:
    """Yield audio frames from websocket, handling control messages inline."""
    async for frame in _audio_iterator(websocket):
        if frame == b"__BARGE_IN__":
            voice_loop.inject_barge_in()
            continue
        yield frame


@router.websocket("/ws")
async def stream_ws(websocket: WebSocket) -> None:
    """Streaming voice pipeline WebSocket endpoint."""
    settings: Settings = (
        websocket.app.state.settings
        if hasattr(websocket.app.state, "settings")
        else get_settings()
    )
    await websocket.accept()
    await websocket.send_json(READY_PAYLOAD)

    voice_loop = VoiceLoop(settings)

    try:
        async for pcm_frame, metadata in voice_loop.run(
            _frame_generator(websocket, voice_loop)
        ):
            # Send binary PCM frame
            await websocket.send_bytes(pcm_frame)
            # Send metadata as JSON text frame
            await websocket.send_json(
                {
                    "type": "hop_metadata",
                    "turn_id": metadata.turn_id,
                    "frame_index": metadata.frame_index,
                    "vad_end_ms": metadata.vad_end_ms,
                    "stt_end_ms": metadata.stt_end_ms,
                    "llm_first_token_ms": metadata.llm_first_token_ms,
                    "tts_first_audio_ms": metadata.tts_first_audio_ms,
                    "barge_in_stop_ms": metadata.barge_in_stop_ms,
                    "is_mock": metadata.is_mock,
                }
            )
    except (WebSocketDisconnect, RuntimeError):
        # Starlette raises WebSocketDisconnect on a disconnect frame and
        # RuntimeError once such a frame has already been consumed.
        return


__all__ = ["READY_PAYLOAD", "router", "stream_ws"]
