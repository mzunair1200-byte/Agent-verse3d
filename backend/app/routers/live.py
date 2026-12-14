"""Live mode WebSocket: only logged-in users may connect.

The multi-agent runner (LangGraph + Groq) isn't built yet. For now this checks the
login token and keeps the connection open, so the frontend's live mode and its
login gate can be tested end to end. The agent runner will stream its events
(docs/EVENTS.md) through this same socket.
"""
from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import user_from_token

router = APIRouter(tags=["live"])

UNAUTHORIZED = 4401  # custom close code the frontend understands as "log in again"


@router.websocket("/ws/run")
async def run_socket(ws: WebSocket, token: str | None = None, db: Session = Depends(get_db)) -> None:
    # Browsers can't put headers on a WebSocket, so the token comes in the URL: /ws/run?token=...
    user = user_from_token(token, db)
    await ws.accept()  # accept first, so the browser actually receives our close code
    if user is None:
        await ws.close(code=UNAUTHORIZED, reason="Log in to use live mode")
        return
    try:
        while True:
            await ws.receive_text()  # placeholder: nothing to stream until the agents exist
    except WebSocketDisconnect:
        pass
