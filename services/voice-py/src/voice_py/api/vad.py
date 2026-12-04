"""VAD WebSocket route (``/v1/vad/ws``).

Diagnostic speech/silence events per frame. Binary 20 ms frames (960 bytes) in
→ VAD events out as JSON text frames. Invalid frame length → close with error.
"""

from __future__ import annotations

import numpy as np
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from voice_py.config import Settings, get_settings
from voice_py.vad import get_vad

router = APIRouter(tags=["vad"])

READY_PAYLOAD = {"type": "ready", "service": "voice-py", "stream": "vad"}
FRAME_BYTES = 960  # 24kHz * 20ms * 2bytes = 960


@router.websocket("/ws")
async def vad_stream(websocket: WebSocket) -> None:
    """VAD diagnostic WebSocket endpoint - emits speech/silence events."""
    settings: Settings = (
        websocket.app.state.settings
        if hasattr(websocket.app.state, "settings")
        else get_settings()
    )
    await websocket.accept()
    await websocket.send_json(READY_PAYLOAD)

    vad = get_vad(settings)

    try:
        while True:
            message = await websocket.receive()
            if "bytes" not in message:
                continue
            frame = message["bytes"]
            if len(frame) != FRAME_BYTES:
                await websocket.close(
                    code=4000,
                    reason=f"Invalid frame length: {len(frame)} bytes, expected {FRAME_BYTES}",
                )
                return

            # Process through VAD events
            audio_frame = np.frombuffer(frame, dtype=np.int16)
            async for event in vad.events(audio_frame):
                await websocket.send_json(
                    {
                        "type": "vad_event",
                        "event": event.type.value,
                        "frame_index": event.frame_index,
                        "timestamp_ms": event.timestamp_ms,
                    }
                )
    except (WebSocketDisconnect, RuntimeError):
        return


__all__ = ["READY_PAYLOAD", "router", "vad_stream"]
