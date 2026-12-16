import pytest
from conftest import socket
from starlette.websockets import WebSocketDisconnect

USER = {"username": "zunair", "email": "Zunair@Example.com", "password": "correct-horse"}


def signup(client, **over):
    return client.post("/auth/signup", json={**USER, **over})


def test_signup_returns_token_and_user(client):
    r = signup(client)
    assert r.status_code == 201
    body = r.json()
    assert body["token_type"] == "bearer" and body["access_token"]
    assert body["user"]["username"] == "zunair"
    assert body["user"]["email"] == "zunair@example.com"  # stored lower-case
    assert "password" not in str(body) and "hash" not in str(body)


def test_duplicate_username_and_email_rejected(client):
    signup(client)
    r = signup(client, username="ZUNAIR", email="other@example.com")
    assert r.status_code == 409 and "username" in r.json()["detail"]
    r = signup(client, username="someone_else", email="zunair@example.com")
    assert r.status_code == 409 and "email" in r.json()["detail"]


@pytest.mark.parametrize(
    "bad",
    [{"password": "short"}, {"username": "no spaces"}, {"username": "ab"}, {"email": "not-an-email"}, {"password": "x" * 73}],
)
def test_signup_validation(client, bad):
    assert signup(client, **bad).status_code == 422


def test_login_with_username_or_email(client):
    signup(client)
    for who in ["zunair", "ZUNAIR", "zunair@example.com"]:
        r = client.post("/auth/login", json={"login": who, "password": USER["password"]})
        assert r.status_code == 200, who
        assert r.json()["user"]["username"] == "zunair"


def test_login_wrong_password_or_unknown_user(client):
    signup(client)
    r1 = client.post("/auth/login", json={"login": "zunair", "password": "wrong-password"})
    r2 = client.post("/auth/login", json={"login": "nobody", "password": "wrong-password"})
    assert r1.status_code == r2.status_code == 401
    assert r1.json()["detail"] == r2.json()["detail"]  # same message: doesn't leak which users exist


def test_me_requires_valid_token(client):
    token = signup(client).json()["access_token"]
    assert client.get("/auth/me").status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Bearer nonsense"}).status_code == 401
    tampered = token[:-2] + ("aa" if not token.endswith("aa") else "bb")
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {tampered}"}).status_code == 401
    r = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200 and r.json()["username"] == "zunair"


def test_expired_token_rejected(client, monkeypatch):
    from app import security
    from app.config import settings

    signup(client)
    monkeypatch.setattr(security, "settings", settings.__class__(**{**settings.__dict__, "token_minutes": -1}))
    expired = security.create_access_token(1)
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401


def test_live_socket_needs_login(client):
    with socket(client, "/ws/run", None) as ws:
        with pytest.raises(WebSocketDisconnect) as e:
            ws.receive_text()
        assert e.value.code == 4401
    token = signup(client).json()["access_token"]
    with socket(client, "/ws/run", token) as ws:
        ws.send_text("ping")  # accepted and kept open


def test_cors_allows_dev_frontend(client):
    r = client.options(
        "/auth/login",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"},
    )
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"
    r = client.options(
        "/auth/login",
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
    )
    assert "access-control-allow-origin" not in r.headers
