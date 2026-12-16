"""Live mode WebSocket: only logged-in users may use it.

Flow: the browser connects, sends {"type": "auth", "token": "..."}, then {"type": "start", "task": "..."}.
The server runs the LangGraph agents (app/runner.py) and streams every step back as a JSON
event (docs/EVENTS.md). One run at a time per user, and a daily limit (app/limits.py):
a start that isn't allowed is answered with {"type": "rejected", "text": "why"}.
Each run is saved to the user's history (app/history.py); `run_start` carries its `run_id`.
"""
import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from .. import limits, llm
from ..deps import open_socket, parse_message
from ..history import Recorder
from ..runner import run_task

router = APIRouter(tags=["live"])

MAX_TASK_CHARS = 500

running: set[int] = set()  # users with a run going right now (they may have several tabs)


@router.websocket("/ws/run")
async def run_socket(ws: WebSocket) -> None:
    user_id = await open_socket(ws)
    if user_id is None:
        return

    current: asyncio.Task | None = None

    async def run_safely(task_text: str) -> None:
        rec = Recorder(user_id, task_text)  # saves the run to the user's history

        async def emit(event: dict) -> None:
            rec.see(event)
            if event.get("type") == "run_start":
                event = {**event, "run_id": rec.run_id}
            await ws.send_json(event)

        try:
            await run_task(task_text, emit)
        except llm.LLMError:
            pass  # already reported to the browser as an `error` event
        except WebSocketDisconnect:
            rec.finish("stopped")  # the browser closed while we were sending
            return
        except asyncio.CancelledError:
            rec.finish("stopped")  # the browser left mid-run
            raise
        except Exception:  # noqa: BLE001  never let one bad run kill the socket silently
            rec.error = rec.error or "Unexpected backend error."
            try:
                await emit({"t": 0, "type": "run_done", "text": "Run stopped: unexpected backend error."})
            except Exception:  # noqa: BLE001  the socket may already be gone
                pass
        rec.finish("error")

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
            if user_id in running:
                problem = "Your agents are already working in another window."
            else:
                problem = limits.take(limits.runs_by_user, limits.runs_total, user_id, "runs")
            if problem:
                await ws.send_json({"type": "rejected", "text": problem})
                continue
            running.add(user_id)
            current = asyncio.create_task(run_safely(task_text))
            current.add_done_callback(lambda _: running.discard(user_id))
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        if current and not current.done():
            current.cancel()
