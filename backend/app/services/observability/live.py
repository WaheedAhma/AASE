"""Broadcast agent lifecycle onto the existing run SSE stream (and persist metadata-only AgentEvents)."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentEvent, Run
from app.services.events import emit

AGENT_STARTED = "agent_started"
AGENT_COMPLETED = "agent_completed"
AGENT_FAILED = "agent_failed"
LIFECYCLE_EVENTS = frozenset({AGENT_STARTED, AGENT_COMPLETED, AGENT_FAILED})


def sse_stage(run: Run, *, agent_stage: str | None = None) -> str:
    if agent_stage in {"meeting", "conversation"}:
        return "conversation"
    state = str(run.state or "").strip()
    return state.lower() if state else "created"


def broadcast_agent_event(
    db: Session,
    run: Run,
    event_type: str,
    *,
    agent_id: str,
    role: str | None = None,
    persist: bool = True,
    extra: dict[str, Any] | None = None,
) -> AgentEvent | None:
    """Metadata-only. Never include prompts, secrets, or full agent output."""
    body: dict[str, Any] = {
        "agent_event": event_type,
        "agent_id": agent_id,
    }
    if role:
        body["role"] = role
    if extra:
        body.update(extra)
    row: AgentEvent | None = None
    if persist:
        row = AgentEvent(
            run_id=run.id,
            agent_id=agent_id,
            event_type=event_type,
            payload=body,
        )
        db.add(row)
    emit(db, run, sse_stage(run, agent_stage=str(body.get("agent_stage") or "") or None), body)
    return row
