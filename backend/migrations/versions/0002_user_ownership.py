"""Add nullable ownership columns and indexes, preserving existing records."""

from alembic import context, op
import sqlalchemy as sa

revision = "0002_user_ownership"
down_revision = "0001_existing_schema"
branch_labels = None
depends_on = None


def _add_owner_column(table_name: str) -> None:
    if context.is_offline_mode():
        # 0001 emits the complete base schema in offline mode, so the ownership
        # column and index are known not to exist in that generated fresh schema.
        op.add_column(table_name, sa.Column("user_id", sa.String(36), nullable=True))
        op.create_index(f"ix_{table_name}_user_id", table_name, ["user_id"], unique=False)
        return

    inspector = sa.inspect(op.get_bind())
    columns = {column["name"] for column in inspector.get_columns(table_name)}
    indexes = {index["name"] for index in inspector.get_indexes(table_name)}
    if "user_id" not in columns:
        op.add_column(table_name, sa.Column("user_id", sa.String(36), nullable=True))
    index_name = f"ix_{table_name}_user_id"
    if index_name not in indexes:
        op.create_index(index_name, table_name, ["user_id"], unique=False)


def upgrade() -> None:
    _add_owner_column("workflows")
    _add_owner_column("artifacts")


def downgrade() -> None:
    raise RuntimeError(
        "Ownership downgrade is disabled because dropping ownership metadata can expose user data."
    )
