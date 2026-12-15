"""Live mode WebSocket: only logged-in users may connect.

Flow: the browser connects with its login token, then sends {"type": "start", "task": "..."}.
The server runs the LangGraph agents (app/runner.py) and streams every step back as a JSON
event (docs/EVENTS.md). One run at a time per connection.
"""
import asyncio

from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from .. import llm
from ..db import get_db
from ..deps import parse_message, user_from_token
from ..runner import run_task

router = APIRouter(tags=["live"])

UNAUTHORIZED = 4401  # custom close code the frontend understands as "log in again"
MAX_TASK_CHARS = 500


@router.websocket("/ws/run")
async def run_socket(ws: WebSocket, token: str | None = None, db: Session = Depends(get_db)) -> None:
    # Browsers can't put headers on a WebSocket, so the token comes in the URL: /ws/run?token=...
    user = user_from_token(token, db)
    await ws.accept()  # accept first, so the browser actually receives our close code
    if user is None:
        await ws.close(code=UNAUTHORIZED, reason="Log in to use live mode")
        return

    current: asyncio.Task | None = None

    async def emit(event: dict) -> None:
        await ws.send_json(event)

    async def run_safely(task_text: str) -> None:
        try:
            await run_task(task_text, emit)
        except llm.LLMError:
            pass  # already reported to the browser as an `error` event
        except Exception:  # noqa: BLE001  never let one bad run kill the socket silently
            await emit({"t": 0, "type": "run_done", "text": "Run stopped: unexpected backend error."})

    try:
        while True:
            msg = parse_message(await ws.receive_text())
            if msg.get("type") != "start":
                continue
            task_text = str(msg.get("task") or "").strip()[:MAX_TASK_CHARS]
            if not task_text:
                continue
            if current and not current.done():
                continue  # a run is already going; ignore a second start
            current = asyncio.create_task(run_safely(task_text))
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        if current and not current.done():
            current.cancel()
