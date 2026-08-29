from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Project, ProjectSource, Run
from app.services.blobstore import default_blob_store
from app.services.leases import purge_run_ephemeral
from app.services.telemetry import forget_run


def purge_project(db: Session, project: Project) -> None:
    """Delete a project and every §14.1 child, blobs, Valkey keys, and OTel user logs."""
    store = default_blob_store()
    sources = db.query(ProjectSource).filter(ProjectSource.project_id == project.id).all()
    for source in sources:
        if source.blob_key:
            try:
                store.delete(source.blob_key)
            except Exception:
                pass
    runs = db.query(Run).filter(Run.project_id == project.id).all()
    for run in runs:
        purge_run_ephemeral(run.id)
        forget_run(run.id)
    db.delete(project)


def purge_unsaved_projects(db: Session, now: datetime | None = None) -> int:
    """Master doc §14.2 — auto-delete unsaved projects after a configurable period."""
    now = now or datetime.now(UTC)
    cutoff = now - timedelta(days=settings.aase_retention_days)
    stale = db.scalars(
        select(Project).where(Project.saved.is_(False), Project.created_at < cutoff)
    ).all()
    count = 0
    for project in stale:
        purge_project(db, project)
        count += 1
    return count
