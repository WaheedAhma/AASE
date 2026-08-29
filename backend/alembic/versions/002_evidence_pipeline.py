"""Phase 2 tables: raw_candidate_evidence, project_sources, snapshot/provenance columns."""

from alembic import op
from sqlalchemy import inspect

from app.models import Base

revision = "002_evidence_pipeline"
down_revision = "001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)
    inspector = inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("runs")}
    if "snapshot_version" not in columns:
        op.execute("ALTER TABLE runs ADD COLUMN snapshot_version VARCHAR(64)")
    ev_cols = {col["name"] for col in inspector.get_columns("evidence_sources")}
    if "title" not in ev_cols:
        op.execute("ALTER TABLE evidence_sources ADD COLUMN title VARCHAR(512)")
    if "provenance" not in ev_cols:
        op.execute("ALTER TABLE evidence_sources ADD COLUMN provenance JSON")
    if bind.dialect.name == "postgresql":
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_evidence_sources_content_fts "
            "ON evidence_sources USING gin (to_tsvector('english', coalesce(content, '')))"
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_evidence_sources_content_fts")
    op.drop_table("raw_candidate_evidence")
    op.drop_table("project_sources")
