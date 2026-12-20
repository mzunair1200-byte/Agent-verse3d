"""Sign up, log in, and 'who am I?'."""
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from .. import limits
from ..db import get_db
from ..deps import get_current_user
from ..models import User
from ..schemas import LoginIn, SignupIn, TokenOut, UserOut
from ..security import DUMMY_HASH, create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])


def _token_for(user: User) -> TokenOut:
    return TokenOut(access_token=create_access_token(user.id), user=UserOut.model_validate(user))


@router.post("/signup", response_model=TokenOut, status_code=status.HTTP_201_CREATED)
def signup(body: SignupIn, request: Request, db: Session = Depends(get_db)) -> TokenOut:
    ip = limits.client_ip(request)
    limits.stop_if_limited(
        (limits.signup_by_ip, ip), (limits.signup_tries_by_ip, ip), (limits.signup_total, limits.EVERYONE)
    )
    limits.signup_tries_by_ip.hit(ip)
    email = body.email.lower()
    # Usernames are unique ignoring case ("Zunair" and "zunair" are the same person).
    taken = db.scalar(
        select(User).where(or_(func.lower(User.username) == body.username.lower(), User.email == email))
    )
    if taken:
        field = "username" if taken.username.lower() == body.username.lower() else "email"
        raise HTTPException(status.HTTP_409_CONFLICT, detail=f"That {field} is already taken")
    user = User(username=body.username, email=email, password_hash=hash_password(body.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    limits.signup_by_ip.hit(ip)  # only accounts that were really created count
    limits.signup_total.hit(limits.EVERYONE)
    return _token_for(user)


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, request: Request, db: Session = Depends(get_db)) -> TokenOut:
    who = body.login.strip().lower()
    ip = limits.client_ip(request)
    limits.stop_if_limited((limits.login_by_ip, ip), (limits.login_failures, who))
    limits.login_by_ip.hit(ip)
    user = db.scalar(select(User).where(or_(func.lower(User.username) == who, User.email == who)))
    # Always run a bcrypt check, even for unknown users, so timing gives nothing away.
    ok = verify_password(body.password, user.password_hash if user else DUMMY_HASH)
    if not user or not ok:
        limits.login_failures.hit(who)
        # Same message either way: don't tell attackers which usernames exist.
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Wrong username/email or password")
    return _token_for(user)


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)) -> User:
    return user
