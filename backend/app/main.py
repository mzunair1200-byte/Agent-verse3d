"""AgentVerse 3D backend.

Run it (from the backend/ folder):
    uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
API docs: http://localhost:8000/docs
"""
from contextlib import asynccontextmanager
from datetime import timedelta

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from .config import ON_VERCEL, settings
from .db import init_db
from .history import mark_interrupted
from .routers import auth, chat, live, runs


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    # On Vercel other copies may be mid-run. None can last longer than maxDuration (5 minutes, vercel.json).
    mark_interrupted(older_than=timedelta(minutes=10 if ON_VERCEL else 0))
    yield


app = FastAPI(title="AgentVerse 3D API", version="0.1.0", lifespan=lifespan)

# The frontend runs on another port (5173), so the browser needs permission to call us.
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=settings.cors_origin_regex,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    """For hosts without vercel.json: no type guessing, and never cache tokens or a user's runs."""
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    if request.url.path.startswith(("/auth", "/runs")):
        response.headers["Cache-Control"] = "no-store"
    return response


app.include_router(auth.router)
app.include_router(live.router)
app.include_router(chat.router)
app.include_router(runs.router)


@app.get("/health", tags=["meta"])
def health() -> dict:
    return {"ok": True}
