"""Chat with one agent. Login required, with a daily limit (app/limits.py).

Browser -> server:  {"type": "auth", "token": "..."}                        (first message)
                    {"agent": "planner", "text": "hello", "context": "optional: what the agent is doing"}
Server -> browser:  {"type": "chunk", "agent": "planner", "text": "Hel"}   (many, as the model types)
                    {"type": "end", "agent": "planner"}                    (reply finished)
                    {"type": "error", "agent": "planner", "text": "..."}   (something went wrong)

The server remembers the last few messages per agent for as long as the socket is open,
so the agent can follow the conversation.
"""
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from .. import limits, llm
from ..agents import AGENT_IDS, CHAT_RULES, PERSONAS
from ..deps import open_socket, parse_message

router = APIRouter(tags=["chat"])

MAX_MESSAGE_CHARS = 600
MAX_HISTORY = 12  # messages kept per agent (6 back-and-forths)


@router.websocket("/ws/chat")
async def chat_socket(ws: WebSocket) -> None:
    user_id = await open_socket(ws)
    if user_id is None:
        return

    history: dict[str, list[dict]] = {a: [] for a in AGENT_IDS}
    try:
        while True:
            msg = parse_message(await ws.receive_text())
            agent = msg.get("agent")
            text = str(msg.get("text") or "").strip()[:MAX_MESSAGE_CHARS]
            if agent not in PERSONAS or not text:
                continue
            if problem := limits.take(limits.chats_by_user, limits.chats_total, user_id, "chat messages"):
                await ws.send_json({"type": "error", "agent": agent, "text": problem})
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
