"""Chat with one agent. Login required (same token rule as live mode).

Browser -> server:  {"agent": "planner", "text": "hello", "context": "optional: what the agent is doing"}
Server -> browser:  {"type": "chunk", "agent": "planner", "text": "Hel"}   (many, as the model types)
                    {"type": "end", "agent": "planner"}                    (reply finished)
                    {"type": "error", "agent": "planner", "text": "..."}   (something went wrong)

The server remembers the last few messages per agent for as long as the socket is open,
so the agent can follow the conversation.
"""
from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from .. import llm
from ..agents import AGENT_IDS, CHAT_RULES, PERSONAS
from ..db import get_db
from ..deps import parse_message, user_from_token

router = APIRouter(tags=["chat"])

UNAUTHORIZED = 4401
MAX_MESSAGE_CHARS = 600
MAX_HISTORY = 12  # messages kept per agent (6 back-and-forths)


@router.websocket("/ws/chat")
async def chat_socket(ws: WebSocket, token: str | None = None, db: Session = Depends(get_db)) -> None:
    user = user_from_token(token, db)
    await ws.accept()
    if user is None:
        await ws.close(code=UNAUTHORIZED, reason="Log in to chat")
        return

    history: dict[str, list[dict]] = {a: [] for a in AGENT_IDS}
    try:
        while True:
            msg = parse_message(await ws.receive_text())
            agent = msg.get("agent")
            text = str(msg.get("text") or "").strip()[:MAX_MESSAGE_CHARS]
            if agent not in PERSONAS or not text:
                continue
            context = str(msg.get("context") or "").strip()[:300]
            system = PERSONAS[agent] + CHAT_RULES
            if context:
                system += f" Right now you are: {context}"

            past = history[agent]
            past.append({"role": "user", "content": text})
            reply = ""
            try:
                async for piece in llm.stream([{"role": "system", "content": system}, *past[-MAX_HISTORY:]]):
                    reply += piece
                    await ws.send_json({"type": "chunk", "agent": agent, "text": piece})
            except llm.LLMError as e:
                past.pop()  # forget the question that failed, so a retry is clean
                await ws.send_json({"type": "error", "agent": agent, "text": str(e)})
                continue
            past.append({"role": "assistant", "content": reply})
            del past[:-MAX_HISTORY]
            await ws.send_json({"type": "end", "agent": agent})
    except (WebSocketDisconnect, RuntimeError):
        pass
