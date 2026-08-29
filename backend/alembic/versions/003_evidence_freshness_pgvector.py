"""Freshness column and optional pgvector slot for trusted embeddings."""

from alembic import op
from sqlalchemy import inspect

revision = "003_evidence_freshness_pgvector"
down_revision = "002_evidence_pipeline"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("evidence_sources")}
    if "observed_at" not in columns:
        op.execute("ALTER TABLE evidence_sources ADD COLUMN observed_at TIMESTAMP")
    if bind.dialect.name == "postgresql":
        ev_cols = {col["name"] for col in inspect(bind).get_columns("evidence_sources")}
        if "embedding_vec" not in ev_cols:
            op.execute("ALTER TABLE evidence_sources ADD COLUMN embedding_vec vector(32)")
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_evidence_sources_embedding_hnsw "
            "ON evidence_sources USING hnsw (embedding_vec vector_cosine_ops)"
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_evidence_sources_embedding_hnsw")
        op.execute("ALTER TABLE evidence_sources DROP COLUMN IF EXISTS embedding_vec")
    inspector = inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("evidence_sources")}
    if "observed_at" in columns:
        op.execute("ALTER TABLE evidence_sources DROP COLUMN observed_at")
