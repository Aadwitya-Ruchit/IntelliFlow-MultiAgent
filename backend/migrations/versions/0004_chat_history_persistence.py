"""Add conversations, chat_messages, and activity_records tables for Direct Chat & unified activity persistence."""

from alembic import context, op
import sqlalchemy as sa

revision = "0004_chat_history_persistence"
down_revision = "0003_disable_unconfigured_rls"
branch_labels = None
depends_on = None


def _existing_tables() -> set[str]:
    if context.is_offline_mode():
        return set()
    return set(sa.inspect(op.get_bind()).get_table_names())


def upgrade() -> None:
    tables = _existing_tables()

    if "conversations" not in tables:
        op.create_table(
            "conversations",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("user_id", sa.String(36), nullable=True),
            sa.Column("title", sa.String(255), nullable=False, server_default=""),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_conversations_user_id", "conversations", ["user_id"], unique=False)
        op.create_index("ix_conversations_updated_at", "conversations", ["updated_at"], unique=False)

    if "chat_messages" not in tables:
        op.create_table(
            "chat_messages",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column(
                "conversation_id",
                sa.String(64),
                sa.ForeignKey("conversations.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("user_id", sa.String(36), nullable=True),
            sa.Column("role", sa.String(16), nullable=False),
            sa.Column("content", sa.Text(), nullable=False, server_default=""),
            sa.Column("execution_mode", sa.String(32), nullable=False, server_default="direct_chat"),
            sa.Column("status", sa.String(32), nullable=False, server_default="completed"),
            sa.Column("intent", sa.String(64), nullable=True),
            sa.Column(
                "workflow_id",
                sa.String(64),
                sa.ForeignKey("workflows.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("provider", sa.String(32), nullable=True),
            sa.Column("model", sa.String(128), nullable=True),
            sa.Column("tokens_used", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("latency_ms", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("error_message", sa.Text(), nullable=True),
            sa.Column("metadata_json", sa.JSON(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_chat_messages_conversation_id", "chat_messages", ["conversation_id"], unique=False)
        op.create_index("ix_chat_messages_user_id", "chat_messages", ["user_id"], unique=False)
        op.create_index("ix_chat_messages_workflow_id", "chat_messages", ["workflow_id"], unique=False)
        op.create_index("ix_chat_messages_created_at", "chat_messages", ["created_at"], unique=False)

    if "activity_records" not in tables:
        op.create_table(
            "activity_records",
            sa.Column("id", sa.String(64), primary_key=True),
            sa.Column("user_id", sa.String(36), nullable=True),
            sa.Column("execution_type", sa.String(32), nullable=False, server_default="direct_chat"),
            sa.Column("conversation_id", sa.String(64), nullable=True),
            sa.Column("workflow_id", sa.String(64), nullable=True),
            sa.Column("title", sa.String(255), nullable=False, server_default=""),
            sa.Column("prompt_preview", sa.Text(), nullable=False, server_default=""),
            sa.Column("status", sa.String(32), nullable=False, server_default="completed"),
            sa.Column("intent", sa.String(64), nullable=True),
            sa.Column("duration", sa.String(32), nullable=False, server_default="0ms"),
            sa.Column("tokens_used", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("events_json", sa.JSON(), nullable=False),
            sa.Column("details_json", sa.JSON(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_activity_records_user_id", "activity_records", ["user_id"], unique=False)
        op.create_index("ix_activity_records_conversation_id", "activity_records", ["conversation_id"], unique=False)
        op.create_index("ix_activity_records_workflow_id", "activity_records", ["workflow_id"], unique=False)
        op.create_index("ix_activity_records_created_at", "activity_records", ["created_at"], unique=False)

    if not context.is_offline_mode() and op.get_bind().dialect.name == "postgresql":
        for table_name in ("conversations", "chat_messages", "activity_records"):
            op.execute(sa.text(f"ALTER TABLE {table_name} DISABLE ROW LEVEL SECURITY"))


def downgrade() -> None:
    raise RuntimeError(
        "Chat history migration downgrade is disabled to preserve conversation and activity audit data."
    )
