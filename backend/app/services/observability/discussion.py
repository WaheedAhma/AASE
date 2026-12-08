"""Read-only chronological discussion stream from persisted AgentEvent rows."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentEvent, Run
from app.services.observability.communications import COMMUNICATION_EVENT, _message_text
from app.services.observability.performance import _spec_map
from app.services.trust_gate.patterns import redact_secrets

DISCUSSION_EVENT_TYPES = frozenset({COMMUNICATION_EVENT, "conversation", "proposal", "critic"})
ALLOWED_TYPES = frozenset({"conversation", "communication", "proposal", "critique", "consensus"})
ALLOWED_STAGES = frozenset({"explore", "meeting", "decision"})
DEFAULT_LIMIT = 500
MAX_LIMIT = 1000
MAX_MESSAGE = 2000


def _safe_text(value: Any) -> str | None:
    if value in (None, ""):
        return None
    return redact_secrets(str(value)[:MAX_MESSAGE])


def _role(specs: dict[str, dict[str, Any]], agent_id: str | None) -> str | None:
    if not agent_id:
        return None
    info = specs.get(agent_id)
    if not info:
        return None
    role = info.get("role")
    return str(role) if role not in (None, "") else None


def _classify(row: AgentEvent) -> tuple[str, str]:
    payload = dict(row.payload or {})
    if row.event_type == COMMUNICATION_EVENT:
        return "communication", "explore"
    if row.event_type == "proposal":
        return "proposal", "decision"
    if row.event_type == "critic":
        return "critique", "decision"
    if payload.get("kind") == "consensus":
        return "consensus", "meeting"
    return "conversation", "meeting"


def _proposal_message(payload: dict[str, Any]) -> str | None:
    nested = payload.get("payload")
    if isinstance(nested, dict):
        return _safe_text(nested.get("summary") or nested.get("recommendation") or nested.get("text"))
    return _safe_text(payload.get("summary"))


def _critique_message(payload: dict[str, Any]) -> str | None:
    note = payload.get("no_defect_record")
    if note not in (None, ""):
        return _safe_text(note)
    defects = payload.get("defects")
    if not isinstance(defects, list) or not defects:
        return "Agent produced a critique."
    parts: list[str] = []
    for item in defects[:8]:
        if not isinstance(item, dict):
            continue
        defect = item.get("defect")
        name = item.get("item")
        if defect:
            parts.append(str(defect))
        elif name:
            parts.append(str(name))
    if not parts:
        return "Agent produced a critique."
    candidate_id = payload.get("candidate_id")
    prefix = f"Critique of candidate {candidate_id}: " if candidate_id else "Critique: "
    return _safe_text(prefix + " ".join(parts))


def _from_row(row: AgentEvent, run_id: str, specs: dict[str, dict[str, Any]]) -> dict[str, Any]:
    payload = dict(row.payload or {})
    type_name, stage = _classify(row)
    sender = row.agent_id or payload.get("speaker_id") or payload.get("sender_agent_id")
    sender_id = str(sender) if sender not in (None, "") else None
    receiver_id: str | None = None
    addressed_to = payload.get("addressed_to")
    message: str | None = None
    related = None
    round_no = payload.get("round")

    if type_name == "communication":
        receiver_id = str(payload.get("receiver") or "") or None
        inner = payload.get("payload") if isinstance(payload.get("payload"), dict) else {}
        message = _safe_text(_message_text(inner if isinstance(inner, dict) else {}))
        related = payload.get("message_id") or payload.get("trace_id")
        round_no = None
    elif type_name in {"conversation", "consensus"}:
        message = _safe_text(payload.get("text"))
        if addressed_to in (None, "", "all", "all_agents", "team"):
            receiver_id = None
        else:
            receiver_id = str(addressed_to)
    elif type_name == "proposal":
        receiver_id = str(payload.get("receiver") or "orchestrator")
        message = _proposal_message(payload)
        related = payload.get("message_id")
        nested = payload.get("payload")
        if related in (None, "") and isinstance(nested, dict):
            related = nested.get("message_id")
    else:
        receiver_id = None
        message = _critique_message(payload)
        related = payload.get("candidate_id")

    return {
        "event_id": row.id,
        "run_id": run_id,
        "timestamp": row.created_at.isoformat() if row.created_at else None,
        "type": type_name,
        "stage": stage,
        "sender_agent_id": sender_id,
        "sender_role": payload.get("speaker_role") or _role(specs, sender_id),
        "receiver_agent_id": receiver_id,
        "receiver_role": _role(specs, receiver_id),
        "message": message,
        "round": round_no,
        "related_event_id": str(related) if related not in (None, "") else None,
        "addressed_to": addressed_to if type_name in {"conversation", "consensus"} else None,
        "message_type": payload.get("message_type") if type_name == "communication" else None,
    }


def _matches_agent(item: dict[str, Any], agent_id: str) -> bool:
    return item.get("sender_agent_id") == agent_id or item.get("receiver_agent_id") == agent_id


def _participation(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    counts: dict[str, int] = {}
    for item in items:
        sender = item.get("sender_agent_id")
        if sender:
            counts[sender] = counts.get(sender, 0) + 1
    ranked = sorted(counts.items(), key=lambda pair: (-pair[1], pair[0]))
    return [{"agent_id": agent_id, "messages": count} for agent_id, count in ranked]


def _summary(items: list[dict[str, Any]]) -> dict[str, Any]:
    agents: set[str] = set()
    conversations = 0
    communications = 0
    proposals = 0
    critiques = 0
    consensus = 0
    for item in items:
        if item.get("sender_agent_id"):
            agents.add(str(item["sender_agent_id"]))
        if item.get("receiver_agent_id"):
            agents.add(str(item["receiver_agent_id"]))
        kind = item.get("type")
        if kind == "conversation":
            conversations += 1
        elif kind == "communication":
            communications += 1
        elif kind == "proposal":
            proposals += 1
        elif kind == "critique":
            critiques += 1
        elif kind == "consensus":
            consensus += 1
    return {
        "event_count": len(items),
        "participating_agents": len(agents),
        "conversations": conversations,
        "communications": communications,
        "proposals": proposals,
        "critiques": critiques,
        "consensus": consensus,
    }


def build_run_discussion(
    db: Session,
    run: Run,
    *,
    agent_id: str | None = None,
    type_name: str | None = None,
    stage: str | None = None,
    limit: int = DEFAULT_LIMIT,
    offset: int = 0,
) -> dict[str, Any]:
    rows = (
        db.query(AgentEvent)
        .filter(AgentEvent.run_id == run.id, AgentEvent.event_type.in_(DISCUSSION_EVENT_TYPES))
        .order_by(AgentEvent.created_at.asc(), AgentEvent.id.asc())
        .all()
    )
    specs = _spec_map(db, run.id)
    items = [_from_row(row, run.id, specs) for row in rows]
    summary = _summary(items)
    participation = _participation(items)

    filtered = items
    if agent_id:
        filtered = [item for item in filtered if _matches_agent(item, agent_id)]
    if type_name:
        wanted = type_name.strip().lower()
        if wanted in ALLOWED_TYPES:
            filtered = [item for item in filtered if item["type"] == wanted]
        else:
            filtered = []
    if stage:
        wanted_stage = stage.strip().lower()
        if wanted_stage in ALLOWED_STAGES:
            filtered = [item for item in filtered if item["stage"] == wanted_stage]
        else:
            filtered = []

    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), MAX_LIMIT)
    page = filtered[safe_offset : safe_offset + safe_limit]
    return {
        "run_id": run.id,
        "items": page,
        "summary": summary,
        "participation": participation,
        "filtered_count": len(filtered),
        "limit": safe_limit,
        "offset": safe_offset,
    }
