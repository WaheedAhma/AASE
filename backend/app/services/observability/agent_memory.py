"""Agent memory transparency. Read-only composition of persisted memory metadata."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import AgentMemory, Project, Run
from app.services.observability.communications import build_run_communications
from app.services.trust_gate.patterns import redact_secrets

NOTE = (
    "Agent memory shows persisted memory metadata for the selected agent on this run. "
    "It does not measure intelligence, reasoning quality, or memory quality."
)
MEMORY_NOTE = "Memory content is private; only observable metadata is shown."
COMM_NOTE = "Message content is private; observable routing metadata is shown."
EVENT_NOTE = "Only observable metadata is shown. Hidden reasoning and private content are excluded."
OWNERSHIP_NOTE = "Only memory records belonging to the selected agent and run are shown."
RELATED_NOTE = "Related observable event"
EMPTY_AGENTS = "No recorded agents for this run."
EMPTY_ACTIVITY = "No recorded memory activity for this agent."
EMPTY_RETRIEVAL = "No recorded memory retrieval for this agent."
EMPTY_STORED_NO_RETRIEVAL = "Memory is stored, but no recorded retrieval events exist for this agent."
EMPTY_RETRIEVAL_NO_STORED = (
    "Memory retrieval telemetry is available, but stored memory records are not available for this run."
)
RESEARCH_SOURCE_TYPES = frozenset({"exploration", "context_pack", "research", "finding"})


class MemoryNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _redact(value: Any) -> Any:
    if isinstance(value, str):
        return redact_secrets(value)
    return value


def _safe_id(value: Any) -> str | None:
    if value in (None, ""):
        return None
    text = redact_secrets(str(value))
    return text or None


def _parse_ts(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _in_range(stamp: str | None, start: datetime | None, end: datetime | None) -> bool:
    parsed = _parse_ts(stamp)
    if start is not None and (parsed is None or parsed < start):
        return False
    if end is not None and (parsed is None or parsed > end):
        return False
    return True


def _safe_comm(item: dict[str, Any]) -> dict[str, Any]:
    communication_id = item.get("message_id") or item.get("communication_id") or item.get("event_id")
    return {
        "communication_id": _safe_id(communication_id),
        "timestamp": item.get("timestamp"),
        "sender_agent_id": item.get("sender_agent_id"),
        "receiver_agent_id": item.get("receiver_agent_id") or item.get("receiver"),
        "communication_type": item.get("message_type") or item.get("communication_type"),
        "related_event_id": item.get("event_id") or item.get("related_event_id"),
        "note": RELATED_NOTE,
    }


def _related_links(
    project_id: str,
    run_id: str,
    agent_id: str | None,
    event_id: str | None,
    communication_id: str | None,
) -> list[dict[str, str]]:
    base = f"/workspace/{project_id}/runs/{quote(run_id)}"
    agents = f"{base}/agents"
    q = f"?agent={quote(agent_id)}" if agent_id else ""
    links: list[dict[str, str]] = []
    if agent_id:
        links.extend(
            [
                {"label": "View Agent Profile", "href": f"{agents}/profile{q}"},
                {"label": "View Agent Transparency", "href": f"{agents}/transparency{q}"},
                {"label": "View Agent Activity", "href": f"{agents}/activity{q}"},
                {"label": "View Agent Research", "href": f"{agents}/research{q}"},
                {"label": "View Agent Collaboration", "href": f"{agents}/collaboration{q}"},
                {"label": "View Agent Performance", "href": f"{agents}/performance{q}"},
                {"label": "View Agent Decision", "href": f"{agents}/decision{q}"},
                {"label": "View Contribution", "href": f"{agents}{q}#agent-contribution"},
                {"label": "View Impact", "href": f"{agents}{q}#agent-impact"},
            ]
        )
    if event_id and agent_id:
        links.append(
            {
                "label": "View Event",
                "href": f"{agents}/replay?agent={quote(agent_id)}&event={quote(str(event_id))}",
            }
        )
    if communication_id:
        href = f"{agents}/collaboration"
        if agent_id:
            href += f"?agent={quote(agent_id)}&communication={quote(str(communication_id))}"
        links.append({"label": "View Communication", "href": href})
    return links


def _stored_records(db: Session, project: Project, run: Run, agent_id: str) -> list[AgentMemory]:
    return (
        db.query(AgentMemory)
        .filter(
            AgentMemory.project_id == project.id,
            AgentMemory.run_id == run.id,
            AgentMemory.agent_id == agent_id,
        )
        .order_by(AgentMemory.created_at.asc(), AgentMemory.id.asc())
        .all()
    )


def _retrievals(replay: dict[str, Any], agent_id: str) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for item in replay.get("timeline") or []:
        if item.get("type") != "memory_retrieval":
            continue
        event_id = item.get("event_id") or item.get("source_event_id")
        if not event_id:
            continue
        meta = dict(item.get("metadata") or {})
        ids = meta.get("memory_ids") if isinstance(meta.get("memory_ids"), list) else []
        safe_ids = [_safe_id(value) for value in ids]
        out.append(
            {
                "event_id": str(event_id),
                "timestamp": item.get("timestamp"),
                "agent_id": agent_id,
                "memory_ids": [value for value in safe_ids if value],
                "retrieval_count": meta.get("memory_count"),
                "stage": item.get("stage"),
                "status": item.get("status"),
                "source_kind": item.get("source") or item.get("source_kind"),
                "category": "Memory Retrieved",
            }
        )
    out.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("event_id") or "")))
    return out


def build_agent_memory_transparency(
    db: Session,
    project: Project,
    run: Run,
    *,
    agent_id: str | None = None,
    memory_id: str | None = None,
    event_id: str | None = None,
    source_type: str | None = None,
    scope: str | None = None,
    from_ts: str | None = None,
    to_ts: str | None = None,
    limit: int = 200,
    offset: int = 0,
) -> dict[str, Any]:
    from app.services.observability.agent_activity import ActivityNotFound, build_agent_activity_workspace
    from app.services.observability.replay import MAX_LIMIT as REPLAY_MAX, build_agent_replay

    if run.project_id != project.id:
        raise MemoryNotFound("run not found")
    if memory_id and not agent_id:
        raise MemoryNotFound("memory not found")
    if event_id and not agent_id:
        raise MemoryNotFound("event not found")
    try:
        pack = build_agent_activity_workspace(db, project, run, agent_id=agent_id, event_id=event_id)
    except ActivityNotFound as exc:
        raise MemoryNotFound(exc.detail) from exc

    start = _parse_ts(from_ts)
    end = _parse_ts(to_ts)
    raw_comms = [_safe_comm(item) for item in (build_run_communications(db, run).get("communications") or [])]
    agents_out: list[dict[str, Any]] = []
    for card in pack.get("agents") or []:
        aid = card["agent_id"]
        stored = _stored_records(db, project, run, aid)
        replay = build_agent_replay(db, run, aid, limit=REPLAY_MAX, offset=0) or {}
        retrievals = _retrievals(replay, aid)
        agents_out.append(
            {
                "agent_id": aid,
                "role": _redact(card.get("role")) if isinstance(card.get("role"), str) else card.get("role"),
                "viewpoint": _redact(card.get("viewpoint")) if isinstance(card.get("viewpoint"), str) else card.get("viewpoint"),
                "memory_scope": card.get("memory_scope"),
                "memory_count": len(stored),
                "memory_stored_count": len(stored),
                "memory_used_count": None,
                "memory_retrieval_count": len(retrievals),
            }
        )
    agents_out.sort(key=lambda row: str(row["agent_id"]))
    selected_card = next((row for row in agents_out if row["agent_id"] == agent_id), None) if agent_id else None

    records: list[dict[str, Any]] = []
    retrievals: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = []
    research_links: list[dict[str, Any]] = []
    comm_links: list[dict[str, Any]] = []
    selected_memory = None
    selected_event = None

    if agent_id:
        stored_rows = _stored_records(db, project, run, agent_id)
        replay = build_agent_replay(db, run, agent_id, limit=REPLAY_MAX, offset=0) or {}
        retrievals = _retrievals(replay, agent_id)
        retrieval_ids: dict[str, int] = {}
        for item in retrievals:
            for mid in item.get("memory_ids") or []:
                retrieval_ids[str(mid)] = retrieval_ids.get(str(mid), 0) + 1
        has_retrieval_telemetry = bool(retrievals)
        persisted_event_ids = {
            str(item.get("event_id") or item.get("source_event_id"))
            for item in replay.get("timeline") or []
            if item.get("event_id") or item.get("source_event_id")
        }
        research_event_ids = {
            str(item.get("event_id") or item.get("source_event_id"))
            for item in replay.get("timeline") or []
            if item.get("type") in {"exploration", "context_pack"}
            and (item.get("event_id") or item.get("source_event_id"))
        }
        for row in stored_rows:
            if source_type and str(row.source_type or "") != source_type:
                continue
            if scope and str(row.memory_scope or "") != scope:
                continue
            stamp = _iso(row.created_at)
            if not _in_range(stamp, start, end):
                continue
            related_source = _safe_id(row.source_id)
            related_event = related_source if related_source in persisted_event_ids else None
            record = {
                "memory_id": row.id,
                "agent_id": row.agent_id,
                "run_id": row.run_id,
                "project_id": row.project_id,
                "timestamp": stamp,
                "created_at": stamp,
                "scope": _redact(row.memory_scope) if isinstance(row.memory_scope, str) else row.memory_scope,
                "memory_type": _redact(row.memory_type) if isinstance(row.memory_type, str) else row.memory_type,
                "source_type": _redact(row.source_type) if isinstance(row.source_type, str) else row.source_type,
                "related_event_id": related_event,
                "related_source_id": related_source,
                "stored": True,
                "used_count": None,
                "retrieval_count": retrieval_ids.get(row.id) if has_retrieval_telemetry else None,
            }
            records.append(record)
            timeline.append(
                {
                    "timestamp": stamp,
                    "category": "Memory Stored",
                    "event_id": None,
                    "memory_ids": [row.id],
                    "stage": None,
                    "status": "recorded",
                    "memory_id": row.id,
                }
            )
            if row.source_type in RESEARCH_SOURCE_TYPES or (related_event and related_event in research_event_ids):
                research_links.append(
                    {
                        "research_event_id": related_event if related_event in research_event_ids else None,
                        "source_id": related_source,
                        "timestamp": stamp,
                        "evidence_reference_count": None,
                        "memory_id": row.id,
                        "note": RELATED_NOTE,
                    }
                )
        for item in retrievals:
            if not _in_range(item.get("timestamp"), start, end):
                continue
            timeline.append(
                {
                    "timestamp": item.get("timestamp"),
                    "category": "Memory Retrieved",
                    "event_id": item.get("event_id"),
                    "memory_ids": item.get("memory_ids") or [],
                    "stage": item.get("stage"),
                    "status": item.get("status"),
                    "memory_id": (item.get("memory_ids") or [None])[0],
                }
            )
        timeline.sort(
            key=lambda row: (str(row.get("timestamp") or ""), str(row.get("event_id") or row.get("memory_id") or ""))
        )
        related_ids = {str(item.get("related_event_id") or item.get("related_source_id") or "") for item in records}
        related_ids.discard("")
        for item in raw_comms:
            related = str(item.get("related_event_id") or item.get("communication_id") or "")
            if related and related in related_ids:
                comm_links.append(item)
        comm_links.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("communication_id") or "")))
        research_links = [item for item in research_links if item.get("research_event_id") or item.get("source_id")]
        research_links.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("memory_id") or "")))

        if memory_id:
            selected_memory = next((item for item in records if item["memory_id"] == memory_id), None)
            if selected_memory is None:
                raise MemoryNotFound("memory not found")
        if event_id:
            selected_event = next((item for item in retrievals if str(item.get("event_id")) == str(event_id)), None)

    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), 1000)
    page = records[safe_offset : safe_offset + safe_limit]
    stored_n = len(records)
    retrieval_n = len(retrievals)
    if not agent_id:
        empty = None
    elif stored_n == 0 and retrieval_n == 0:
        empty = EMPTY_ACTIVITY
    elif stored_n > 0 and retrieval_n == 0:
        empty = EMPTY_STORED_NO_RETRIEVAL
    elif stored_n == 0 and retrieval_n > 0:
        empty = EMPTY_RETRIEVAL_NO_STORED
    else:
        empty = None

    return {
        "note": NOTE,
        "memory_note": MEMORY_NOTE,
        "communication_note": COMM_NOTE,
        "event_note": EVENT_NOTE,
        "ownership_note": OWNERSHIP_NOTE,
        "related_note": RELATED_NOTE,
        "empty_agents": EMPTY_AGENTS,
        "empty_activity": EMPTY_ACTIVITY,
        "empty_retrieval": EMPTY_RETRIEVAL,
        "empty_stored_no_retrieval": EMPTY_STORED_NO_RETRIEVAL,
        "empty_retrieval_no_stored": EMPTY_RETRIEVAL_NO_STORED,
        "project_id": project.id,
        "run": pack.get("run"),
        "agents": agents_out,
        "selected_agent": selected_card,
        "summary": (
            {
                "memory_stored_count": selected_card.get("memory_stored_count") if selected_card else stored_n,
                "memory_retrieval_count": selected_card.get("memory_retrieval_count") if selected_card else retrieval_n,
                "memory_used_count": selected_card.get("memory_used_count") if selected_card else None,
                "memory_scope": selected_card.get("memory_scope") if selected_card else None,
                "memory_record_count": stored_n,
            }
            if agent_id
            else None
        ),
        "records": page,
        "retrievals": retrievals,
        "timeline": timeline,
        "research_relationships": research_links,
        "communication_relationships": comm_links,
        "selected_memory": selected_memory,
        "selected_event": selected_event,
        "related_links": _related_links(
            project.id,
            run.id,
            agent_id,
            (selected_event or {}).get("event_id") if selected_event else None,
            comm_links[0]["communication_id"] if comm_links else None,
        ),
        "live": pack.get("live", False),
        "empty_state": empty,
        "limit": safe_limit,
        "offset": safe_offset,
        "total": stored_n,
    }
