"""Settings for the backend.

Simple version: every setting comes from an environment variable (or from a
backend/.env file), and each one has a sensible default so `uvicorn app.main:app`
just works on a fresh checkout.
"""
import os
import secrets
from dataclasses import dataclass
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent  # the backend/ folder
# Vercel sets VERCEL=1. There the disk is read-only and several copies of the backend can run at once.
ON_VERCEL = bool(os.environ.get("VERCEL"))


def _load_dotenv() -> None:
    """Read backend/.env (KEY=VALUE lines) into os.environ, without overriding real env vars."""
    env_file = BASE_DIR / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())


def _secret_key() -> str:
    """The key that signs login tokens. Generated once and kept in backend/.secret_key."""
    key = os.environ.get("AV_SECRET_KEY")
    if key:
        return key
    if ON_VERCEL:
        raise RuntimeError("Set AV_SECRET_KEY in the Vercel project's environment variables (see README).")
    path = BASE_DIR / ".secret_key"
    if path.exists():
        return path.read_text(encoding="utf-8").strip()
    key = secrets.token_urlsafe(48)
    path.write_text(key, encoding="utf-8")
    return key


def _number(name: str, default: int) -> int:
    return int(os.environ.get(name) or default)


def _database_url() -> str:
    # DATABASE_URL is the name hosts use when you connect a PostgreSQL database to the project.
    url = os.environ.get("AV_DATABASE_URL") or os.environ.get("DATABASE_URL") or "sqlite:///./agentverse.db"
    if ON_VERCEL and url.startswith("sqlite"):
        raise RuntimeError("Vercel can't keep a SQLite file. Connect a PostgreSQL database (see README).")
    # Relative SQLite paths are relative to backend/, not to wherever uvicorn was started.
    if url.startswith("sqlite:///./"):
        url = f"sqlite:///{(BASE_DIR / url.removeprefix('sqlite:///./')).as_posix()}"
    # Hosts hand out postgres:// addresses; SQLAlchemy also wants to know the driver (psycopg 3).
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            url = "postgresql+psycopg://" + url.removeprefix(prefix)
    return url


@dataclass(frozen=True)
class Settings:
    secret_key: str
    database_url: str
    token_minutes: int
    # Which web pages may call this API: localhost and private LAN addresses (so a phone
    # on the same Wi-Fi works). Set AV_CORS_ORIGIN_REGEX when you host the frontend.
    cors_origin_regex: str
    # Groq (the LLM provider). Without a key the app still runs; chat and live runs
    # just tell you the key is missing.
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    # Backup models, tried in order when the main one hits Groq's rate limit. Groq counts its
    # limits per model, so a model that has not been used much yet usually still has room.
    groq_fallbacks: tuple[str, ...] = ()
    # Daily limits (0 = no limit). Everyone shares one Groq key, and a free account allows about
    # 100 requests a day: a run uses 4 or more, a chat message 1.
    runs_per_user: int = 5
    runs_total: int = 15
    chats_per_user: int = 15
    chats_total: int = 40
    # The longest one run may take, in seconds (0 = no limit). Vercel cuts a connection after
    # 300 seconds, so we stop earlier and can still say why and save the run.
    run_seconds: int = 240
    jwt_algorithm: str = "HS256"



# Tried in this order after AV_GROQ_MODEL. Each has its own Groq limits. A model Groq no longer
# offers is skipped by itself (and logged), so a stale name here never breaks a run.
DEFAULT_FALLBACKS = (
    "openai/gpt-oss-20b",
    "llama-3.3-70b-versatile",
    "meta-llama/llama-4-scout-17b-16e-instruct",
    "llama-3.1-8b-instant",
)

_load_dotenv()
settings = Settings(
    secret_key=_secret_key(),
    database_url=_database_url(),
    token_minutes=int(os.environ.get("AV_TOKEN_MINUTES") or 60 * 24 * 7),
    cors_origin_regex=os.environ.get("AV_CORS_ORIGIN_REGEX")
    or r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$",
    groq_api_key=os.environ.get("GROQ_API_KEY", "").strip(),
    groq_model=os.environ.get("AV_GROQ_MODEL") or "openai/gpt-oss-120b",
    groq_fallbacks=tuple(
        m.strip() for m in (os.environ.get("AV_GROQ_FALLBACKS") or ",".join(DEFAULT_FALLBACKS)).split(",") if m.strip()
    ),
    runs_per_user=_number("AV_RUNS_PER_USER", 5),
    runs_total=_number("AV_RUNS_TOTAL", 15),
    chats_per_user=_number("AV_CHATS_PER_USER", 15),
    chats_total=_number("AV_CHATS_TOTAL", 40),
    run_seconds=_number("AV_RUN_SECONDS", 240),
)
