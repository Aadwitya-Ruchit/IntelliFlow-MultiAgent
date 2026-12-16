"""Adopt or create the pre-ownership workflow schema without dropping legacy data."""

from alembic import context, op
import sqlalchemy as sa

revision = "0001_existing_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Offline SQL has no database to inspect. In that mode the generated script
    # represents a fresh database; online mode retains the adoption checks.
    tables = (
        set()
        if context.is_offline_mode()
        else set(sa.inspect(op.get_bind()).get_table_names())
    )
    if "workflows" not in tables:
        op.create_table(
            "workflows",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("title", sa.String(255), nullable=False, server_default=""),
            sa.Column("goal_prompt", sa.Text(), nullable=False),
            sa.Column("status", sa.String(32), nullable=False, server_default="idle"),
            sa.Column("active_stage", sa.String(128), nullable=False, server_default=""),
            sa.Column("elapsed_time", sa.String(32), nullable=False, server_default="00m 00s"),
            sa.Column("total_tokens", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("confidence_score", sa.Float(), nullable=False, server_default="0"),
            sa.Column("agents_state_json", sa.JSON(), nullable=True),
            sa.Column("activity_events_json", sa.JSON(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        )
    if "artifacts" not in tables:
        op.create_table(
            "artifacts",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("workflow_id", sa.String(64), sa.ForeignKey("workflows.id", ondelete="CASCADE"), nullable=False, unique=True),
            sa.Column("title", sa.String(255), nullable=False, server_default=""),
            sa.Column("sections_json", sa.JSON(), nullable=False),
            sa.Column("markdown_content", sa.Text(), nullable=False, server_default=""),
            sa.Column("verified_status", sa.String(32), nullable=False, server_default="pending"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )


def downgrade() -> None:
    raise RuntimeError(
        "This adoption migration is intentionally non-destructive; restore from a verified backup instead."
    )
