import os
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path

# Use a throwaway database and a fixed secret for tests (set before the app is imported).
_tmp = Path(tempfile.mkdtemp()) / "test.db"
os.environ["AV_DATABASE_URL"] = f"sqlite:///{_tmp.as_posix()}"
os.environ["AV_SECRET_KEY"] = "test-secret-key-that-is-long-enough-for-hs256"
os.environ["GROQ_API_KEY"] = ""  # never call the real API from tests, even if backend/.env has a key
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import limits  # noqa: E402
from app.db import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture()
def client():
    Base.metadata.drop_all(engine)
    for limiter in limits.ALL:
        limiter.hits.clear()
    with TestClient(app) as c:  # runs the startup code, which creates the tables
        yield c


@contextmanager
def socket(client, path, token):
    """Open a WebSocket and log in, the way the frontend does."""
    with client.websocket_connect(path) as ws:
        ws.send_json({"type": "auth", "token": token})
        yield ws


@pytest.fixture(autouse=True)
def _fresh_models():
    """Every test starts with no Groq model resting or marked as gone."""
    from app import llm
    llm.reset_models()
    yield
    llm.reset_models()
