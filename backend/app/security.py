"""Passwords and login tokens.

Simple version:
- A password is turned into a bcrypt "hash": a scrambled string you can check a
  password against, but can't turn back into the password. Only the hash is saved.
- After signing up or logging in, the user gets a token (a JWT). It says "this is
  user 7, valid until <date>" and is signed with our secret key, so nobody can
  forge or edit one. The frontend sends it back with each request that needs a login.
"""
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from .config import settings


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


# Used when the username doesn't exist, so a wrong username takes as long as a wrong
# password (otherwise response times would reveal which usernames exist).
DUMMY_HASH = hash_password("not-a-real-password")


def create_access_token(user_id: int) -> str:
    now = datetime.now(timezone.utc)
    payload = {"sub": str(user_id), "iat": now, "exp": now + timedelta(minutes=settings.token_minutes)}
    return jwt.encode(payload, settings.secret_key, algorithm=settings.jwt_algorithm)


def user_id_from_token(token: str) -> int | None:
    """The user id inside a valid token, or None if it's fake, edited or expired."""
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[settings.jwt_algorithm])
        return int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
