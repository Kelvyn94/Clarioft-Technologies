import os
from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


class Base(DeclarativeBase):
    pass


_engine = None
_session_factory = None


def get_database_url() -> str:
    # Require a dedicated Marketing Studio database; never fall back to another app database.
    url = os.getenv("MARKETING_DATABASE_URL", "").strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url.removeprefix("postgres://")
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url.removeprefix("postgresql://")
    return url


def configure_database(url: str | None = None, *, reset: bool = False) -> None:
    global _engine, _session_factory
    if _engine is not None and not reset:
        return
    if _engine is not None:
        _engine.dispose()
    database_url = url or get_database_url()
    if not database_url:
        _engine = None
        _session_factory = None
        return
    options = {"pool_pre_ping": True}
    if database_url.startswith("sqlite"):
        options["connect_args"] = {"check_same_thread": False}
    _engine = create_engine(database_url, **options)
    _session_factory = sessionmaker(bind=_engine, autoflush=False, expire_on_commit=False)


def get_session_factory():
    if _session_factory is None:
        configure_database()
    return _session_factory


def get_db() -> Generator[Session, None, None]:
    factory = get_session_factory()
    if factory is None:
        from fastapi import HTTPException
        raise HTTPException(status_code=503, detail="Marketing database is not configured.")
    db = factory()
    try:
        yield db
    finally:
        db.close()
