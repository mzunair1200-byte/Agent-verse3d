"""Reusable FastAPI dependencies: 'who is making this request?'"""
import asyncio
import json
import re
from urllib.parse import urlsplit

from fastapi import Depends, HTTPException, WebSocket, WebSocketDisconnect, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import settings
from .db import SessionLocal, get_db
from .models import User
from .security import user_id_from_token

bearer = HTTPBearer(auto_error=False)


def parse_message(raw: str) -> dict:
    """A WebSocket message as a dict. Anything that isn't a JSON object becomes {} (ignored)."""
    try:
        data = json.loads(raw)
    except ValueError:
        return {}
    return data if isinstance(data, dict) else {}


def user_from_token(token: str | None, db: Session) -> User | None:
    if not token:
        return None
    user_id = user_id_from_token(token)
    return db.get(User, user_id) if user_id is not None else None


UNAUTHORIZED = 4401  # custom close code the frontend understands as "log in again"
AUTH_SECONDS = 10


def origin_allowed(ws: WebSocket, origin: str) -> bool:
    """Our own address is always fine (frontend and backend on one domain); others must match the setting."""
    same_site = urlsplit(origin).netloc == ws.headers.get("host")
    return same_site or re.fullmatch(settings.cors_origin_regex, origin) is not None


async def open_socket(ws: WebSocket) -> int | None:
    """Accept a WebSocket and log its user in. Returns the user id, or None if it was closed.

    The first message must be {"type": "auth", "token": "..."}. The token is not in the address
    because servers and proxies write addresses to their logs.
    """
    # CORS doesn't cover WebSockets, so check here which website is connecting.
    # Browsers always send Origin; scripts don't, and they still need a token.
    origin = ws.headers.get("origin")
    if origin and not origin_allowed(ws, origin):
        await ws.close(code=status.WS_1008_POLICY_VIOLATION)
        return None
    await ws.accept()
    try:
        msg = parse_message(await asyncio.wait_for(ws.receive_text(), AUTH_SECONDS))
    except WebSocketDisconnect:
        return None
    except (TimeoutError, KeyError):  # said nothing, or sent bytes instead of text
        msg = {}
    token = msg.get("token") if msg.get("type") == "auth" else None
    # A short session of its own: the socket may stay open for hours and must not hold a connection.
    with SessionLocal() as db:
        user = user_from_token(token if isinstance(token, str) else None, db)
    if user is None:
        await ws.close(code=UNAUTHORIZED, reason="Log in first")
        return None
    return user.id


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    """Use as `user: User = Depends(get_current_user)` on any route that needs a login."""
    user = user_from_token(creds.credentials if creds else None, db)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not logged in, or your login has expired",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user
