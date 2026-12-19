"""Chat + live-run tests. The LLM is replaced by a fake, so no API key or internet is needed."""
import pytest
from conftest import socket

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
    with socket(client, "/ws/chat", token) as ws:
        ws.send_json({"agent": "planner", "text": "hi"})
        assert ws.receive_json() == {"type": "chunk", "agent": "planner", "text": "Beep "}
        assert ws.receive_json()["text"] == "boop."
        assert ws.receive_json() == {"type": "end", "agent": "planner"}


def test_chat_ignores_unknown_agent_and_empty_text(client, token, fake_llm):
    with socket(client, "/ws/chat", token) as ws:
        ws.send_json({"agent": "hacker", "text": "hi"})
        ws.send_json({"agent": "writer", "text": "   "})
        ws.send_json({"agent": "writer", "text": "real"})
        assert ws.receive_json()["agent"] == "writer"  # first reply is for the valid message


def test_chat_reports_llm_error(client, token, monkeypatch):
    async def broken(messages, max_tokens=400):
        raise llm.LLMError("no key")
        yield  # pragma: no cover  (makes this an async generator)

    monkeypatch.setattr(llm, "stream", broken)
    with socket(client, "/ws/chat", token) as ws:
        ws.send_json({"agent": "analyst", "text": "hi"})
        assert ws.receive_json() == {"type": "error", "agent": "analyst", "text": "no key"}


def test_chat_requires_login(client):
    with socket(client, "/ws/chat", "bad") as ws:
        assert ws.receive()["code"] == 4401


def test_run_streams_full_workflow(client, token, fake_llm):
    with socket(client, "/ws/run", token) as ws:
        ws.send_json({"type": "start", "task": "EV market"})
        events = []
        while True:
            ev = ws.receive_json()
            events.append(ev)
            if ev["type"] == "run_done":
                break
    assert events[0]["type"] == "run_start"
    handoffs = [(e["from"], e["to"]) for e in events if e["type"] == "handoff"]
    # the draft goes to the Planner for review; the fake answer has no "VERDICT: REVISE", so it is approved
    assert handoffs == [("planner", "researcher"), ("researcher", "analyst"), ("analyst", "writer"), ("writer", "planner")]
    assert [e["agent"] for e in events if e["type"] == "agent_done"] == ["planner", "researcher", "analyst", "writer", "planner"]
    [review] = [e for e in events if e["type"] == "review"]
    assert review["verdict"] == "approve" and review["round"] == 1
    assert events[-1]["report"].startswith("Line one")


def test_run_reports_error_then_stops(client, token, monkeypatch):
    async def broken(messages, max_tokens=700):
        raise llm.LLMError("Groq rate limit reached.")

    monkeypatch.setattr(llm, "complete", broken)
    with socket(client, "/ws/run", token) as ws:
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
    with socket(client, "/ws/run", token) as ws:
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
    assert len(prompts) == 4 and PAGE in prompts[1]  # planner, analyst (got the notes with the link), writer, review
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


# --- Review loop (Planner checks the Writer's draft) ------------------------------------

def scripted(monkeypatch, verdicts):
    """Fake LLM: reviews answer with the next verdict from `verdicts`; everyone else writes a draft.

    Returns the list of prompts the Writer got, so tests can see the revisions."""
    writer_prompts = []
    left = list(verdicts)

    async def complete(messages, max_tokens=0):
        system, user = messages[0]["content"], messages[-1]["content"]
        if "reviewing the Writer's draft" in system:
            return (left.pop(0) if left else "VERDICT: APPROVE"), 5
        if system.startswith("You are Writer"):
            writer_prompts.append(user)
            return f"# Report v{len(writer_prompts)}", 5
        return "Some notes.", 5

    monkeypatch.setattr(llm, "complete", complete)
    return writer_prompts


def test_review_sends_draft_back_once_then_approves(client, token, monkeypatch):
    writer_prompts = scripted(monkeypatch, ["VERDICT: REVISE\n1. Add a conclusion.\n2. Cite the sources."])
    events = run(client, token)
    handoffs = [(e["from"], e["to"], e["payload"]["file"]) for e in events if e["type"] == "handoff"][3:]
    assert handoffs == [("writer", "planner", "draft.md"), ("planner", "writer", "feedback.md"), ("writer", "planner", "draft.md")]
    reviews = [(e["verdict"], e["round"]) for e in events if e["type"] == "review"]
    assert reviews == [("revise", 1), ("approve", 2)]
    assert len(writer_prompts) == 2
    assert "Add a conclusion" in writer_prompts[1] and "# Report v1" in writer_prompts[1]  # feedback + old draft
    assert events[-1]["report"] == "# Report v2"


def test_review_stops_after_max_revisions(client, token, monkeypatch):
    from app import runner

    writer_prompts = scripted(monkeypatch, ["VERDICT: REVISE\n1. More detail."] * 5)
    events = run(client, token)
    assert len(writer_prompts) == runner.MAX_REVISIONS + 1  # the first draft + 2 rewrites
    assert [e["verdict"] for e in events if e["type"] == "review"] == ["revise"] * runner.MAX_REVISIONS
    last_writer = [e for e in events if e["type"] == "agent_done" and e["agent"] == "writer"][-1]
    assert last_writer["text"] == "Finished: report.md"  # the last draft goes straight out, no review
    assert events[-1]["report"] == "# Report v3"


def test_no_review_rounds_after_the_deadline(client, token, monkeypatch):
    from app import runner

    monkeypatch.setattr(runner, "REVIEW_DEADLINE", -1)  # every run is "out of time"
    writer_prompts = scripted(monkeypatch, ["VERDICT: REVISE\n1. More detail."])
    events = run(client, token)
    assert not [e for e in events if e["type"] == "review"]
    assert len(writer_prompts) == 1 and events[-1]["report"] == "# Report v1"


def test_read_review():
    from app.runner import read_review

    assert read_review("VERDICT: REVISE\n1. Fix the title.") == ("revise", "1. Fix the title.")
    assert read_review("**Verdict:** approve") == ("approve", "")
    assert read_review("Looks fine to me.") == ("approve", "Looks fine to me.")  # unclear = approve
    assert read_review("VERDICT: REVISE") == ("approve", "")  # nothing to fix = approve


# --- Analyst calculator ------------------------------------------------------------------

def test_analyst_uses_the_calculator(client, token, fake_llm, monkeypatch):
    seen = []

    async def complete_with_tools(messages, tools, max_tokens=0, tool_choice="auto"):
        seen.append([m["role"] for m in messages])
        if len(seen) == 1:  # first turn: ask for two calculations
            calls = [{"id": "c1", "name": "calculator", "arguments": '{"expression": "pct_change(80, 100)"}'},
                     {"id": "c2", "name": "calculator", "arguments": '{"expression": "1/0"}'}]
            msg = {"role": "assistant", "content": "", "tool_calls": [
                {"id": c["id"], "type": "function", "function": {"name": c["name"], "arguments": c["arguments"]}} for c in calls]}
            return llm.ToolTurn("", calls, 7, msg)
        return llm.ToolTurn("Sales grew 25%.", [], 7, {"role": "assistant", "content": "Sales grew 25%."})

    monkeypatch.setattr(llm, "complete_with_tools", complete_with_tools)
    events = run(client, token)
    analyst = [e for e in events if e.get("agent") == "analyst"]
    calls = [e["tool"]["args"] for e in analyst if e["type"] == "tool_call"]
    results = [e["text"] for e in analyst if e["type"] == "tool_result"]
    assert calls == ["pct_change(80, 100)", "1/0"]
    assert results[:2] == ["pct_change(80, 100) = 25", "Calculator: division by zero"]
    assert seen[1] == ["system", "user", "assistant", "tool", "tool"]  # both answers went back to the model
    assert [e for e in analyst if e["type"] == "agent_done"]


def test_analyst_falls_back_when_tools_fail(client, token, fake_llm, monkeypatch):
    async def no_tools(messages, tools, max_tokens=0, tool_choice="auto"):
        raise llm.LLMError("tool use is not supported")

    monkeypatch.setattr(llm, "complete_with_tools", no_tools)
    events = run(client, token)
    analyst_tools = [e["tool"]["name"] for e in events if e["type"] == "tool_call" and e["agent"] == "analyst"]
    assert analyst_tools == ["groq.chat"]  # a plain answer instead
    assert events[-1]["report"]


def _turn(*calls):
    """A model turn that asks for these tool calls: (id, name, arguments json)."""
    calls = [{"id": i, "name": n, "arguments": a} for i, n, a in calls]
    msg = {"role": "assistant", "content": "", "tool_calls": [
        {"id": c["id"], "type": "function", "function": {"name": c["name"], "arguments": c["arguments"]}} for c in calls]}
    return llm.ToolTurn("", calls, 5, msg)


def _answered(messages):
    """Every tool call in the conversation has a tool answer (the API refuses it otherwise)."""
    asked = [c["id"] for m in messages if m["role"] == "assistant" for c in m.get("tool_calls", [])]
    return asked == [m["tool_call_id"] for m in messages if m["role"] == "tool"]


def test_analyst_must_answer_when_calculations_run_out(client, token, fake_llm, monkeypatch):
    requests = []

    async def complete_with_tools(messages, tools, max_tokens=0, tool_choice="auto"):
        requests.append((tool_choice, len(tools), _answered(messages)))
        if tool_choice == "none":
            return llm.ToolTurn("Done counting.", [], 5, {"role": "assistant", "content": "Done counting."})
        n = len(requests)
        return _turn((f"c{n}", "calculator", '{"expression": "1 + %d"}' % n))  # always wants one more

    monkeypatch.setattr(llm, "complete_with_tools", complete_with_tools)
    events = run(client, token)
    sums = [e for e in events if e.get("agent") == "analyst" and e["type"] == "tool_call"]
    assert len(sums) == 4  # MAX_CALCULATIONS
    # The last request still sends the tool (the history has tool calls) but forbids calling it.
    assert requests[-1] == ("none", 1, True)
    assert all(ok for _, _, ok in requests)
    assert events[-1]["report"]


def test_analyst_answers_every_call_it_will_not_run(client, token, fake_llm, monkeypatch):
    seen = []

    async def complete_with_tools(messages, tools, max_tokens=0, tool_choice="auto"):
        seen.append(list(messages))
        if len(seen) == 1:  # an unknown tool, then more calculations than allowed in one turn
            return _turn(("p", "python", '{"code": "1+1"}'),
                         *[(f"c{i}", "calculator", '{"expression": "%d * 2"}' % i) for i in range(6)])
        return llm.ToolTurn("All checked.", [], 5, {"role": "assistant", "content": "All checked."})

    monkeypatch.setattr(llm, "complete_with_tools", complete_with_tools)
    events = run(client, token)
    ran = [e["tool"]["args"] for e in events if e.get("agent") == "analyst" and e["type"] == "tool_call"]
    assert ran == ["0 * 2", "1 * 2", "2 * 2", "3 * 2"]  # only 4, and never the unknown tool
    assert _answered(seen[1])
    tool_answers = [m["content"] for m in seen[1] if m["role"] == "tool"]
    assert tool_answers[0].startswith("Error: there is no tool called python")
    assert tool_answers[-1].startswith("Error: no calculations left")
