"""Persistent per-agent memory table."""

from alembic import op
import sqlalchemy as sa

revision = "006_agent_memories"
down_revision = "005_model_calls_agent_id"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "agent_memories",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("project_id", sa.String(length=36), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("run_id", sa.String(length=36), sa.ForeignKey("runs.id", ondelete="CASCADE"), nullable=True),
        sa.Column("agent_id", sa.String(length=128), nullable=False),
        sa.Column("memory_scope", sa.String(length=16), nullable=False),
        sa.Column("memory_type", sa.String(length=32), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("source_type", sa.String(length=32), nullable=True),
        sa.Column("source_id", sa.String(length=128), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_agent_memories_project_id", "agent_memories", ["project_id"])
    op.create_index("ix_agent_memories_run_id", "agent_memories", ["run_id"])
    op.create_index("ix_agent_memories_agent_id", "agent_memories", ["agent_id"])
    op.create_index("ix_agent_memories_memory_scope", "agent_memories", ["memory_scope"])
    op.create_index("ix_agent_memories_created_at", "agent_memories", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_agent_memories_created_at", table_name="agent_memories")
    op.drop_index("ix_agent_memories_memory_scope", table_name="agent_memories")
    op.drop_index("ix_agent_memories_agent_id", table_name="agent_memories")
    op.drop_index("ix_agent_memories_run_id", table_name="agent_memories")
    op.drop_index("ix_agent_memories_project_id", table_name="agent_memories")
    op.drop_table("agent_memories")
