from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Project


def purge_unsaved_projects(db: Session, now: datetime | None = None) -> int:
    """Master doc §14.2 — auto-delete unsaved projects after a configurable period."""
    now = now or datetime.now(UTC)
    cutoff = now - timedelta(days=settings.aase_retention_days)
    stale = db.scalars(
        select(Project).where(Project.saved.is_(False), Project.created_at < cutoff)
    ).all()
    count = 0
    for project in stale:
        db.delete(project)
        count += 1
    return count
