"""Persist actual MessageBus envelopes as AgentEvent rows (event_type=communication)."""

from __future__ import annotations

import logging
from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentEvent, Run
from app.schemas.contracts import AgentMessage

log = logging.getLogger("aase.observability.communication")

COMMUNICATION_EVENT = "communication"


def _message_text(payload: dict[str, Any]) -> str | None:
    for key in ("recommendation", "summary", "text", "note"):
        value = payload.get(key)
        if value not in (None, ""):
            return str(value)
    return None


def persist_bus_message(db: Session, run_id: str, message: AgentMessage) -> None:
    inner = dict(message.payload or {})
    db.add(
        AgentEvent(
            run_id=run_id,
            agent_id=message.sender_agent_id,
            event_type=COMMUNICATION_EVENT,
            payload={
                "message_id": str(message.message_id),
                "receiver": message.receiver,
                "message_type": message.message_type,
                "payload_schema": message.payload_schema,
                "trace_id": message.trace_id,
                "idempotency_key": message.idempotency_key,
                "payload": inner,
            },
        )
    )


def persist_bus_messages(db: Session, run_id: str, messages: list[AgentMessage]) -> int:
    stored = 0
    for message in messages:
        try:
            persist_bus_message(db, run_id, message)
            stored += 1
        except Exception:
            log.exception(
                "communication observability persist failed message_id=%s run_id=%s",
                getattr(message, "message_id", None),
                run_id,
            )
    return stored


def serialize_communication(run_id: str, row: AgentEvent) -> dict[str, Any]:
    payload = dict(row.payload or {})
    inner = payload.get("payload")
    inner_dict = inner if isinstance(inner, dict) else {}
    receiver = payload.get("receiver")
    return {
        "event_id": row.id,
        "run_id": run_id,
        "message_id": payload.get("message_id"),
        "sender_agent_id": row.agent_id,
        "receiver": receiver,
        "receiver_agent_id": receiver,
        "message_type": payload.get("message_type"),
        "timestamp": row.created_at.isoformat() if row.created_at else None,
        "message": _message_text(inner_dict),
        "trace_id": payload.get("trace_id"),
        "payload": inner_dict,
        "envelope": payload,
    }


def build_run_communications(db: Session, run: Run) -> dict[str, Any]:
    rows = (
        db.query(AgentEvent)
        .filter(AgentEvent.run_id == run.id, AgentEvent.event_type == COMMUNICATION_EVENT)
        .order_by(AgentEvent.created_at.asc())
        .all()
    )
    communications = [serialize_communication(run.id, row) for row in rows]
    agents: set[str] = set()
    for item in communications:
        if item["sender_agent_id"]:
            agents.add(str(item["sender_agent_id"]))
        if item["receiver"]:
            agents.add(str(item["receiver"]))
    return {
        "run_id": run.id,
        "communications": communications,
        "summary": {
            "total_messages": len(communications),
            "agent_count": len(agents),
        },
    }


def build_agent_communications(db: Session, run: Run, agent_id: str) -> dict[str, Any]:
    pack = build_run_communications(db, run)
    filtered = [
        item
        for item in pack["communications"]
        if item.get("sender_agent_id") == agent_id or item.get("receiver") == agent_id
    ]
    return {
        "run_id": run.id,
        "agent_id": agent_id,
        "communications": filtered,
        "summary": {
            "total_messages": len(filtered),
            "agent_count": 1,
        },
    }
