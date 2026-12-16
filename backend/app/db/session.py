"""
IntelliFlow Backend — Database Session & Engine Configuration
"""

import asyncio
from pathlib import Path
from typing import AsyncGenerator, Optional
from alembic import command
from alembic.config import Config
from sqlalchemy import event
from sqlalchemy.engine import URL, make_url
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import settings
from app.db.models import Base


def normalize_database_url(raw_url: str) -> URL:
    """Parse supported database URLs and configure async drivers/required Postgres TLS."""
    url = make_url(raw_url)
    backend = url.get_backend_name()
    if backend == "postgresql":
        if url.drivername == "postgresql":
            url = url.set(drivername="postgresql+asyncpg")
        elif url.drivername != "postgresql+asyncpg":
            raise ValueError("PostgreSQL DATABASE_URL must use the asyncpg driver.")
        query = dict(url.query)
        query.pop("sslmode", None)
        query["ssl"] = "require"
        return url.set(query=query)
    if backend == "sqlite":
        if url.drivername == "sqlite":
            url = url.set(drivername="sqlite+aiosqlite")
        elif url.drivername != "sqlite+aiosqlite":
            raise ValueError("SQLite DATABASE_URL must use the aiosqlite driver.")
        return url
    raise ValueError("DATABASE_URL must use PostgreSQL or SQLite.")

# Create default async engine from settings
database_url = normalize_database_url(settings.database_url)
engine_options = {"echo": False, "future": True, "pool_pre_ping": True}
if database_url.get_backend_name() == "postgresql":
    engine_options.update(
        pool_size=5,
        max_overflow=5,
        pool_timeout=30,
        pool_recycle=1800,
    )
engine = create_async_engine(database_url, **engine_options)

# Enable WAL mode for SQLite when using SQLite URLs
if database_url.get_backend_name() == "sqlite":
    @event.listens_for(engine.sync_engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.close()

# Async session factory
async_session_factory = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def init_db(target_engine: Optional[AsyncEngine] = None) -> None:
    """Initialize database tables idempotently."""
    db_engine = target_engine or engine
    async with db_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def migrate_db() -> None:
    """Apply Alembic upgrades in a worker thread for local development startup."""
    config = Config(str(Path(__file__).resolve().parents[2] / "alembic.ini"))
    rendered_url = database_url.render_as_string(hide_password=False)
    config.set_main_option("sqlalchemy.url", rendered_url.replace("%", "%%"))
    config.attributes["use_config_url"] = True
    await asyncio.to_thread(command.upgrade, config, "head")


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency for yielding database sessions."""
    async with async_session_factory() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()
