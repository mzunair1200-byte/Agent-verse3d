"""Chat + live-run tests. The LLM is replaced by a fake, so no API key or internet is needed."""
import pytest

from app import llm

USER = {"username": "zunair", "email": "zunair@example.com", "password": "correct-horse"}


@pytest.fixture()
def token(client):
    return client.post("/auth/signup", json=USER).json()["access_token"]


@pytest.fixture()
def fake_llm(monkeypatch):
    async def stream(messages, max_tokens=400):
        for piece in ("Beep ", "boop."):
            yield piece

    async def complete(messages, max_tokens=700):
        return "Line one of the answer.\nMore text.", 42

    monkeypatch.setattr(llm, "stream", stream)
    monkeypatch.setattr(llm, "complete", complete)


def test_chat_streams_reply(client, token, fake_llm):
    with client.websocket_connect(f"/ws/chat?token={token}") as ws:
        ws.send_json({"agent": "planner", "text": "hi"})
        assert ws.receive_json() == {"type": "chunk", "agent": "planner", "text": "Beep "}
        assert ws.receive_json()["text"] == "boop."
        assert ws.receive_json() == {"type": "end", "agent": "planner"}


def test_chat_ignores_unknown_agent_and_empty_text(client, token, fake_llm):
    with client.websocket_connect(f"/ws/chat?token={token}") as ws:
        ws.send_json({"agent": "hacker", "text": "hi"})
        ws.send_json({"agent": "writer", "text": "   "})
        ws.send_json({"agent": "writer", "text": "real"})
        assert ws.receive_json()["agent"] == "writer"  # first reply is for the valid message


def test_chat_reports_llm_error(client, token, monkeypatch):
    async def broken(messages, max_tokens=400):
        raise llm.LLMError("no key")
        yield  # pragma: no cover  (makes this an async generator)

    monkeypatch.setattr(llm, "stream", broken)
    with client.websocket_connect(f"/ws/chat?token={token}") as ws:
        ws.send_json({"agent": "analyst", "text": "hi"})
        assert ws.receive_json() == {"type": "error", "agent": "analyst", "text": "no key"}


def test_chat_requires_login(client):
    with client.websocket_connect("/ws/chat?token=bad") as ws:
        assert ws.receive()["code"] == 4401


def test_run_streams_full_workflow(client, token, fake_llm):
    with client.websocket_connect(f"/ws/run?token={token}") as ws:
        ws.send_json({"type": "start", "task": "EV market"})
        events = []
        while True:
            ev = ws.receive_json()
            events.append(ev)
            if ev["type"] == "run_done":
                break
    assert events[0]["type"] == "run_start"
    handoffs = [(e["from"], e["to"]) for e in events if e["type"] == "handoff"]
    assert handoffs == [("planner", "researcher"), ("researcher", "analyst"), ("analyst", "writer")]
    assert [e["agent"] for e in events if e["type"] == "agent_done"] == ["planner", "researcher", "analyst", "writer"]
    assert events[-1]["report"].startswith("Line one")


def test_run_reports_error_then_stops(client, token, monkeypatch):
    async def broken(messages, max_tokens=700):
        raise llm.LLMError("Groq rate limit reached.")

    monkeypatch.setattr(llm, "complete", broken)
    with client.websocket_connect(f"/ws/run?token={token}") as ws:
        ws.send_json({"type": "start", "task": "x"})
        types = []
        while True:
            ev = ws.receive_json()
            types.append(ev["type"])
            if ev["type"] == "run_done":
                break
    assert "error" in types and types.count("agent_done") == 0
