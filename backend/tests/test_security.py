"""Security checks: response headers and limits that stop guessing."""
from app import limits


def test_private_answers_are_not_cached(client):
    res = client.post("/auth/signup", json={"username": "carol", "email": "carol@example.com", "password": "long-enough-1"})
    assert res.headers["cache-control"] == "no-store"
    assert res.headers["x-content-type-options"] == "nosniff"


def test_asking_which_emails_exist_is_limited(client):
    body = {"username": "dave", "email": "dave@example.com", "password": "long-enough-1"}
    assert client.post("/auth/signup", json=body).status_code == 201
    codes = [client.post("/auth/signup", json=body).status_code for _ in range(limits.signup_tries_by_ip.limit)]
    assert codes[0] == 409  # taken
    assert codes[-1] == 429  # and after enough tries: wait
