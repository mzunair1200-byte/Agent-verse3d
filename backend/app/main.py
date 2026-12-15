"""AgentVerse 3D backend.

Run it (from the backend/ folder):
    uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
API docs: http://localhost:8000/docs
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .db import init_db
from .routers import auth, chat, live


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title="AgentVerse 3D API", version="0.1.0", lifespan=lifespan)

# The frontend runs on another port (5173), so the browser needs permission to call us.
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=settings.cors_origin_regex,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(live.router)
app.include_router(chat.router)


@app.get("/health", tags=["meta"])
def health() -> dict:
    return {"ok": True}
