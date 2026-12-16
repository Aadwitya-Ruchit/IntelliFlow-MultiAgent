
"""
IntelliFlow Backend — Application Entry Point
"""

from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncGenerator

from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.engine import make_url

from app.api.v1 import api_router
from app.core.auth import SupabaseJWKSCache
from app.core.config import settings
from app.core.concurrency import WorkflowConcurrencyLimiter
from app.core.logging import logger, sanitize_log_detail, setup_logging
from app.db import engine, migrate_db


def _safe_database_target(database_url: str) -> str:
    """Return database dialect and host only; never log credentials or database paths."""
    try:
        parsed = make_url(database_url)
        dialect = parsed.get_backend_name()
        return f"{dialect}://{parsed.host}" if parsed.host else dialect
    except Exception:
        return "unrecognized database configuration"


def _get_expected_migration_revision() -> str:
    """Read the latest revision defined in the local Alembic migration scripts."""
    backend_dir = Path(__file__).resolve().parents[1]
    alembic_config = Config(str(backend_dir / "alembic.ini"))
    return ScriptDirectory.from_config(alembic_config).get_current_head()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Application lifespan: startup → yield → shutdown."""
    effective_debug = (
        settings.app_debug
        and settings.app_env.casefold() not in {"production", "prod"}
    )

    setup_logging(debug=effective_debug)

    logger.info(
        "Starting %s v%s [%s]",
        settings.app_name,
        settings.app_version,
        settings.app_env,
    )

    if settings.app_env.casefold() not in {"production", "prod"}:
        # Apply upgrades automatically only in development.
        # Production uses an explicit deployment migration step.
        try:
            await migrate_db()
        except Exception as err:
            logger.error(
                "Database initialization failed (%s): %s",
                type(err).__name__,
                sanitize_log_detail(err),
            )
            raise RuntimeError(
                "Database initialization failed; check sanitized server logs."
            ) from None

        logger.info(
            "Database initialized (%s)",
            _safe_database_target(settings.database_url),
        )

    else:
        if not settings.supabase_url:
            raise RuntimeError(
                "Configure Supabase authentication before starting production."
            )

        try:
            expected_revision = _get_expected_migration_revision()

            async with engine.connect() as connection:
                revision = await connection.run_sync(
                    lambda sync: MigrationContext.configure(
                        sync
                    ).get_current_revision()
                )

            if revision != expected_revision:
                raise RuntimeError(
                    "Database migration is not current"
                )

        except Exception as err:
            logger.error(
                "Production database migration check failed (%s): %s",
                type(err).__name__,
                sanitize_log_detail(err),
            )
            raise RuntimeError(
                "Apply the current Alembic migrations before starting production."
            ) from None

        logger.info(
            "Production database schema is current (%s)",
            _safe_database_target(settings.database_url),
        )

    yield

    await engine.dispose()

    logger.info("Shutting down %s", settings.app_name)


def create_app() -> FastAPI:
    """Application factory."""
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="AI-powered workflow automation and intelligence platform.",
        debug=(
            settings.app_debug
            and settings.app_env.casefold() not in {"production", "prod"}
        ),
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    app.state.workflow_limiter = WorkflowConcurrencyLimiter(
        settings.max_concurrent_workflows
    )
    app.state.supabase_jwks = SupabaseJWKSCache()

    # ── CORS ──────────────────────────────────────────────
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "Authorization"],
    )

    # ── Routers ───────────────────────────────────────────
    app.include_router(api_router, prefix="/api/v1")

    return app


app = create_app()
