
import sqlite3
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import URL
from sqlalchemy.ext.asyncio import create_async_engine

from app.db.models import Base
from app.db.session import normalize_database_url
from app.main import _get_expected_migration_revision
from scripts.copy_sqlite_data import _copy_rows


BACKEND_DIR = Path(__file__).resolve().parents[1]


def _run_upgrade(database_url: str) -> None:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("sqlalchemy.url", database_url.replace("%", "%%"))
    config.attributes["use_config_url"] = True
    command.upgrade(config, "head")


def test_postgres_url_uses_asyncpg_ssl_and_decodes_special_password_characters():
    url = normalize_database_url(
        "postgresql://pilot-user:p%40ss%3Aword%2F%3F%23@pooler.example.test:5432/postgres?sslmode=require"
    )
    assert url.drivername == "postgresql+asyncpg"
    assert url.password == "p@ss:word/?#"
    assert url.query["ssl"] == "require"
    assert "sslmode" not in url.query


def test_sqlite_remains_supported_as_the_local_async_database():
    url = normalize_database_url("sqlite:///./intelliflow.db")
    assert url.drivername == "sqlite+aiosqlite"
    assert url.database == "./intelliflow.db"


def test_migrations_create_a_new_schema_with_ownership_columns(tmp_path):
    db_path = tmp_path / "new.db"
    url = URL.create(
        "sqlite+aiosqlite",
        database=str(db_path),
    ).render_as_string(hide_password=False)

    _run_upgrade(url)

    engine = create_engine(f"sqlite:///{db_path}")
    try:
        inspector = inspect(engine)

        assert {
            "workflows",
            "artifacts",
            "conversations",
            "chat_messages",
            "activity_records",
            "alembic_version",
        }.issubset(inspector.get_table_names())

        assert "user_id" in {
            column["name"]
            for column in inspector.get_columns("workflows")
        }
        assert "user_id" in {
            column["name"]
            for column in inspector.get_columns("artifacts")
        }

        for table_name in ("workflows", "artifacts", "conversations", "chat_messages", "activity_records"):
            model_columns = set(
                Base.metadata.tables[table_name].columns.keys()
            )
            migrated_columns = {
                column["name"]
                for column in inspector.get_columns(table_name)
            }

            assert migrated_columns == model_columns
            assert f"ix_{table_name}_user_id" in {
                index["name"]
                for index in inspector.get_indexes(table_name)
            }

    finally:
        engine.dispose()


def test_alembic_migration_order_is_linear_and_expected():
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    scripts = ScriptDirectory.from_config(config)

    assert scripts.get_current_head() == "0004_chat_history_persistence"
    assert (
        scripts.get_revision("0004_chat_history_persistence").down_revision
        == "0003_disable_unconfigured_rls"
    )
    assert (
        scripts.get_revision("0003_disable_unconfigured_rls").down_revision
        == "0002_user_ownership"
    )
    assert (
        scripts.get_revision("0002_user_ownership").down_revision
        == "0001_existing_schema"
    )
    assert scripts.get_revision("0001_existing_schema").down_revision is None


def test_application_uses_current_alembic_head_for_production_check():
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    scripts = ScriptDirectory.from_config(config)

    assert (
        _get_expected_migration_revision()
        == scripts.get_current_head()
    )


def test_postgresql_offline_sql_creates_fresh_owned_schema_without_rls():
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option(
        "sqlalchemy.url",
        "postgresql+asyncpg://migration-test:unused@localhost/testdb",
    )
    config.attributes["use_config_url"] = True
    output = StringIO()

    with redirect_stdout(output):
        command.upgrade(config, "head", sql=True)

    sql = output.getvalue()

    assert "CREATE TABLE workflows" in sql
    assert "CREATE TABLE artifacts" in sql
    assert "ALTER TABLE workflows ADD COLUMN user_id VARCHAR(36)" in sql
    assert "ALTER TABLE artifacts ADD COLUMN user_id VARCHAR(36)" in sql
    assert "CREATE INDEX ix_workflows_user_id ON workflows (user_id)" in sql
    assert "CREATE INDEX ix_artifacts_user_id ON artifacts (user_id)" in sql
    assert "ENABLE ROW LEVEL SECURITY" not in sql
    assert "ALTER TABLE workflows DISABLE ROW LEVEL SECURITY" in sql
    assert "ALTER TABLE artifacts DISABLE ROW LEVEL SECURITY" in sql
    assert "ALTER TABLE alembic_version DISABLE ROW LEVEL SECURITY" in sql


def test_ownership_migration_is_idempotent_for_existing_owner_columns(tmp_path):
    db_path = tmp_path / "already-owned.db"

    with sqlite3.connect(db_path) as connection:
        connection.executescript(
            """CREATE TABLE workflows (
              id VARCHAR(64) PRIMARY KEY, title VARCHAR(255) NOT NULL DEFAULT '',
              goal_prompt TEXT NOT NULL, status VARCHAR(32) NOT NULL DEFAULT 'idle',
              active_stage VARCHAR(128) NOT NULL DEFAULT '', elapsed_time VARCHAR(32) NOT NULL DEFAULT '00m 00s',
              total_tokens INTEGER NOT NULL DEFAULT 0, confidence_score FLOAT NOT NULL DEFAULT 0,
              agents_state_json JSON, activity_events_json JSON,
              created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, completed_at DATETIME,
              user_id VARCHAR(36)
            );
            CREATE TABLE artifacts (
              id VARCHAR(64) PRIMARY KEY, workflow_id VARCHAR(64) NOT NULL UNIQUE,
              title VARCHAR(255) NOT NULL DEFAULT '', sections_json JSON NOT NULL,
              markdown_content TEXT NOT NULL DEFAULT '', verified_status VARCHAR(32) NOT NULL DEFAULT 'pending',
              created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, user_id VARCHAR(36),
              FOREIGN KEY(workflow_id) REFERENCES workflows(id) ON DELETE CASCADE
            );
            CREATE INDEX ix_workflows_user_id ON workflows (user_id);
            CREATE INDEX ix_artifacts_user_id ON artifacts (user_id);
            CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL PRIMARY KEY);
            INSERT INTO alembic_version (version_num) VALUES ('0001_existing_schema');"""
        )

    url = URL.create(
        "sqlite+aiosqlite",
        database=str(db_path),
    ).render_as_string(hide_password=False)

    _run_upgrade(url)

    engine = create_engine(f"sqlite:///{db_path}")
    try:
        inspector = inspect(engine)

        assert len([
            column
            for column in inspector.get_columns("workflows")
            if column["name"] == "user_id"
        ]) == 1

        assert len([
            column
            for column in inspector.get_columns("artifacts")
            if column["name"] == "user_id"
        ]) == 1

        assert [
            revision["name"]
            for revision in inspector.get_indexes("workflows")
        ].count("ix_workflows_user_id") == 1

        assert [
            revision["name"]
            for revision in inspector.get_indexes("artifacts")
        ].count("ix_artifacts_user_id") == 1

    finally:
        engine.dispose()


def test_legacy_sqlite_upgrade_preserves_rows_and_marks_them_unowned(tmp_path):
    db_path = tmp_path / "legacy.db"

    with sqlite3.connect(db_path) as connection:
        connection.execute(
            """CREATE TABLE workflows (
              id VARCHAR(64) PRIMARY KEY, title VARCHAR(255) NOT NULL DEFAULT '',
              goal_prompt TEXT NOT NULL, status VARCHAR(32) NOT NULL DEFAULT 'idle',
              active_stage VARCHAR(128) NOT NULL DEFAULT '', elapsed_time VARCHAR(32) NOT NULL DEFAULT '00m 00s',
              total_tokens INTEGER NOT NULL DEFAULT 0, confidence_score FLOAT NOT NULL DEFAULT 0,
              agents_state_json JSON, activity_events_json JSON,
              created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, completed_at DATETIME
            )"""
        )

        connection.execute(
            "INSERT INTO workflows (id, title, goal_prompt, status) VALUES (?, ?, ?, ?)",
            (
                "wf-legacy-1",
                "Legacy",
                "Preserve this local record",
                "completed",
            ),
        )

    url = URL.create(
        "sqlite+aiosqlite",
        database=str(db_path),
    ).render_as_string(hide_password=False)

    _run_upgrade(url)

    engine = create_engine(f"sqlite:///{db_path}")
    try:
        with engine.connect() as connection:
            row = connection.execute(
                text(
                    "SELECT id, goal_prompt, user_id "
                    "FROM workflows WHERE id = 'wf-legacy-1'"
                )
            ).one()

            assert row == (
                "wf-legacy-1",
                "Preserve this local record",
                None,
            )

            assert connection.execute(
                text("SELECT COUNT(*) FROM artifacts")
            ).scalar_one() == 0

    finally:
        engine.dispose()


async def test_sqlite_copy_helper_preserves_legacy_workflow_and_artifact_rows(
    tmp_path,
):
    source_path = tmp_path / "source.db"

    with sqlite3.connect(source_path) as connection:
        connection.executescript(
            """CREATE TABLE workflows (
              id VARCHAR(64) PRIMARY KEY, title VARCHAR(255) NOT NULL, goal_prompt TEXT NOT NULL,
              status VARCHAR(32) NOT NULL, active_stage VARCHAR(128) NOT NULL,
              elapsed_time VARCHAR(32) NOT NULL, total_tokens INTEGER NOT NULL,
              confidence_score FLOAT NOT NULL, agents_state_json JSON, activity_events_json JSON,
              created_at DATETIME NOT NULL, completed_at DATETIME
            );
            CREATE TABLE artifacts (
              id VARCHAR(64) PRIMARY KEY, workflow_id VARCHAR(64) NOT NULL UNIQUE,
              title VARCHAR(255) NOT NULL, sections_json JSON NOT NULL,
              markdown_content TEXT NOT NULL, verified_status VARCHAR(32) NOT NULL,
              created_at DATETIME NOT NULL
            );"""
        )

        connection.execute(
            "INSERT INTO workflows VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, NULL)",
            (
                "wf-copy-1",
                "Legacy title",
                "Legacy objective",
                "completed",
                "done",
                "00m 01s",
                7,
                65.0,
                "{}",
                "[]",
            ),
        )

        connection.execute(
            "INSERT INTO artifacts VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)",
            (
                "art-copy-1",
                "wf-copy-1",
                "Legacy artifact",
                "[]",
                "Report",
                "pending",
            ),
        )

    source = create_async_engine(
        URL.create("sqlite+aiosqlite", database=str(source_path))
    )
    target = create_async_engine("sqlite+aiosqlite:///:memory:")

    try:
        async with target.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)

        assert await _copy_rows(source, target) == (1, 1)

        async with target.connect() as connection:
            owners = await connection.execute(
                text("SELECT user_id FROM workflows WHERE id = 'wf-copy-1'")
            )

            assert owners.scalar_one() is None

            assert (
                await connection.execute(
                    text("SELECT title FROM artifacts")
                )
            ).scalar_one() == "Legacy artifact"

    finally:
        await source.dispose()
        await target.dispose()
