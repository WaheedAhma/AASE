"""Explicit degradation helpers. Context.md rule 9 / master doc §23."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentEvent, Run
from app.services.events import emit
from app.services.telemetry import record_reliability


def flag(db: Session, run: Run, kind: str, detail: dict[str, Any] | None = None) -> None:
    payload = {"kind": kind, **(detail or {})}
    db.add(AgentEvent(run_id=run.id, event_type="degradation", payload=payload))
    emit(db, run, "degradation", payload)
    record_reliability(kind)


def evidence_limitation(db: Session, run: Run, reason: str) -> None:
    flag(db, run, "evidence_limitation", {"reason": reason})
