"""Database access.

The backend connects with a privileged Postgres role (it bypasses RLS), so every query that touches
user data MUST filter by the authenticated user's id or be behind an admin check. All SQL uses bound
parameters; never interpolate user input into SQL text.
"""
from collections.abc import Iterator
from typing import Any

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Connection, Engine

from app.core.config import get_settings

_engine: Engine | None = None


def _normalise_url(url: str) -> str:
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


def get_engine() -> Engine:
    global _engine
    if _engine is None:
        _engine = create_engine(
            _normalise_url(get_settings().database_url),
            pool_pre_ping=True,
            pool_size=5,
            max_overflow=5,
            # Supabase's transaction pooler (port 6543) does not support prepared statements.
            connect_args={"prepare_threshold": None},
        )
    return _engine


def get_db() -> Iterator[Connection]:
    """One transaction per request: committed on success, rolled back on any exception."""
    with get_engine().begin() as conn:
        yield conn


def rows(conn: Connection, sql: str, **params: Any) -> list[dict]:
    return [dict(r) for r in conn.execute(text(sql), params).mappings().all()]


def row(conn: Connection, sql: str, **params: Any) -> dict | None:
    r = conn.execute(text(sql), params).mappings().first()
    return dict(r) if r else None


def scalar(conn: Connection, sql: str, **params: Any) -> Any:
    return conn.execute(text(sql), params).scalar()


def execute(conn: Connection, sql: str, **params: Any) -> int:
    return conn.execute(text(sql), params).rowcount
