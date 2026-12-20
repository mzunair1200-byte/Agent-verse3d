"""What the API accepts and returns (Pydantic checks every request for us)."""
from datetime import datetime, timezone

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class SignupIn(BaseModel):
    username: str = Field(min_length=3, max_length=24, pattern=r"^[A-Za-z0-9_]+$")
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)

    @field_validator("password")
    @classmethod
    def fits_bcrypt(cls, v: str) -> str:
        # bcrypt only looks at the first 72 bytes; refuse longer ones instead of silently cutting them.
        if len(v.encode("utf-8")) > 72:
            raise ValueError("Password is too long (max 72 bytes)")
        return v


class LoginIn(BaseModel):
    login: str = Field(min_length=1, max_length=254, description="Username or email")
    password: str = Field(min_length=1, max_length=72)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    email: str
    created_at: datetime


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class RunSummary(BaseModel):
    """One row in the run history list (no report body, to keep the list small)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    task: str
    status: str
    tokens: int
    seconds: float
    created_at: datetime
    finished_at: datetime | None
    has_report: bool

    @field_validator("created_at", "finished_at")
    @classmethod
    def as_utc(cls, v: datetime | None) -> datetime | None:
        # SQLite forgets the time zone. Our times are always UTC, so say so; otherwise
        # the browser would read "17:05" as local time and show the wrong hour.
        return v.replace(tzinfo=timezone.utc) if v is not None and v.tzinfo is None else v


class RunOut(RunSummary):
    """A single run, with its report and saved events."""

    report: str
    error: str | None
    events: list[dict]
