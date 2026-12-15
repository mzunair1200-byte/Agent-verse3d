"""Reusable FastAPI dependencies: 'who is making this request?'"""
import json

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .db import get_db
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
