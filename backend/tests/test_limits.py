"""Limits and WebSocket safety: the things that matter once the site is public."""
import pytest
from conftest import socket
from starlette.websockets import WebSocketDisconnect

from app import config, limits, llm
from app.routers import live

USER = {"username": "zunair", "email": "zunair@example.com", "password": "correct-horse"}


@pytest.fixture()
def token(client):
    return client.post("/auth/signup", json=USER).json()["access_token"]


@pytest.fixture(autouse=True)
def fake_llm(monkeypatch):
    async def complete(messages, max_tokens=0):
        return "ok", 1

    async def stream(messages, max_tokens=0):
        yield "hi"

    monkeypatch.setattr(llm, "complete", complete)
    monkeypatch.setattr(llm, "stream", stream)


def start(ws):
    """Start a run and return the last event (run_done or rejected)."""
    ws.send_json({"type": "start", "task": "x"})
    while (ev := ws.receive_json())["type"] not in ("run_done", "rejected"):
        pass
    return ev


def test_runs_are_limited_per_user(client, token, monkeypatch):
    monkeypatch.setattr(limits.runs_by_user, "limit", 2)
    with socket(client, "/ws/run", token) as ws:
        assert [start(ws)["type"] for _ in range(3)] == ["run_done", "run_done", "rejected"]
    # Deleting the history doesn't give the runs back.
    h = {"Authorization": f"Bearer {token}"}
    for r in client.get("/runs", headers=h).json():
        client.delete(f"/runs/{r['id']}", headers=h)
    with socket(client, "/ws/run", token) as ws:
        assert "today" in start(ws)["text"]


def test_runs_are_limited_for_the_whole_site(client, token, monkeypatch):
    monkeypatch.setattr(limits.runs_total, "limit", 1)
    other = client.post("/auth/signup", json={**USER, "username": "bob", "email": "b@example.com"}).json()["access_token"]
    with socket(client, "/ws/run", token) as ws:
        assert start(ws)["type"] == "run_done"
    with socket(client, "/ws/run", other) as ws:
        assert "Everyone" in start(ws)["text"]


def test_one_run_at_a_time_per_user(client, token):
    user_id = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).json()["id"]
    live.running.add(user_id)  # as if another tab is running
    try:
        with socket(client, "/ws/run", token) as ws:
            assert "another window" in start(ws)["text"]
    finally:
        live.running.discard(user_id)
    with socket(client, "/ws/run", token) as ws:
        assert start(ws)["type"] == "run_done"
    assert user_id not in live.running


def test_chat_is_limited(client, token, monkeypatch):
    monkeypatch.setattr(limits.chats_by_user, "limit", 1)
    with socket(client, "/ws/chat", token) as ws:
        ws.send_json({"agent": "planner", "text": "hi"})
        assert [ws.receive_json()["type"] for _ in range(2)] == ["chunk", "end"]
        ws.send_json({"agent": "planner", "text": "hi again"})
        assert ws.receive_json()["type"] == "error"


def test_password_guessing_is_blocked(client, token):
    bad = {"login": "zunair", "password": "nope"}
    codes = [client.post("/auth/login", json=bad).status_code for _ in range(11)]
    assert codes == [401] * 10 + [429]
    assert "minutes" in client.post("/auth/login", json=bad).json()["detail"]


def test_signup_spam_is_blocked(client):
    def make(i):
        return client.post("/auth/signup", json={**USER, "username": f"user{i}", "email": f"u{i}@example.com"}).status_code

    assert [make(i) for i in range(6)] == [201] * 5 + [429]


def test_limit_ends_after_its_time(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(limits.time, "monotonic", lambda: now[0])
    limiter = limits.Limiter(1, 60)
    limiter.hit("a")
    assert limiter.wait("a") == 60 and limiter.wait("b") == 0
    now[0] += 60
    assert limiter.wait("a") == 0
    assert limits.Limiter(0, 60).wait("a") == 0  # 0 = no limit


def test_socket_from_another_website_is_refused(client, token):
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws/run", headers={"Origin": "https://evil.example"}):
            pass
    with client.websocket_connect("/ws/run", headers={"Origin": "http://localhost:5173"}) as ws:
        ws.send_json({"type": "auth", "token": token})
        assert start(ws)["type"] == "run_done"


def test_socket_from_our_own_address_is_accepted(client, token):
    with client.websocket_connect("/ws/run", headers={"Origin": "https://testserver"}) as ws:
        ws.send_json({"type": "auth", "token": token})
        assert start(ws)["type"] == "run_done"


def test_vercel_needs_a_real_database_and_secret(monkeypatch):
    monkeypatch.setattr(config, "ON_VERCEL", True)
    for name in ("AV_DATABASE_URL", "DATABASE_URL", "AV_SECRET_KEY"):
        monkeypatch.delenv(name, raising=False)
    with pytest.raises(RuntimeError):
        config._database_url()
    with pytest.raises(RuntimeError):
        config._secret_key()
    monkeypatch.setenv("DATABASE_URL", "postgres://u:p@host/db")
    assert config._database_url() == "postgresql+psycopg://u:p@host/db"


def test_token_in_the_address_is_not_accepted(client, token):
    with client.websocket_connect(f"/ws/run?token={token}") as ws:
        ws.send_json({"type": "start", "task": "x"})
        assert ws.receive()["code"] == 4401


def test_postgres_addresses_get_the_driver(monkeypatch):
    for given in ("postgres://u:p@host/db", "postgresql://u:p@host/db"):
        monkeypatch.setenv("AV_DATABASE_URL", given)
        assert config._database_url() == "postgresql+psycopg://u:p@host/db"
