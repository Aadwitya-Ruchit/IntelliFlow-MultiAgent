"""Copy legacy SQLite workflow rows into an already migrated PostgreSQL database."""

import argparse
import asyncio
from pathlib import Path
from typing import Any

from sqlalchemy import MetaData, inspect, select
from sqlalchemy.engine import URL
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from app.core.config import settings
from app.db.session import normalize_database_url


async def _copy_rows(source: AsyncEngine, target: AsyncEngine) -> tuple[int, int]:
    source_tables: dict[str, Any] = {}
    target_tables: dict[str, Any] = {}
    async with source.connect() as connection:
        source_metadata = MetaData()
        await connection.run_sync(
            lambda sync: source_metadata.reflect(
                sync,
                only=[name for name in ("workflows", "artifacts") if name in inspect(sync).get_table_names()],
            )
        )
        source_tables = source_metadata.tables
        rows_by_table = {}
        for table_name in ("workflows", "artifacts"):
            table = source_tables.get(table_name)
            rows_by_table[table_name] = (
                [dict(row) for row in (await connection.execute(select(table))).mappings()]
                if table is not None else []
            )

    async with target.begin() as connection:
        target_metadata = MetaData()
        await connection.run_sync(
            lambda sync: target_metadata.reflect(
                sync,
                only=[name for name in ("workflows", "artifacts") if name in inspect(sync).get_table_names()],
            )
        )
        target_tables = target_metadata.tables
        for table_name in ("workflows", "artifacts"):
            if rows_by_table[table_name] and table_name not in target_tables:
                raise RuntimeError("Target PostgreSQL schema is missing migrated workflow tables.")

        for table_name in ("workflows", "artifacts"):
            rows = rows_by_table[table_name]
            table = target_tables.get(table_name)
            if not rows or table is None:
                continue
            ids = [row["id"] for row in rows]
            existing = set((await connection.execute(select(table.c.id).where(table.c.id.in_(ids)))).scalars())
            if existing:
                raise RuntimeError("Target contains matching workflow IDs; no rows were copied.")

        for table_name in ("workflows", "artifacts"):
            rows = rows_by_table[table_name]
            table = target_tables.get(table_name)
            if not rows or table is None:
                continue
            allowed_columns = set(table.c.keys())
            prepared = []
            for row in rows:
                unsupported_columns = set(row) - allowed_columns
                if unsupported_columns:
                    raise RuntimeError(
                        f"Source and destination schemas differ for {table_name}; no rows were copied."
                    )
                values = {key: value for key, value in row.items() if key in allowed_columns}
                if "user_id" in allowed_columns:
                    values.setdefault("user_id", None)
                prepared.append(values)
            await connection.execute(table.insert(), prepared)

    return len(rows_by_table["workflows"]), len(rows_by_table["artifacts"])


async def copy_sqlite_data(source_path: Path, target_database_url: str) -> tuple[int, int]:
    if not source_path.is_file():
        raise ValueError("Source SQLite database file does not exist.")
    source_url = normalize_database_url(
        URL.create("sqlite+aiosqlite", database=str(source_path.resolve())).render_as_string(hide_password=False)
    )
    target_url = normalize_database_url(target_database_url)
    if target_url.get_backend_name() != "postgresql":
        raise ValueError("The destination DATABASE_URL must use PostgreSQL.")
    source_engine = create_async_engine(source_url, pool_pre_ping=True)
    target_engine = create_async_engine(
        target_url,
        pool_pre_ping=True,
        pool_size=2,
        max_overflow=0,
        pool_recycle=1800,
    )
    try:
        return await _copy_rows(source_engine, target_engine)
    finally:
        await source_engine.dispose()
        await target_engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sqlite-path", type=Path, default=Path("./intelliflow.db"))
    args = parser.parse_args()
    copied_workflows, copied_artifacts = asyncio.run(
        copy_sqlite_data(args.sqlite_path, settings.database_url)
    )
    print(
        f"Copied {copied_workflows} workflows and {copied_artifacts} artifacts. "
        "Legacy rows without user ownership remain hidden from user-scoped API routes "
        "until ownership is reviewed and assigned through an authorized process."
    )


if __name__ == "__main__":
    main()
