"""Streaming WebSocket route (``/v1/stream/ws``).

Step 1 scaffold: the socket accepts an utterance and echoes a deterministic
acknowledgement per frame. Step 5 replaces the body with the offline
``OfflinePipeline`` (and the live Groq / Edge-TTS adapters when keys exist).
"""

from __future__ import annotations

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

router = APIRouter(tags=["stream"])

READY_PAYLOAD = {"type": "ready", "service": "voice-py", "stream": "pipeline"}


@router.websocket("/ws")
async def stream_ws(websocket: WebSocket) -> None:
    """Accept one utterance stream and echo deterministic frame acknowledgements."""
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


__all__ = ["READY_PAYLOAD", "router", "stream_ws"]
