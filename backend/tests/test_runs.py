"""Run history tests: live runs are saved per user and can be listed, opened and deleted."""
from datetime import timedelta

import pytest
from conftest import socket

from app import llm
from app.db import SessionLocal
from app.history import MAX_EVENT_TEXT, MAX_EVENTS, Recorder, mark_interrupted
from app.models import Run, RunEvent

ALICE = {"username": "alice", "email": "alice@example.com", "password": "correct-horse"}
BOB = {"username": "bob", "email": "bob@example.com", "password": "battery-staple"}


def signup(client, user) -> dict:
    token = client.post("/auth/signup", json=user).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def run_to_end(client, headers, task: str) -> list[dict]:
    token = headers["Authorization"].split()[1]
    events = []
    with socket(client, "/ws/run", token) as ws:
        ws.send_json({"type": "start", "task": task})
        while True:
            events.append(ws.receive_json())
            if events[-1]["type"] == "run_done":
                return events


@pytest.fixture()
def fake_llm(monkeypatch):
    async def complete(messages, max_tokens=700):
        return "# Report\nAll good.", 10

    monkeypatch.setattr(llm, "complete", complete)


def test_finished_run_is_saved_with_report(client, fake_llm):
    h = signup(client, ALICE)
    events = run_to_end(client, h, "EV market")
    run_id = events[0]["run_id"]  # run_start tells the browser which history row this is

    runs = client.get("/runs", headers=h).json()
    assert [r["id"] for r in runs] == [run_id]
    assert runs[0]["task"] == "EV market"
    assert runs[0]["status"] == "done"
    assert runs[0]["has_report"] is True
    assert runs[0]["tokens"] == 50  # 4 agents + the Planner's review, 10 tokens each
    assert "report" not in runs[0]  # the list stays small
    assert runs[0]["created_at"].endswith("Z")  # UTC, so the browser shows the right local time

    full = client.get(f"/runs/{run_id}", headers=h).json()
    assert full["report"].startswith("# Report")
    assert full["error"] is None


def test_failed_run_is_saved_as_error(client, monkeypatch):
    async def broken(messages, max_tokens=700):
        raise llm.LLMError("Groq rate limit reached.")

    monkeypatch.setattr(llm, "complete", broken)
    h = signup(client, ALICE)
    run_to_end(client, h, "x")
    [run] = client.get("/runs", headers=h).json()
    assert run["status"] == "error"
    assert run["has_report"] is False
    assert client.get(f"/runs/{run['id']}", headers=h).json()["error"] == "Groq rate limit reached."


def test_runs_are_private_per_user(client, fake_llm):
    alice = signup(client, ALICE)
    bob = signup(client, BOB)
    run_id = run_to_end(client, alice, "secret plan")[0]["run_id"]

    assert client.get("/runs", headers=bob).json() == []
    assert client.get(f"/runs/{run_id}", headers=bob).status_code == 404
    assert client.delete(f"/runs/{run_id}", headers=bob).status_code == 404
    assert client.get(f"/runs/{run_id}", headers=alice).status_code == 200


def test_delete_run(client, fake_llm):
    h = signup(client, ALICE)
    first = run_to_end(client, h, "one")[0]["run_id"]
    second = run_to_end(client, h, "two")[0]["run_id"]
    assert [r["id"] for r in client.get("/runs", headers=h).json()] == [second, first]  # newest first

    assert client.delete(f"/runs/{first}", headers=h).status_code == 204
    assert [r["id"] for r in client.get("/runs", headers=h).json()] == [second]
    assert client.get(f"/runs/{first}", headers=h).status_code == 404


def test_runs_require_login(client):
    assert client.get("/runs").status_code == 401
    assert client.get("/runs/1").status_code == 401


def test_runs_of_other_copies_are_not_marked_stopped(client):
    h = signup(client, ALICE)
    rec = Recorder(client.get("/auth/me", headers=h).json()["id"], "still going")
    mark_interrupted(older_than=timedelta(minutes=10))
    with SessionLocal() as db:
        assert db.get(Run, rec.run_id).status == "running"


def test_cut_off_runs_are_marked_stopped(client):
    h = signup(client, ALICE)
    user_id = client.get("/auth/me", headers=h).json()["id"]
    rec = Recorder(user_id, "half done")  # a run that never finished (server died)
    assert client.delete(f"/runs/{rec.run_id}", headers=h).status_code == 409  # can't delete a live run

    mark_interrupted()
    with SessionLocal() as db:
        run = db.get(Run, rec.run_id)
    assert run.status == "stopped"
    assert "restarted" in run.error


def event_rows(run_id: int) -> int:
    with SessionLocal() as db:
        return db.query(RunEvent).filter(RunEvent.run_id == run_id).count()


def test_events_are_saved_without_the_report_and_deleted_with_the_run(client, fake_llm):
    h = signup(client, ALICE)
    live = run_to_end(client, h, "EV market")
    run_id = live[0]["run_id"]

    saved = client.get(f"/runs/{run_id}", headers=h).json()["events"]
    assert [e["type"] for e in saved] == [e["type"] for e in live]  # all of them, in order
    assert "report" not in saved[-1]
    assert saved[-1]["ok"] is True
    assert "events" not in client.get("/runs", headers=h).json()[0]  # the list stays small

    bob = signup(client, BOB)
    assert client.get(f"/runs/{run_id}", headers=bob).status_code == 404

    client.delete(f"/runs/{run_id}", headers=h)
    assert event_rows(run_id) == 0


def test_saved_events_are_capped_and_keep_the_ending(client):
    h = signup(client, ALICE)
    rec = Recorder(client.get("/auth/me", headers=h).json()["id"], "very chatty")
    for _ in range(MAX_EVENTS + 20):
        rec.see({"type": "thinking", "agent": "writer", "text": "x" * 1000})
    rec.see({"type": "run_done", "text": "stopped"})
    rec.finish()

    saved = client.get(f"/runs/{rec.run_id}", headers=h).json()["events"]
    assert len(saved) == MAX_EVENTS
    assert len(saved[0]["text"]) == MAX_EVENT_TEXT
    assert saved[-1]["type"] == "run_done"
    assert saved[-1]["ok"] is False
