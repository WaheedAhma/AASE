"""Run-scoped agent replay timeline assembled from persisted observability. Read-only."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy.orm import Session

from app.models import Run
from app.services.observability.execution import EXECUTION_EVENT
from app.services.observability.live import AGENT_COMPLETED, AGENT_FAILED, AGENT_STARTED
from app.services.observability.trace import TRACE_TYPE_ORDER, build_agent_trace
from app.services.state_machine import RunState
from app.services.trust_gate.patterns import redact_secrets

DEFAULT_LIMIT = 200
MAX_LIMIT = 1000
REPLAY_NOTE = (
    "This timeline shows recorded activity for this agent. "
    "It does not represent hidden reasoning or unrecorded internal steps."
)
JOURNEY_STAGES = ("explore", "meeting", "decision", "synthesis")
_TYPE_RANK = {name: index for index, name in enumerate(TRACE_TYPE_ORDER)}
_EXPLORE_TYPES = frozenset({"memory_retrieval", "context_pack", "exploration"})
_MEETING_TYPES = frozenset({"conversation"})
_DECISION_TYPES = frozenset({"proposal", "critique"})
_COMM_TYPES = frozenset({"communication_sent", "communication_received"})
_SYNTHESIS_STATES = frozenset({RunState.SYNTHESIZING, RunState.DEGRADED_COMPLETE})
_META_DROP = frozenset({"formatted", "findings", "chunks", "content", "text", "prompt", "system_prompt"})


def _parse_ts(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=UTC)
    return parsed


def _status(item: dict[str, Any]) -> str | None:
    kind = str(item.get("type") or "")
    if kind == AGENT_STARTED:
        return "active"
    if kind == AGENT_COMPLETED:
        return "completed"
    if kind == AGENT_FAILED:
        return "failed"
    meta = item.get("metadata") or {}
    status = meta.get("status")
    if status not in (None, ""):
        return str(status)
    return None


def _safe_meta(metadata: dict[str, Any], type_name: str) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, value in (metadata or {}).items():
        if str(key).lower() in _META_DROP:
            continue
        out[str(key)] = value
    if type_name == "conversation":
        out.pop("text", None)
    return out


def _replay_item(item: dict[str, Any]) -> dict[str, Any]:
    return {
        "event_id": item.get("source_event_id"),
        "timestamp": item.get("timestamp"),
        "type": item.get("type"),
        "stage": item.get("stage"),
        "title": item.get("title"),
        "message": item.get("description"),
        "status": _status(item),
        "source": item.get("source_kind"),
        "category": item.get("category"),
        "metadata": _safe_meta(dict(item.get("metadata") or {}), str(item.get("type") or "")),
    }


def _sort_key(item: dict[str, Any]) -> tuple[str, int, str]:
    return (
        str(item.get("timestamp") or ""),
        _TYPE_RANK.get(str(item.get("type")), 99),
        str(item.get("event_id") or ""),
    )


def _matches_type(item: dict[str, Any], event_type: str | None) -> bool:
    if not event_type:
        return True
    wanted = event_type.strip()
    actual = str(item.get("type") or "")
    if wanted == "communication":
        return actual in _COMM_TYPES
    return actual == wanted


def _compact_journey(run: Run, items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    proven: set[str] = set()
    first_at: dict[str, str | None] = {}
    for item in items:
        stage = item.get("stage")
        kind = str(item.get("type") or "")
        ts = item.get("timestamp")
        if stage in JOURNEY_STAGES:
            proven.add(str(stage))
            first_at.setdefault(str(stage), ts)
        if kind in _EXPLORE_TYPES or (kind == AGENT_STARTED and stage == "explore"):
            proven.add("explore")
            first_at.setdefault("explore", ts)
        if kind in _MEETING_TYPES:
            proven.add("meeting")
            first_at.setdefault("meeting", ts)
        if kind in _DECISION_TYPES:
            proven.add("decision")
            first_at.setdefault("decision", ts)
        if stage == "synthesis":
            proven.add("synthesis")
            first_at.setdefault("synthesis", ts)
    try:
        state = RunState(run.state or "")
    except ValueError:
        state = None
    if state in _SYNTHESIS_STATES:
        proven.add("synthesis")
        first_at.setdefault("synthesis", None)
    titles = {"explore": "Explore", "meeting": "Meeting", "decision": "Decision", "synthesis": "Synthesis"}
    return [
        {
            "id": stage,
            "title": titles[stage],
            "occurred": stage in proven,
            "timestamp": first_at.get(stage) if stage in proven else None,
        }
        for stage in JOURNEY_STAGES
    ]


def _summary(items: list[dict[str, Any]]) -> dict[str, Any]:
    stamps = [item.get("timestamp") for item in items if item.get("timestamp")]
    return {
        "total_events": len(items),
        "first_event_at": min(stamps) if stamps else None,
        "last_event_at": max(stamps) if stamps else None,
        "exploration_events": sum(1 for item in items if item.get("type") == "exploration"),
        "conversation_events": sum(1 for item in items if item.get("type") == "conversation"),
        "communication_events": sum(1 for item in items if item.get("type") in _COMM_TYPES),
        "memory_retrieval_events": sum(1 for item in items if item.get("type") == "memory_retrieval"),
        "execution_events": sum(1 for item in items if item.get("type") == EXECUTION_EVENT),
        "model_calls": sum(1 for item in items if item.get("type") == "model_call"),
        "proposal_events": sum(1 for item in items if item.get("type") == "proposal"),
        "critique_events": sum(1 for item in items if item.get("type") == "critique"),
    }


def build_agent_replay(
    db: Session,
    run: Run,
    agent_id: str,
    *,
    limit: int = DEFAULT_LIMIT,
    offset: int = 0,
    event_type: str | None = None,
    stage: str | None = None,
    from_ts: str | None = None,
    to_ts: str | None = None,
) -> dict[str, Any] | None:
    pack = build_agent_trace(db, run, agent_id)
    if pack is None:
        return None
    items = [_replay_item(row) for row in pack.get("timeline") or []]
    items.sort(key=_sort_key)
    start = _parse_ts(from_ts)
    end = _parse_ts(to_ts)
    filtered: list[dict[str, Any]] = []
    for item in items:
        if not _matches_type(item, event_type):
            continue
        if stage and item.get("stage") != stage:
            continue
        stamp = _parse_ts(item.get("timestamp"))
        if start is not None:
            if stamp is None or stamp < start:
                continue
        if end is not None:
            if stamp is None or stamp > end:
                continue
        filtered.append(item)
    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), MAX_LIMIT)
    page = filtered[safe_offset : safe_offset + safe_limit]
    agent = dict(pack.get("agent") or {})
    viewpoint = agent.get("viewpoint")
    return {
        "run_id": run.id,
        "agent_id": agent_id,
        "role": agent.get("role"),
        "viewpoint": redact_secrets(str(viewpoint)) if viewpoint not in (None, "") else None,
        "memory_scope": agent.get("memory_scope"),
        "run_state": run.state,
        "note": REPLAY_NOTE,
        "timeline": page,
        "summary": _summary(items),
        "journey": _compact_journey(run, items),
        "filtered_count": len(filtered),
        "limit": safe_limit,
        "offset": safe_offset,
    }
