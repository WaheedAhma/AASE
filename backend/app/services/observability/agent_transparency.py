"""Agent transparency workspace: compose existing observability. Read-only."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.models import AgentMemory, AgentSpecRow, Project, ProjectSource, Run
from app.schemas.contracts import AgentSpec
from app.services.observability.comparison import MAX_LIMIT as COMPARISON_MAX, build_run_agent_comparison
from app.services.observability.communications import build_run_communications
from app.services.observability.agent_activity import build_run_agent_activity
from app.services.observability.replay import MAX_LIMIT as REPLAY_MAX, build_agent_replay
from app.services.state_machine import TERMINAL, RunState
from app.services.trust_gate.patterns import redact_secrets

TRANSPARENCY_NOTE = (
    "Agent transparency shows recorded activity, memory, communication, and contribution for this run. "
    "It does not measure intelligence, reasoning quality, or agent value."
)
PROMPT_NOTE = "System instructions are configured but private."
EVENT_NOTE = "Only observable metadata is shown. Hidden reasoning and private content are excluded."
CONTRIBUTION_NOTE = "Contribution reflects recorded activity using the existing project formula."
IMPACT_NOTE = "Impact reflects recorded evidence and persisted proposal relationships."
COMPARISON_NOTE = (
    "Agent comparison is an observational aggregation of persisted run data. "
    "It is not a ranking or intelligence evaluation."
)


class TransparencyNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _is_terminal(state: str | None) -> bool:
    try:
        return RunState(state or "") in TERMINAL
    except ValueError:
        return False


def _is_live(state: str | None) -> bool:
    return not _is_terminal(state)


def _flat_events(agent: dict[str, Any]) -> list[dict[str, Any]]:
    buckets = agent.get("activities") or {}
    out: list[dict[str, Any]] = []
    for key in ("exploration", "conversation", "proposals", "critiques", "memory_retrieval", "other"):
        out.extend(buckets.get(key) or [])
    return out


def _agent_status(events: list[dict[str, Any]]) -> str | None:
    types = [str(item.get("event_type") or "") for item in events]
    if "agent_failed" in types:
        return "failed"
    if "agent_completed" in types:
        return "completed"
    if "agent_started" in types:
        return "active"
    return None


def _started_at(events: list[dict[str, Any]]) -> str | None:
    for item in events:
        if item.get("event_type") == "agent_started" and item.get("timestamp"):
            return str(item["timestamp"])
    return None


def _safe_id(value: Any) -> str | None:
    if value in (None, ""):
        return None
    return redact_secrets(str(value))


def _collected(timeline: list[dict[str, Any]]) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    index = 0
    for row in timeline:
        if row.get("type") != "exploration":
            continue
        index += 1
        meta = dict(row.get("metadata") or {})
        refs_raw = meta.get("evidence_refs")
        refs = [redact_secrets(str(item)) for item in refs_raw] if isinstance(refs_raw, list) else []
        count = meta.get("evidence_ref_count")
        if count is None:
            count = len(refs)
        source = meta.get("source_type") or meta.get("source") or "recorded"
        source_id = meta.get("source_id") or meta.get("source_identifier")
        items.append(
            {
                "title": f"Exploration #{index}",
                "source": redact_secrets(str(source)),
                "source_identifier": _safe_id(source_id),
                "evidence_reference_count": count,
                "evidence_references": refs,
                "status": "recorded",
                "timestamp": row.get("timestamp"),
                "event_id": row.get("event_id"),
                "related_candidate_id": _safe_id(meta.get("candidate_id")),
            }
        )
    return items


def _timeline_item(item: dict[str, Any]) -> dict[str, Any]:
    title = item.get("title")
    return {
        "event_id": item.get("event_id"),
        "timestamp": item.get("timestamp"),
        "category": item.get("category"),
        "title": redact_secrets(str(title)) if title else None,
        "stage": item.get("stage"),
        "status": item.get("status"),
        "type": item.get("type"),
    }


def _safe_comm(item: dict[str, Any]) -> dict[str, Any]:
    return {
        "event_id": item.get("event_id"),
        "communication_id": item.get("message_id"),
        "sender_agent_id": item.get("sender_agent_id"),
        "receiver": item.get("receiver") or item.get("receiver_agent_id"),
        "timestamp": item.get("timestamp"),
        "message_type": item.get("message_type"),
        "status": "recorded",
        "related_event_id": item.get("event_id"),
    }


def _graph(agent_ids: set[str], communications: list[dict[str, Any]]) -> dict[str, Any]:
    counts: dict[tuple[str, str], int] = {}
    for item in communications:
        sender = str(item.get("sender_agent_id") or "")
        receiver = str(item.get("receiver") or "")
        if sender in agent_ids and receiver in agent_ids and sender != receiver:
            key = (sender, receiver)
            counts[key] = counts.get(key, 0) + 1
    edges = [
        {"from": src, "to": dst, "count": counts[(src, dst)]}
        for src, dst in sorted(counts)
    ]
    return {
        "nodes": [{"agent_id": agent_id} for agent_id in sorted(agent_ids)],
        "edges": edges,
    }


def _memory_records(db: Session, run: Run, agent_id: str) -> list[dict[str, Any]]:
    rows = (
        db.query(AgentMemory)
        .filter(AgentMemory.run_id == run.id, AgentMemory.agent_id == agent_id)
        .order_by(AgentMemory.created_at.asc(), AgentMemory.id.asc())
        .all()
    )
    return [
        {
            "memory_id": row.id,
            "kind": "stored",
            "timestamp": row.created_at.isoformat() if row.created_at else None,
            "memory_scope": row.memory_scope,
            "memory_type": row.memory_type,
            "source_type": row.source_type,
        }
        for row in rows
    ]


def _retrieval_records(timeline: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for item in timeline:
        if item.get("type") != "memory_retrieval":
            continue
        meta = dict(item.get("metadata") or {})
        ids = meta.get("memory_ids") if isinstance(meta.get("memory_ids"), list) else []
        out.append(
            {
                "memory_id": _safe_id(ids[0]) if ids else None,
                "memory_ids": [_safe_id(value) for value in ids if value not in (None, "")],
                "kind": "retrieved",
                "timestamp": item.get("timestamp"),
                "memory_count": meta.get("memory_count"),
                "event_id": item.get("event_id"),
            }
        )
    return out


def _documents(db: Session, project: Project) -> list[dict[str, Any]]:
    rows = (
        db.query(ProjectSource)
        .filter(ProjectSource.project_id == project.id)
        .order_by(ProjectSource.created_at.desc(), ProjectSource.id.asc())
        .all()
    )
    return [
        {
            "id": row.id,
            "filename": redact_secrets(row.filename) if row.filename else None,
            "document_type": row.content_type,
            "source_class": row.source_class,
            "created_at": row.created_at.isoformat() if row.created_at else None,
        }
        for row in rows
    ]


def _related_links(project_id: str, run_id: str, agent_id: str | None) -> list[dict[str, str]]:
    base = f"/workspace/{project_id}/runs/{quote(run_id)}"
    agents = f"{base}/agents"
    links = [
        {"label": "Run Analytics", "href": f"{base}/analytics"},
        {"label": "Investigation", "href": f"/workspace/{project_id}/observability/investigation?run={quote(run_id)}"},
        {"label": "Drill-down", "href": f"/workspace/{project_id}/observability/drilldown?run={quote(run_id)}"},
        {"label": "Comparison", "href": f"{agents}/comparison"},
    ]
    if agent_id:
        q = f"?agent={quote(agent_id)}"
        links.extend(
            [
                {"label": "Replay", "href": f"{agents}/replay{q}"},
                {"label": "Trace", "href": f"{agents}{q}#agent-trace"},
                {"label": "Communications", "href": f"{agents}/communications"},
                {"label": "Discussion", "href": f"{agents}/discussion{q}"},
                {"label": "Memory", "href": f"{agents}/memory{q}"},
                {"label": "Performance", "href": f"{agents}/performance{q}"},
                {"label": "Decision", "href": f"{agents}/decision{q}"},
                {"label": "Contribution", "href": f"{agents}{q}#agent-contribution"},
                {"label": "Impact", "href": f"{agents}{q}#agent-impact"},
            ]
        )
    return links


def _comparison_row(row: dict[str, Any]) -> dict[str, Any]:
    activity = row.get("activity") or {}
    comm = row.get("communications") or {}
    memory = row.get("memory") or {}
    model = row.get("model") or {}
    execution = row.get("execution")
    contrib = row.get("contribution") or {}
    impact = row.get("impact") or {}
    return {
        "agent_id": row["agent_id"],
        "role": row.get("role"),
        "activity_count": activity.get("activity_count", 0),
        "communications": (comm.get("sent") or 0) + (comm.get("received") or 0),
        "memory_used": memory.get("used_in_run", 0),
        "model_calls": model.get("calls", 0),
        "execution_count": None if execution is None else execution.get("count"),
        "contribution_units": contrib.get("units", 0),
        "contribution_percentage": contrib.get("percentage"),
        "decision_influence": impact.get("decision_influence"),
    }


def build_agent_transparency(
    db: Session,
    project: Project,
    run: Run,
    *,
    agent_id: str | None = None,
    event_id: str | None = None,
) -> dict[str, Any]:
    if run.project_id != project.id:
        raise TransparencyNotFound("run not found")
    if event_id and not agent_id:
        raise TransparencyNotFound("event not found for this agent")

    comparison = build_run_agent_comparison(db, run, sort_by="agent_id", order="asc", limit=COMPARISON_MAX, offset=0)
    activity = build_run_agent_activity(db, run)
    comms_pack = build_run_communications(db, run)
    activity_by = {row["agent_id"]: row for row in activity.get("agents") or []}
    comparison_by = {row["agent_id"]: row for row in comparison.get("agents") or []}
    agent_ids = set(activity_by) | set(comparison_by)
    if agent_id and agent_id not in agent_ids:
        raise TransparencyNotFound("agent not found")

    question = redact_secrets(str(run.query)) if run.query else None
    live = _is_live(run.state)
    terminal = _is_terminal(run.state)
    safe_comms = [_safe_comm(item) for item in comms_pack.get("communications") or []]
    graph = _graph(agent_ids, safe_comms)

    agents: list[dict[str, Any]] = []
    for aid in sorted(agent_ids):
        spec = activity_by.get(aid) or {}
        row = comparison_by.get(aid) or {}
        events = _flat_events(spec)
        activity_count = (row.get("activity") or {}).get("activity_count")
        if activity_count is None:
            activity_count = spec.get("activity_count", 0)
        agents.append(
            {
                "agent_id": aid,
                "role": spec.get("role") or row.get("role"),
                "viewpoint": spec.get("viewpoint"),
                "activity_count": activity_count,
                "status": _agent_status(events),
            }
        )

    selected: dict[str, Any] | None = None
    selected_event: dict[str, Any] | None = None
    if agent_id:
        spec = activity_by.get(agent_id) or {}
        row = comparison_by.get(agent_id) or {}
        replay = build_agent_replay(db, run, agent_id, limit=REPLAY_MAX, offset=0)
        if replay is None:
            raise TransparencyNotFound("agent not found")
        timeline = [_timeline_item(item) for item in replay.get("timeline") or []]
        if event_id:
            match = next((item for item in timeline if str(item.get("event_id")) == str(event_id)), None)
            if match is None:
                raise TransparencyNotFound("event not found for this agent")
            selected_event = match
        events = _flat_events(spec)
        responsibilities = None
        expertise: list[str] = []
        for stored in db.query(AgentSpecRow).filter(AgentSpecRow.run_id == run.id).all():
            body = dict(stored.payload or {})
            if str(body.get("id") or "") != agent_id:
                continue
            try:
                parsed = AgentSpec.model_validate(body)
                objective = redact_secrets(parsed.objective) if parsed.objective else None
                expertise = [redact_secrets(item) for item in parsed.expertise]
                responsibilities = objective
            except ValidationError:
                if body.get("objective"):
                    responsibilities = redact_secrets(str(body["objective"]))
            break
        memory = row.get("memory") or {}
        model = row.get("model") or {}
        execution = row.get("execution")
        contrib = row.get("contribution") or {}
        impact = row.get("impact") or {}
        comm = row.get("communications") or {}
        viewpoint = spec.get("viewpoint") or replay.get("viewpoint")
        agent_comms = [
            item
            for item in safe_comms
            if item.get("sender_agent_id") == agent_id or item.get("receiver") == agent_id
        ]
        selected = {
            "identity": {
                "agent_id": agent_id,
                "role": spec.get("role") or row.get("role"),
                "viewpoint": redact_secrets(str(viewpoint)) if viewpoint not in (None, "") else None,
                "memory_scope": spec.get("memory_scope") or row.get("memory_scope"),
                "run_id": run.id,
                "status": _agent_status(events),
                "started_at": _started_at(events),
            },
            "configuration": {
                "role": spec.get("role") or row.get("role"),
                "viewpoint": redact_secrets(str(viewpoint)) if viewpoint not in (None, "") else None,
                "responsibilities": responsibilities,
                "expertise": expertise,
                "prompt_status": "Configured",
                "prompt_note": PROMPT_NOTE,
            },
            "memory": {
                "stored": memory.get("stored_count", 0),
                "used": memory.get("used_in_run", 0),
                "memory_scope": spec.get("memory_scope") or row.get("memory_scope"),
                "records": _memory_records(db, run, agent_id),
                "retrievals": _retrieval_records(replay.get("timeline") or []),
            },
            "collected": _collected(replay.get("timeline") or []),
            "performance": {
                "model_calls": model.get("calls", 0),
                "model_tokens": model.get("total_tokens"),
                "model_latency": model.get("latency_ms"),
                "execution_count": None if execution is None else execution.get("count"),
                "execution_duration": None if execution is None else execution.get("duration_ms"),
            },
            "contribution": {
                "units": contrib.get("units", 0),
                "percentage": contrib.get("percentage"),
            },
            "impact": {
                "proposals": impact.get("proposal_count", 0),
                "linked_candidates": impact.get("linked_candidate_count", 0),
                "decision_influence": impact.get("decision_influence"),
                "findings": impact.get("finding_count", 0),
                "evidence_refs": impact.get("evidence_ref_count"),
            },
            "communications": {
                "sent": comm.get("sent", 0),
                "received": comm.get("received", 0),
                "items": agent_comms,
            },
            "activity_count": (row.get("activity") or {}).get("activity_count", spec.get("activity_count", 0)),
            "timeline": timeline,
        }

    return {
        "note": TRANSPARENCY_NOTE,
        "prompt_note": PROMPT_NOTE,
        "event_note": EVENT_NOTE,
        "contribution_note": CONTRIBUTION_NOTE,
        "impact_note": IMPACT_NOTE,
        "comparison_note": COMPARISON_NOTE,
        "project_id": project.id,
        "run": {
            "run_id": run.id,
            "project_id": project.id,
            "state": run.state,
            "question": question,
            "started_at": run.created_at.isoformat() if run.created_at else None,
            "live": live,
            "terminal": terminal,
        },
        "user_input": {
            "question": question,
            "documents": _documents(db, project),
        },
        "agents": agents,
        "selected": selected,
        "selected_event": selected_event,
        "comparison": [_comparison_row(row) for row in comparison.get("agents") or []],
        "communication_graph": graph,
        "communications": safe_comms,
        "related_links": _related_links(project.id, run.id, agent_id),
        "live": live,
    }
