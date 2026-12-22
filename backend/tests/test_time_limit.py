"""The time limit of a run (runner.RUN_SECONDS): it ends by itself, says why, and keeps a finished draft."""
import asyncio

import pytest
from conftest import socket

from app import llm, runner

USER = {"username": "zunair", "email": "zunair@example.com", "password": "correct-horse"}


@pytest.fixture()
def token(client):
    return client.post("/auth/signup", json=USER).json()["access_token"]


@pytest.fixture()
def model(monkeypatch):
    """A fake model. `model.stuck` names the job that never finishes; `model.cancelled` lists jobs we gave up on."""

    class Model:
        stuck = None
        verdict = "VERDICT: APPROVE"
        cancelled = []

    m = Model()
    m.cancelled = []
    drafts = 0

    async def complete(messages, max_tokens=0):
        nonlocal drafts
        prompt = messages[-1]["content"]
        job = (
            "review" if "Review the draft." in prompt
            else "rewrite" if "Rewrite the whole report" in prompt
            else "draft" if "Write the final report." in prompt
            else "analysis" if "Write your analysis" in prompt
            else "other"
        )
        if job == m.stuck:
            try:
                await asyncio.sleep(60)
            except asyncio.CancelledError:
                m.cancelled.append(job)
                raise
        if job in ("draft", "rewrite"):
            drafts += 1
            return f"# Report v{drafts}", 10
        return (m.verdict if job == "review" else "Fine."), 10

    async def unavailable(*args, **kwargs):
        raise llm.LLMError("not available")

    monkeypatch.setattr(llm, "complete", complete)
    monkeypatch.setattr(llm, "complete_with_tools", unavailable)  # the Analyst answers without its calculator
    monkeypatch.setattr(llm, "search", unavailable)
    monkeypatch.setattr(runner, "RUN_SECONDS", 1)
    return m


def play(ws):
    ws.send_json({"type": "start", "task": "EV market"})
    events = []
    while not events or events[-1]["type"] != "run_done":
        events.append(ws.receive_json())
    return events


def saved_run(client, token):
    auth = {"Authorization": f"Bearer {token}"}
    run_id = client.get("/runs", headers=auth).json()[0]["id"]
    return client.get(f"/runs/{run_id}", headers=auth).json()


def test_no_draft_yet_the_busy_agent_says_time_ran_out(client, token, model):
    model.stuck = "analysis"
    with socket(client, "/ws/run", token) as ws:
        events = play(ws)
        assert [e["agent"] for e in events if e["type"] == "error"] == ["analyst"]
        assert "limit" in events[-2]["text"] and "Try again" in events[-2]["text"]
        assert "report" not in events[-1]
        assert model.cancelled == ["analysis"]  # the request to the model was dropped, not left running

        model.stuck = None  # the same user can start again straight away
        assert play(ws)[-1]["report"].startswith("# Report")
    assert client.get("/runs", headers={"Authorization": f"Bearer {token}"}).json()[1]["status"] == "error"


@pytest.mark.parametrize("stuck, busy", [("review", "planner"), ("rewrite", "writer")])
def test_a_finished_draft_is_kept(client, token, model, stuck, busy):
    model.stuck = stuck
    model.verdict = "VERDICT: REVISE\n1. More detail."
    with socket(client, "/ws/run", token) as ws:
        events = play(ws)
    assert events[-1]["report"] == "# Report v1"
    assert not [e for e in events if e["type"] == "error"]
    assert events[-2]["type"] == "agent_done" and events[-2]["agent"] == busy and "Out of time" in events[-2]["text"]
    run = saved_run(client, token)
    assert run["status"] == "done" and run["report"] == "# Report v1"


@pytest.mark.parametrize("limited_job, report", [("analysis", None), ("review", "# Report v1")])
def test_does_not_wait_for_groq_past_the_limit(client, token, model, monkeypatch, limited_job, report):
    marker = {"analysis": "Write your analysis", "review": "Review the draft."}[limited_job]
    normal = llm.complete

    async def limited(messages, max_tokens=0):
        if marker in messages[-1]["content"]:
            raise llm.RateLimited(60)
        return await normal(messages, max_tokens)

    monkeypatch.setattr(llm, "complete", limited)
    monkeypatch.setattr(runner, "RUN_SECONDS", 70)  # 60 s of waiting would leave too little to work with
    with socket(client, "/ws/run", token) as ws:
        events = play(ws)
    assert events[-1]["t"] < 10  # it did not wait
    assert events[-1].get("report") == report
    errors = [e for e in events if e["type"] == "error"]
    if report:
        assert not errors
    else:
        assert errors[0]["agent"] == "analyst" and "busy" in errors[0]["text"]


def test_zero_means_no_limit(client, token, model, monkeypatch):
    monkeypatch.setattr(runner, "RUN_SECONDS", 0)
    with socket(client, "/ws/run", token) as ws:
        assert play(ws)[-1]["report"] == "# Report v1"


def test_calculator_rate_limit_is_explained(client, token, model, monkeypatch):
    """A run that stops inside the Analyst's calculator loop also says why."""
    async def limited(*args, **kwargs):
        raise llm.RateLimited(1800)

    monkeypatch.setattr(llm, "complete_with_tools", limited)
    with socket(client, "/ws/run", token) as ws:
        events = play(ws)
    [error] = [e for e in events if e["type"] == "error"]
    assert error["agent"] == "analyst" and "30 minutes" in error["text"]
