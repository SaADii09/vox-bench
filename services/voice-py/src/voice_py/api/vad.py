"""VAD WebSocket route (``/v1/vad/ws``).

Step 1 scaffold: the socket accepts a PCM stream and answers every frame with a
deterministic acknowledgement. Step 5 replaces the body with the real
``EnergyVAD`` / Silero turn detector.
"""

from __future__ import annotations

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

router = APIRouter(tags=["vad"])

READY_PAYLOAD = {"type": "ready", "service": "voice-py", "stream": "vad"}


@router.websocket("/ws")
async def vad_stream(websocket: WebSocket) -> None:
    """Accept one audio stream and echo deterministic frame acknowledgements."""
    await websocket.accept()
    await websocket.send_json(READY_PAYLOAD)
    try:
        while True:
            message = await websocket.receive()
            text = message.get("text")
            size = (
                len(text.encode("utf-8"))
                if isinstance(text, str)
                else len(message.get("bytes", b""))
            )
            await websocket.send_json({"type": "ack", "payload_bytes": size})
    except (WebSocketDisconnect, RuntimeError):
        # Starlette raises WebSocketDisconnect on a disconnect frame and
        # RuntimeError once such a frame has already been consumed.
        return


__all__ = ["READY_PAYLOAD", "router", "vad_stream"]
