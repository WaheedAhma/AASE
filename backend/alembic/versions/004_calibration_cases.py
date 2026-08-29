"""Add calibration_cases for ICS backtest groundwork."""

from alembic import op
import sqlalchemy as sa

revision = "004_calibration_cases"
down_revision = "003_evidence_freshness_pgvector"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "calibration_cases",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("case_key", sa.String(length=128), nullable=False, unique=True),
        sa.Column("domain", sa.String(length=64), nullable=False),
        sa.Column("problem_summary", sa.Text(), nullable=False),
        sa.Column("known_outcome", sa.Text(), nullable=False),
        sa.Column("source", sa.String(length=32), nullable=False, server_default="synthetic"),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("calibration_cases")
