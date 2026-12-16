"""Disable policy-less RLS left by the ownership migration."""

from alembic import op
import sqlalchemy as sa

revision = "0003_disable_unconfigured_rls"
down_revision = "0002_user_ownership"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if op.get_bind().dialect.name == "postgresql":
        for table_name in ("workflows", "artifacts", "alembic_version"):
            op.execute(sa.text(f"ALTER TABLE {table_name} DISABLE ROW LEVEL SECURITY"))


def downgrade() -> None:
    raise RuntimeError(
        "RLS cannot be re-enabled without configured policies; restore only after defining and testing them."
    )
