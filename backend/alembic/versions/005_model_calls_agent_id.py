"""Add optional agent_id on model_calls for attribution (no routing change)."""

from alembic import op
import sqlalchemy as sa

revision = "005_model_calls_agent_id"
down_revision = "004_calibration_cases"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "model_calls" not in inspector.get_table_names():
        return
    columns = {col["name"] for col in inspector.get_columns("model_calls")}
    if "agent_id" not in columns:
        op.add_column("model_calls", sa.Column("agent_id", sa.String(length=128), nullable=True))
    indexes = {idx["name"] for idx in inspector.get_indexes("model_calls")}
    if "ix_model_calls_agent_id" not in indexes:
        op.create_index("ix_model_calls_agent_id", "model_calls", ["agent_id"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "model_calls" not in inspector.get_table_names():
        return
    indexes = {idx["name"] for idx in inspector.get_indexes("model_calls")}
    if "ix_model_calls_agent_id" in indexes:
        op.drop_index("ix_model_calls_agent_id", table_name="model_calls")
    columns = {col["name"] for col in inspector.get_columns("model_calls")}
    if "agent_id" in columns:
        op.drop_column("model_calls", "agent_id")
