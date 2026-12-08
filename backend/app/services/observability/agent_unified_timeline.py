"""Unified agent observability timeline. Read-only composition of persisted records."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import AgentMemory, FinalOutput, ModelCall, Project, Run
from app.services.observability.communications import build_run_communications
from app.services.observability.replay import MAX_LIMIT as REPLAY_MAX, build_agent_replay
from app.services.observability.agent_trust import _run_trust_gate
from app.services.trust_gate.patterns import redact_secrets

NOTE = (
    "Unified agent timeline shows recorded observable activity across this run. "
    "It does not measure intelligence, ranking, or causal responsibility."
)
PRIVACY_NOTE = "Only observable metadata is shown. Private reasoning and content are excluded."
RELATED_NOTE = "Related observable record"
EMPTY_TIMELINE = "No recorded observability events for this view."
EMPTY_AGENTS = "No recorded agents for this run."
EMPTY_RESULT = "Final result is not available yet."
RESULT_AVAILABLE = "Final result available"
LIVE_NOTE = "The run is still in progress. Observability data may change."
CATEGORIES = (
    "activity",
    "research",
    "evidence",
    "memory",
    "communication",
    "execution",
    "model_call",
    "conversation",
    "contribution",
    "decision",
    "trust",
    "impact",
    "result",
)
PRIMARY_MAP = {
    "exploration": "research",
    "steer": "activity",
    "conversation": "conversation",
    "context_pack": "evidence",
    "memory_retrieval": "memory",
    "communication": "communication",
    "communication_sent": "communication",
    "communication_received": "communication",
    "execution": "execution",
    "agent_started": "execution",
    "agent_completed": "execution",
    "agent_failed": "execution",
    "proposal": "decision",
    "critique": "decision",
    "critic": "decision",
    "model_call": "model_call",
    "trust_gate": "trust",
    "result": "result",
    "final_output": "result",
}
SOURCE_FOR: dict[str, frozenset[str]] = {
    "activity": frozenset({"exploration", "steer", "conversation"}),
    "research": frozenset({"exploration", "context_pack"}),
    "evidence": frozenset({"context_pack"}),
    "memory": frozenset({"memory_retrieval", "memory_stored"}),
    "communication": frozenset({"communication", "communication_sent", "communication_received"}),
    "execution": frozenset({"execution", "agent_started", "agent_completed", "agent_failed"}),
    "model_call": frozenset({"model_call"}),
    "conversation": frozenset({"conversation"}),
    "contribution": frozenset({"exploration", "proposal", "critic", "critique"}),
    "decision": frozenset({"proposal", "critic", "critique"}),
    "trust": frozenset({"trust_gate"}),
    "impact": frozenset({"exploration", "proposal", "critic", "critique"}),
    "result": frozenset({"result", "final_output"}),
}
TITLES = {
    "activity": "Agent exploration activity",
    "research": "Research context recorded",
    "evidence": "Evidence reference recorded",
    "memory": "Memory record stored",
    "communication": "Communication recorded",
    "execution": "Execution activity recorded",
    "model_call": "Model call recorded",
    "conversation": "Conversation activity recorded",
    "contribution": "Observable contribution record",
    "decision": "Proposal recorded",
    "trust": "Trust-gate telemetry recorded",
    "impact": "Observable impact record",
    "result": "Final result available",
}
TITLE_BY_TYPE = {
    "steer": "Recorded activity",
    "memory_retrieval": "Memory retrieval recorded",
    "critique": "Critique activity recorded",
    "critic": "Critique activity recorded",
}


class UnifiedTimelineNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _redact(value: Any) -> Any:
    if isinstance(value, str):
        return redact_secrets(value)
    return value


def _iso(value: Any) -> str | None:
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def _aware(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _parse_ts(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return _aware(datetime.fromisoformat(value.replace("Z", "+00:00")))
    except ValueError:
        return None


def _in_range(stamp: str | None, start: datetime | None, end: datetime | None) -> bool:
    parsed = _parse_ts(stamp)
    if start is not None and (parsed is None or parsed < start):
        return False
    if end is not None and (parsed is None or parsed > end):
        return False
    return True


def _title(category: str, event_type: str) -> str:
    if event_type in TITLE_BY_TYPE:
        return TITLE_BY_TYPE[event_type]
    return TITLES.get(category, "Recorded activity")


def _row(
    *,
    timestamp: str | None,
    agent_id: str | None,
    category: str,
    event_id: str,
    event_type: str | None = None,
    status: str | None = None,
    related_event_id: str | None = None,
    related_source_id: str | None = None,
    related_memory_id: str | None = None,
    related_candidate_id: str | None = None,
    communication_id: str | None = None,
    model: str | None = None,
    sender_agent_id: str | None = None,
    receiver_agent_id: str | None = None,
    counts: dict[str, Any] | None = None,
) -> dict[str, Any]:
    item = {
        "id": f"{category}:{event_id}",
        "timestamp": timestamp,
        "agent_id": agent_id,
        "category": category,
        "event_id": str(event_id),
        "event_type": event_type,
        "title": _title(category, str(event_type or "")),
        "status": _redact(status) if isinstance(status, str) else status,
        "related_event_id": str(related_event_id) if related_event_id else str(event_id),
        "related_source_id": _redact(related_source_id) if related_source_id else None,
        "related_memory_id": related_memory_id,
        "related_candidate_id": related_candidate_id,
        "communication_id": communication_id,
        "model": _redact(model) if model else None,
        "sender_agent_id": sender_agent_id,
        "receiver_agent_id": receiver_agent_id,
        "counts": counts or None,
        "note": RELATED_NOTE,
    }
    return item


def _categories_for(event_type: str, requested: str | None) -> list[str]:
    if requested:
        allowed = SOURCE_FOR.get(requested, frozenset())
        return [requested] if event_type in allowed else []
    primary = PRIMARY_MAP.get(event_type)
    return [primary] if primary else []


def _href(project_id: str, run_id: str, path: str, agent_id: str | None, event_id: str | None = None) -> str:
    base = f"/workspace/{project_id}/runs/{quote(run_id)}{path}"
    if not agent_id:
        return base
    query = f"?agent={quote(agent_id)}"
    if event_id:
        query += f"&event={quote(str(event_id))}"
    return f"{base}{query}"


def _navigation(project_id: str, run_id: str, agent_id: str | None, event_id: str | None) -> list[dict[str, str]]:
    agents = f"/workspace/{project_id}/runs/{quote(run_id)}/agents"
    q = f"?agent={quote(agent_id)}" if agent_id else ""
    event_q = f"{q}&event={quote(str(event_id))}" if agent_id and event_id else q
    return [
        {"label": "Observability Overview", "href": f"{agents}/overview{q}"},
        {"label": "Activity", "href": f"{agents}/activity{event_q}"},
        {"label": "Collaboration", "href": f"{agents}/collaboration{q}"},
        {"label": "Conversation Timeline", "href": f"{agents}/conversation-timeline{event_q}"},
        {"label": "Research", "href": f"{agents}/research{q}"},
        {"label": "Evidence & Data", "href": f"{agents}/evidence{q}"},
        {"label": "Memory", "href": f"{agents}/memory{q}"},
        {"label": "Execution", "href": f"{agents}/execution{q}"},
        {"label": "Performance", "href": f"{agents}/performance{q}"},
        {"label": "Trust", "href": f"{agents}/trust{q}"},
        {"label": "Contribution", "href": f"{agents}/contribution{q}"},
        {"label": "Decision", "href": f"{agents}/decision{q}"},
        {"label": "Impact", "href": f"{agents}/impact{q}"},
        {"label": "Final Run Result", "href": f"/workspace/{project_id}/runs/{quote(run_id)}"},
    ]


def build_agent_unified_timeline(
    db: Session,
    project: Project,
    run: Run,
    *,
    agent_id: str | None = None,
    event_id: str | None = None,
    from_ts: str | None = None,
    to_ts: str | None = None,
    category: str | None = None,
    limit: int = 200,
    offset: int = 0,
) -> dict[str, Any]:
    from app.services.observability.agent_activity import ActivityNotFound, build_agent_activity_workspace

    if run.project_id != project.id:
        raise UnifiedTimelineNotFound("run not found")
    if event_id and not agent_id:
        raise UnifiedTimelineNotFound("event not found for this agent")
    try:
        pack = build_agent_activity_workspace(db, project, run, agent_id=agent_id, event_id=event_id)
    except ActivityNotFound as exc:
        raise UnifiedTimelineNotFound(exc.detail) from exc

    live = bool((pack.get("run") or {}).get("live"))
    terminal = bool((pack.get("run") or {}).get("terminal"))
    start = _parse_ts(from_ts)
    end = _parse_ts(to_ts)
    agents_out = [
        {
            "agent_id": card.get("agent_id"),
            "role": _redact(card.get("role")) if isinstance(card.get("role"), str) else card.get("role"),
            "viewpoint": _redact(card.get("viewpoint")) if isinstance(card.get("viewpoint"), str) else card.get("viewpoint"),
        }
        for card in pack.get("agents") or []
    ]
    agents_out.sort(key=lambda row: str(row.get("agent_id") or ""))
    target_ids = [agent_id] if agent_id else [str(row["agent_id"]) for row in agents_out if row.get("agent_id")]

    rows: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    types_present: set[str] = set()

    def _add(item: dict[str, Any]) -> None:
        key = (str(item.get("category") or ""), str(item.get("event_id") or item.get("id") or ""))
        if not key[1] or key in seen:
            return
        if not _in_range(item.get("timestamp"), start, end):
            return
        seen.add(key)
        rows.append(item)

    for aid in target_ids:
        replay = build_agent_replay(db, run, aid, limit=REPLAY_MAX, offset=0) or {}
        for item in replay.get("timeline") or []:
            event_type = str(item.get("type") or "")
            types_present.add(event_type)
            event_key = item.get("event_id") or item.get("source_event_id")
            if not event_key:
                continue
            meta = dict(item.get("metadata") or {})
            counts: dict[str, Any] = {}
            if meta.get("evidence_ref_count") is not None:
                counts["evidence_ref_count"] = meta.get("evidence_ref_count")
            if meta.get("context_source_count") is not None:
                counts["source_count"] = meta.get("context_source_count")
            if meta.get("duration_ms") is not None:
                counts["duration_ms"] = meta.get("duration_ms")
            candidate = meta.get("candidate_id")
            source_ids = meta.get("source_ids") or meta.get("source_id")
            source_id = None
            if isinstance(source_ids, list) and source_ids:
                source_id = str(source_ids[0])
            elif source_ids:
                source_id = str(source_ids)
            for cat in _categories_for(event_type, category):
                _add(
                    _row(
                        timestamp=item.get("timestamp"),
                        agent_id=aid,
                        category=cat,
                        event_id=str(event_key),
                        event_type=event_type,
                        status=item.get("status"),
                        related_candidate_id=str(candidate) if candidate else None,
                        related_source_id=source_id,
                        counts=counts or None,
                    )
                )

    for item in build_run_communications(db, run).get("communications") or []:
        types_present.add("communication")
        sender = item.get("sender_agent_id")
        receiver = item.get("receiver_agent_id") or item.get("receiver")
        if agent_id and sender != agent_id and receiver != agent_id:
            continue
        event_key = item.get("event_id") or item.get("message_id") or item.get("communication_id")
        if not event_key:
            continue
        for cat in _categories_for("communication", category):
            _add(
                _row(
                    timestamp=item.get("timestamp"),
                    agent_id=sender,
                    category=cat,
                    event_id=str(event_key),
                    event_type="communication",
                    related_event_id=item.get("event_id") or item.get("related_event_id"),
                    communication_id=str(item.get("message_id") or item.get("communication_id") or event_key),
                    sender_agent_id=sender,
                    receiver_agent_id=receiver,
                )
            )

    calls = db.query(ModelCall).filter(ModelCall.run_id == run.id, ModelCall.agent_id.isnot(None))
    if agent_id:
        calls = calls.filter(ModelCall.agent_id == agent_id)
    for row in calls.order_by(ModelCall.created_at.asc(), ModelCall.id.asc()).all():
        if not row.agent_id:
            continue
        types_present.add("model_call")
        for cat in _categories_for("model_call", category):
            _add(
                _row(
                    timestamp=_iso(row.created_at),
                    agent_id=row.agent_id,
                    category=cat,
                    event_id=row.id,
                    event_type="model_call",
                    model=row.model_alias,
                )
            )

    memories = db.query(AgentMemory).filter(AgentMemory.run_id == run.id)
    if agent_id:
        memories = memories.filter(AgentMemory.agent_id == agent_id)
    for row in memories.order_by(AgentMemory.created_at.asc(), AgentMemory.id.asc()).all():
        types_present.add("memory_stored")
        for cat in _categories_for("memory_stored", category):
            _add(
                _row(
                    timestamp=_iso(row.created_at),
                    agent_id=row.agent_id,
                    category=cat,
                    event_id=row.id,
                    event_type="memory_stored",
                    related_memory_id=row.id,
                    related_source_id=row.source_id,
                    status=_redact(row.memory_scope) if row.memory_scope else None,
                )
            )

    if not agent_id:
        trust = _run_trust_gate(db, run)
        if trust.get("available") and trust.get("event_id"):
            types_present.add("trust_gate")
            for cat in _categories_for("trust_gate", category):
                _add(
                    _row(
                        timestamp=trust.get("timestamp"),
                        agent_id=None,
                        category=cat,
                        event_id=str(trust["event_id"]),
                        event_type="trust_gate",
                        status="run",
                    )
                )

    result_row = db.query(FinalOutput).filter(FinalOutput.run_id == run.id).first()
    if result_row is not None:
        types_present.add("result")
        for cat in _categories_for("result", category):
            _add(
                _row(
                    timestamp=_iso(result_row.created_at),
                    agent_id=None,
                    category=cat,
                    event_id=result_row.id,
                    event_type="result",
                    status=RESULT_AVAILABLE,
                )
            )

    if event_id:
        rows = [
            item
            for item in rows
            if str(item.get("event_id")) == str(event_id) or str(item.get("related_event_id")) == str(event_id)
        ]

    rows.sort(key=lambda item: (str(item.get("timestamp") or ""), str(item.get("id") or "")))
    available = sorted(
        cat for cat, sources in SOURCE_FOR.items() if any(event_type in sources for event_type in types_present)
    )
    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), 1000)
    page = rows[safe_offset : safe_offset + safe_limit]
    selected_event = None
    if event_id:
        selected_event = next((item for item in page if str(item.get("event_id")) == str(event_id)), None)
        if selected_event is None:
            source = pack.get("selected_event") or {}
            selected_event = {
                "id": f"activity:{event_id}",
                "timestamp": source.get("timestamp"),
                "agent_id": agent_id,
                "category": PRIMARY_MAP.get(str(source.get("event_type") or source.get("type") or ""), "activity"),
                "event_id": event_id,
                "event_type": source.get("event_type") or source.get("type"),
                "title": "Recorded activity",
                "status": source.get("status"),
                "related_event_id": event_id,
                "related_source_id": None,
                "related_memory_id": None,
                "related_candidate_id": None,
                "communication_id": None,
                "model": None,
                "sender_agent_id": None,
                "receiver_agent_id": None,
                "counts": None,
                "note": PRIVACY_NOTE,
            }

    return {
        "note": NOTE,
        "privacy_note": PRIVACY_NOTE,
        "related_note": RELATED_NOTE,
        "live_note": LIVE_NOTE,
        "empty_timeline": EMPTY_TIMELINE,
        "empty_agents": EMPTY_AGENTS,
        "empty_result": EMPTY_RESULT,
        "project_id": project.id,
        "run": pack.get("run"),
        "agent_id": agent_id,
        "agents": agents_out,
        "available_categories": available,
        "category": category,
        "timeline": page,
        "selected_event": selected_event,
        "final_result": {
            "available": result_row is not None,
            "status": RESULT_AVAILABLE if result_row is not None else EMPTY_RESULT,
            "href": f"/workspace/{project.id}/runs/{quote(run.id)}",
            "note": LIVE_NOTE if live and not terminal else (RESULT_AVAILABLE if result_row is not None else EMPTY_RESULT),
            "output_id": result_row.id if result_row is not None else None,
            "recorded_at": _iso(result_row.created_at) if result_row is not None else None,
        },
        "navigation": _navigation(project.id, run.id, agent_id, event_id),
        "live": live,
        "empty_state": None if rows else EMPTY_TIMELINE,
        "limit": safe_limit,
        "offset": safe_offset,
        "total": len(rows),
    }
