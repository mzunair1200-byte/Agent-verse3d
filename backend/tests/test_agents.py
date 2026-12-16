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


# --- Researcher web search --------------------------------------------------------------

PAGE = "https://example.com/ev"


def run(client, token, task="EV market"):
    with client.websocket_connect(f"/ws/run?token={token}") as ws:
        ws.send_json({"type": "start", "task": task})
        events = []
        while not events or events[-1]["type"] != "run_done":
            events.append(ws.receive_json())
        return events


def test_run_uses_web_search_and_lists_sources(client, token, monkeypatch):
    prompts = []

    async def search(messages, max_tokens=0):
        return llm.SearchResult(f"EVs grew [1]({PAGE}).", 100, ["ev sales"], [{"title": "EV [2026] data", "url": PAGE}])

    async def complete(messages, max_tokens=0):
        prompts.append(messages[-1]["content"])
        return f"# Report\nGrew [1]({PAGE}), and [invented](https://fake.example/x). Up【1】【7】.", 10

    monkeypatch.setattr(llm, "search", search)
    monkeypatch.setattr(llm, "complete", complete)
    events = run(client, token)

    research = [e for e in events if e.get("agent") == "researcher"]
    assert [e["type"] for e in research] == ["agent_start", "tool_call", "tool_result", "agent_done"]
    assert research[1]["tool"]["name"] == "web_search"
    assert "ev sales" in research[2]["text"] and "example.com" in research[2]["text"]
    assert len(prompts) == 3 and PAGE in prompts[1]  # the analyst got the notes with the link
    report = events[-1]["report"]
    assert f"Grew [1]({PAGE}), and invented. Up [1]({PAGE})." in report  # the link nobody opened is gone
    assert report.endswith(f"## Sources\n\n1. [EV 2026 data]({PAGE})")


def test_run_continues_when_web_search_fails(client, token, fake_llm):
    # conftest removes the API key, so the real llm.search raises LLMError here.
    events = run(client, token)
    tools = [e["tool"]["name"] for e in events if e["type"] == "tool_call" and e["agent"] == "researcher"]
    assert tools == ["web_search", "groq.chat"]
    assert not [e for e in events if e["type"] == "error"]
    assert events[-1]["report"] and "## Sources" not in events[-1]["report"]


def test_read_search_turns_citations_into_links():
    tools = [
        {"index": 0, "name": "browser.search", "type": "browser_search", "arguments": '{"query": "ev sales"}',
         "output": "URL: https://exa.ai/search?q=ev", "search_results": {"results": [{"title": "EV data", "url": PAGE}]}},
        {"index": 1, "type": "browser.open", "arguments": '{"id": 1}', "output": f"L0: \nL1: URL: {PAGE}\nL2: text"},
        # a failed step gets no number, so the next page is screen 2 (and its long address is on line 2)
        {"index": 2, "type": "browser.find", "arguments": '{"cursor": 1}', "output": "No `find` results for pattern: `x`"},
        {"index": 3, "type": "browser.open", "arguments": "{}", "output": f"L0: \nL1: URL:\nL2: {PAGE}/long\nL3: t"},
        {"index": 4, "type": "browser.find", "arguments": '{"cursor": 1}', "output": f"L0: \nL1: URL: {PAGE}/find?x\nL2: t"},
    ]
    text, queries, sources = llm.read_search("Up 35%【1†L19-L22】. Listing【0†L1】. Odd【9†L1】. Long【2†L3】. Found【3†L1】.", tools)
    assert text == f"Up 35% [1]({PAGE}). Listing. Odd. Long [2]({PAGE}/long). Found [1]({PAGE})."  # only opened pages become links
    assert queries == ["ev sales"]
    assert sources == [{"title": "EV data", "url": PAGE}, {"title": "example.com", "url": PAGE + "/long"}]


def test_run_waits_when_rate_limited(client, token, monkeypatch):
    calls = []

    async def complete(messages, max_tokens=0):
        calls.append(1)
        if len(calls) == 1:
            raise llm.RateLimited(-1)  # waits wait + 1 = 0 seconds
        return "ok", 1

    monkeypatch.setattr(llm, "complete", complete)
    events = run(client, token)
    assert any(e["type"] == "thinking" and "Waiting" in e["text"] for e in events)
    assert events[-1]["report"] == "ok"


def test_run_stops_when_the_wait_is_too_long(client, token, monkeypatch):
    async def complete(messages, max_tokens=0):
        raise llm.RateLimited(1800)

    monkeypatch.setattr(llm, "complete", complete)
    events = run(client, token)
    [error] = [e for e in events if e["type"] == "error"]
    assert "30 minutes" in error["text"]
    assert not events[-1].get("report")
