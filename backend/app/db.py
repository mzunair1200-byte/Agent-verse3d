"""Database setup (SQLAlchemy 2 + SQLite by default)."""
from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import settings

# SQLite needs check_same_thread=False because FastAPI may use a session from another thread.
# PostgreSQL: no prepared statements, because hosted databases often sit behind a connection pooler
# that can give each query a different connection.
_connect_args = (
    {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {"prepare_threshold": None}
)
# pool_pre_ping: hosted databases close idle connections, so check one still works before using it.
engine = create_engine(settings.database_url, connect_args=_connect_args, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def init_db() -> None:
    """Create the tables if they don't exist yet."""
    from . import models  # noqa: F401  (registers the models on Base)

    Base.metadata.create_all(engine)


def get_db() -> Iterator[Session]:
    """FastAPI dependency: one database session per request, always closed afterwards."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
