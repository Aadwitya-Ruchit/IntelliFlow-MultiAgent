
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

import app.main as main_module
from app.core.config import settings


class FakeConnection:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc_value, traceback):
        return False

    async def run_sync(self, callback):
        return callback(object())


class FakeEngine:
    def __init__(self):
        self.disposed = False

    def connect(self):
        return FakeConnection()

    async def dispose(self):
        self.disposed = True


class FailingConnection:
    async def __aenter__(self):
        raise OSError("Simulated database connection failure")

    async def __aexit__(self, exc_type, exc_value, traceback):
        return False


class FailingEngine(FakeEngine):
    def connect(self):
        return FailingConnection()


def configure_production(monkeypatch, database_revision="0003_disable_unconfigured_rls"):
    fake_engine = FakeEngine()

    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "app_debug", False)
    monkeypatch.setattr(
        settings,
        "supabase_url",
        "https://pilot-project.supabase.co",
    )

    monkeypatch.setattr(main_module, "engine", fake_engine)
    monkeypatch.setattr(main_module, "setup_logging", lambda **kwargs: None)

    monkeypatch.setattr(
        main_module,
        "_get_expected_migration_revision",
        lambda: "0003_disable_unconfigured_rls",
    )

    monkeypatch.setattr(
        main_module.MigrationContext,
        "configure",
        lambda connection: SimpleNamespace(
            get_current_revision=lambda: database_revision
        ),
    )

    return fake_engine


@pytest.mark.asyncio
async def test_production_startup_succeeds_when_migrations_are_current(monkeypatch):
    fake_engine = configure_production(monkeypatch)

    async with main_module.lifespan(main_module.app):
        assert fake_engine.disposed is False

    assert fake_engine.disposed is True


@pytest.mark.asyncio
async def test_production_startup_rejects_outdated_database_revision(monkeypatch):
    configure_production(
        monkeypatch,
        database_revision="0002_user_ownership",
    )

    with pytest.raises(
        RuntimeError,
        match="Apply the current Alembic migrations",
    ):
        async with main_module.lifespan(main_module.app):
            pass


@pytest.mark.asyncio
async def test_production_startup_requires_supabase_configuration(monkeypatch):
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "supabase_url", None)
    monkeypatch.setattr(main_module, "setup_logging", lambda **kwargs: None)

    with pytest.raises(
        RuntimeError,
        match="Configure Supabase authentication",
    ):
        async with main_module.lifespan(main_module.app):
            pass


@pytest.mark.asyncio
async def test_production_startup_handles_database_connection_failure(monkeypatch):
    configure_production(monkeypatch)

    monkeypatch.setattr(
        main_module,
        "engine",
        FailingEngine(),
    )

    with pytest.raises(
        RuntimeError,
        match="Apply the current Alembic migrations",
    ):
        async with main_module.lifespan(main_module.app):
            pass
