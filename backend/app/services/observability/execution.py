"""Persist measured agent execution windows as AgentEvent rows (event_type=execution)."""

from __future__ import annotations

import logging
from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentEvent

log = logging.getLogger("aase.observability.execution")

EXECUTION_EVENT = "execution"


def persist_execution_event(db: Session, run_id: str, agent_id: str, payload: dict[str, Any]) -> None:
    db.add(
        AgentEvent(
            run_id=run_id,
            agent_id=agent_id,
            event_type=EXECUTION_EVENT,
            payload=payload,
        )
    )


def persist_execution_events(db: Session, run_id: str, rows: list[tuple[str, dict[str, Any]]]) -> int:
    stored = 0
    for agent_id, payload in rows:
        try:
            persist_execution_event(db, run_id, agent_id, payload)
            stored += 1
        except Exception:
            log.exception(
                "execution observability persist failed agent_id=%s run_id=%s",
                agent_id,
                run_id,
            )
    return stored
