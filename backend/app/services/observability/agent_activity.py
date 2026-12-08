"""Read-only run-scoped agent activity. Assembles existing AgentEvent + AgentSpec rows."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.models import AgentEvent, AgentSpecRow, Run
from app.schemas.contracts import AgentSpec
from app.services.society.prompts import intake_for_spec
from app.services.observability.performance import ACTIVITY_EXCLUDED

_GROUP = {
    "exploration": "exploration",
    "conversation": "conversation",
    "proposal": "proposals",
    "critic": "critiques",
    "memory_retrieval": "memory_retrieval",
}


def _message(event_type: str, payload: dict[str, Any]) -> str | None:
    if event_type == "conversation":
        text = payload.get("text")
        return str(text) if text not in (None, "") else None
    if event_type == "exploration":
        rec = payload.get("recommendation")
        return str(rec) if rec not in (None, "") else None
    if event_type == "steer":
        note = payload.get("note")
        return str(note) if note not in (None, "") else None
    if event_type == "memory_retrieval":
        count = payload.get("memory_count")
        if count in (None, ""):
            return "Memory retrieved for this run"
        return f"{count} memories loaded for this run"
    if event_type == "agent_started":
        stage = payload.get("agent_stage") or "work"
        return f"started {stage}"
    if event_type == "agent_completed":
        stage = payload.get("agent_stage") or "work"
        return f"completed {stage}"
    if event_type == "agent_failed":
        return "failed"
    if event_type == "degradation":
        for key in ("reason", "kind"):
            value = payload.get(key)
            if value not in (None, ""):
                return str(value)
    return None


def _status(payload: dict[str, Any]) -> str | None:
    value = payload.get("status")
    if isinstance(value, str) and value:
        return value
    return None


def _role_from_payload(payload: dict[str, Any]) -> str | None:
    for key in ("speaker_role", "role"):
        value = payload.get(key)
        if isinstance(value, str) and value:
            return value
    return None


def _spec_map(db: Session, run_id: str) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    rows = db.query(AgentSpecRow).filter(AgentSpecRow.run_id == run_id).all()
    for row in rows:
        payload = dict(row.payload or {})
        agent_id = str(payload.get("id") or "")
        if not agent_id:
            continue
        intake = None
        try:
            spec = AgentSpec.model_validate(payload)
            intake = intake_for_spec(spec)
            agent_id = spec.id
        except ValidationError:
            pass
        out[agent_id] = {
            "agent_id": agent_id,
            "role": payload.get("role"),
            "viewpoint": payload.get("viewpoint"),
            "memory_scope": payload.get("memory_scope"),
            "intake": intake,
        }
    return out


def _serialize_event(
    run_id: str,
    row: AgentEvent,
    specs: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    payload = dict(row.payload or {})
    agent_id = row.agent_id
    spec = specs.get(agent_id or "") if agent_id else None
    role = (spec or {}).get("role") or _role_from_payload(payload)
    return {
        "run_id": run_id,
        "event_id": row.id,
        "agent_id": agent_id,
        "agent_name": None,
        "agent_role": role,
        "event_type": row.event_type,
        "timestamp": row.created_at.isoformat() if row.created_at else None,
        "status": _status(payload),
        "message": _message(row.event_type, payload),
        "payload": payload,
    }


def _empty_groups() -> dict[str, list[dict[str, Any]]]:
    return {
        "exploration": [],
        "conversation": [],
        "proposals": [],
        "critiques": [],
        "memory_retrieval": [],
        "other": [],
    }


def _place(groups: dict[str, list[dict[str, Any]]], event: dict[str, Any]) -> None:
    key = _GROUP.get(str(event.get("event_type")), "other")
    groups[key].append(event)


def build_run_agent_activity(db: Session, run: Run) -> dict[str, Any]:
    specs = _spec_map(db, run.id)
    rows = (
        db.query(AgentEvent)
        .filter(AgentEvent.run_id == run.id)
        .order_by(AgentEvent.created_at.asc())
        .all()
    )
    rows = [row for row in rows if row.event_type not in ACTIVITY_EXCLUDED]
    activities = [_serialize_event(run.id, row, specs) for row in rows]
    grouped: dict[str, dict[str, list[dict[str, Any]]]] = {
        agent_id: _empty_groups() for agent_id in specs
    }
    ungrouped: list[dict[str, Any]] = []
    type_counts: dict[str, int] = defaultdict(int)
    for event in activities:
        type_counts[str(event["event_type"])] += 1
        agent_id = event.get("agent_id")
        if agent_id and agent_id in grouped:
            _place(grouped[agent_id], event)
        else:
            ungrouped.append(event)

    agents_out: list[dict[str, Any]] = []
    for agent_id, info in specs.items():
        buckets = grouped[agent_id]
        flat = (
            buckets["exploration"]
            + buckets["conversation"]
            + buckets["proposals"]
            + buckets["critiques"]
            + buckets["memory_retrieval"]
            + buckets["other"]
        )
        event_types = sorted({str(item["event_type"]) for item in flat})
        agents_out.append(
            {
                **info,
                "activity_count": len(flat),
                "event_types": event_types,
                "activities": buckets,
            }
        )

    return {
        "run_id": run.id,
        "agents": agents_out,
        "activities": activities,
        "ungrouped_activities": ungrouped,
        "summary": {
            "run_id": run.id,
            "agent_count": len(specs),
            "active_agents": sum(1 for item in agents_out if item["activity_count"] > 0),
            "total_activity_events": len(activities),
            "conversation_event_count": type_counts.get("conversation", 0),
            "exploration_event_count": type_counts.get("exploration", 0),
            "proposal_event_count": type_counts.get("proposal", 0),
            "critic_event_count": type_counts.get("critic", 0),
        },
    }


def build_agent_activity(db: Session, run: Run, agent_id: str) -> dict[str, Any] | None:
    pack = build_run_agent_activity(db, run)
    match = next((row for row in pack["agents"] if row["agent_id"] == agent_id), None)
    if match is None:
        return None
    return {
        "run_id": run.id,
        "agent": {
            "agent_id": match["agent_id"],
            "role": match["role"],
            "viewpoint": match["viewpoint"],
            "memory_scope": match["memory_scope"],
            "intake": match["intake"],
        },
        "activity_count": match["activity_count"],
        "event_types": match["event_types"],
        "activities": match["activities"],
        "events": (
            match["activities"]["exploration"]
            + match["activities"]["conversation"]
            + match["activities"]["proposals"]
            + match["activities"]["critiques"]
            + match["activities"].get("memory_retrieval", [])
            + match["activities"]["other"]
        ),
    }


ACTIVITY_NOTE = (
    "Agent activity shows recorded identity, collaboration, memory metadata, and contribution for this run. "
    "It does not measure intelligence, reasoning quality, or agent value."
)
MEMORY_NOTE = "Memory content is private; only observable metadata is shown."
COMMUNICATION_NOTE = "Message content is private; observable routing metadata is shown."
EMPTY_ACTIVITY = "No recorded activity for this agent."
EMPTY_GRAPH = "No recorded agent-to-agent communication."
EMPTY_AGENTS = "No participating agents recorded for this run."
EMPTY_MEMORY = "No recorded memory activity for this agent."
EMPTY_RESEARCH = "No recorded research activity for this agent."
CONTRIBUTION_LABEL = "Recorded contribution"
INFLUENCE_LABEL = "Recorded decision influence"


class ActivityNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _redact(value: Any) -> str | None:
    from app.services.trust_gate.patterns import redact_secrets

    if value in (None, ""):
        return None
    return redact_secrets(str(value))


def _activity_item(item: dict[str, Any]) -> dict[str, Any]:
    title = item.get("title")
    return {
        "event_id": item.get("event_id"),
        "event_type": item.get("type") or item.get("event_type"),
        "category": item.get("category"),
        "stage": item.get("stage"),
        "timestamp": item.get("timestamp"),
        "status": item.get("status"),
        "title": _redact(title),
        "source_kind": item.get("source") or item.get("source_kind"),
        "source_event_id": item.get("event_id") or item.get("source_event_id"),
    }


def _research_item(item: dict[str, Any]) -> dict[str, Any]:
    meta = dict(item.get("metadata") or {})
    refs_raw = meta.get("evidence_refs")
    refs = [_redact(value) for value in refs_raw] if isinstance(refs_raw, list) else []
    count = meta.get("evidence_ref_count")
    if count is None and refs:
        count = len(refs)
    candidate = meta.get("candidate_id")
    return {
        "event_id": item.get("event_id"),
        "timestamp": item.get("timestamp"),
        "exploration_type": item.get("type") or "exploration",
        "evidence_reference_count": count,
        "candidate_id": _redact(candidate),
        "evidence_references": [value for value in refs if value],
        "title": _redact(item.get("title")),
    }


def _peer_edges(agent_ids: set[str], communications: list[dict[str, Any]]) -> list[dict[str, Any]]:
    edges: list[dict[str, Any]] = []
    for item in communications:
        sender = str(item.get("sender_agent_id") or "")
        receiver = str(item.get("receiver") or item.get("receiver_agent_id") or "")
        if sender not in agent_ids or receiver not in agent_ids or sender == receiver:
            continue
        edges.append(
            {
                "communication_id": item.get("communication_id") or item.get("message_id"),
                "sender_agent_id": sender,
                "receiver_agent_id": receiver,
                "communication_type": item.get("message_type"),
                "timestamp": item.get("timestamp"),
                "related_event_id": item.get("related_event_id") or item.get("event_id"),
            }
        )
    edges.sort(
        key=lambda row: (
            str(row.get("timestamp") or ""),
            str(row.get("communication_id") or ""),
            str(row.get("sender_agent_id") or ""),
        )
    )
    return edges


def _related_activity_links(project_id: str, run_id: str, agent_id: str | None) -> list[dict[str, str]]:
    from urllib.parse import quote

    base = f"/workspace/{project_id}/runs/{quote(run_id)}"
    agents = f"{base}/agents"
    links = [
        {"label": "Agent Transparency", "href": f"{agents}/transparency"},
        {"label": "Communications", "href": f"{agents}/communications"},
        {"label": "Discussion", "href": f"{agents}/discussion"},
        {"label": "Run Analytics", "href": f"{base}/analytics"},
        {"label": "Run Comparison", "href": f"{base}/compare"},
        {"label": "Final Run Result", "href": base},
        {"label": "Project Observatory", "href": f"/workspace/{project_id}/agents/observatory"},
        {"label": "Investigation", "href": f"/workspace/{project_id}/observability/investigation?run={quote(run_id)}"},
        {"label": "Drill-down", "href": f"/workspace/{project_id}/observability/drilldown?run={quote(run_id)}"},
    ]
    if agent_id:
        q = f"?agent={quote(agent_id)}"
        links = [
            {"label": "Agent Profile", "href": f"{agents}/profile{q}"},
            {"label": "Agent Transparency", "href": f"{agents}/transparency{q}"},
            {"label": "Agent Replay", "href": f"{agents}/replay{q}"},
            {"label": "Agent Trace", "href": f"{agents}{q}#agent-trace"},
            {"label": "Memory", "href": f"{agents}/memory{q}"},
            {"label": "Communications", "href": f"{agents}/communications"},
            {"label": "Discussion", "href": f"{agents}/discussion{q}"},
            {"label": "Performance", "href": f"{agents}/performance{q}"},
            {"label": "Decision", "href": f"{agents}/decision{q}"},
            {"label": "Contribution", "href": f"{agents}{q}#agent-contribution"},
            {"label": "Impact", "href": f"{agents}{q}#agent-impact"},
            {"label": "Run Analytics", "href": f"{base}/analytics"},
            {"label": "Run Comparison", "href": f"{base}/compare"},
            {"label": "Final Run Result", "href": base},
            {"label": "Project Observatory", "href": f"/workspace/{project_id}/agents/observatory"},
            {"label": "Investigation", "href": f"/workspace/{project_id}/observability/investigation?run={quote(run_id)}&agent={quote(agent_id)}"},
            {"label": "Drill-down", "href": f"/workspace/{project_id}/observability/drilldown?run={quote(run_id)}&agent={quote(agent_id)}"},
        ]
    return links


def build_agent_activity_workspace(
    db: Session,
    project: Any,
    run: Run,
    *,
    agent_id: str | None = None,
    event_id: str | None = None,
    limit: int = 200,
    offset: int = 0,
    event_type: str | None = None,
    stage: str | None = None,
    from_ts: str | None = None,
    to_ts: str | None = None,
) -> dict[str, Any]:
    """STEP 29 operator workspace. Composes transparency, profile, replay, and comparison."""
    from app.models import Project
    from app.services.observability.agent_profile import ProfileNotFound, build_agent_profile
    from app.services.observability.agent_transparency import (
        CONTRIBUTION_NOTE,
        EVENT_NOTE,
        IMPACT_NOTE,
        PROMPT_NOTE,
        TransparencyNotFound,
        build_agent_transparency,
    )
    from app.services.observability.replay import MAX_LIMIT as REPLAY_MAX, build_agent_replay
    from app.services.observability.run_analytics import build_run_analytics
    from app.services.observability.comparison import MAX_LIMIT as COMPARISON_MAX, build_run_agent_comparison

    if not isinstance(project, Project) or run.project_id != project.id:
        raise ActivityNotFound("run not found")
    if event_id and not agent_id:
        raise ActivityNotFound("event not found for this agent")
    try:
        pack = build_agent_transparency(db, project, run, agent_id=agent_id, event_id=event_id)
    except TransparencyNotFound as exc:
        raise ActivityNotFound(exc.detail) from exc

    analytics = build_run_analytics(db, run, limit=1, offset=0)
    duration = (analytics.get("durations") or {}).get("run_duration_ms")
    run_info = dict(pack.get("run") or {})
    terminal = bool(run_info.get("terminal"))
    completed_at = run.updated_at.isoformat() if terminal and run.updated_at else None
    comparison = build_run_agent_comparison(
        db, run, sort_by="agent_id", order="asc", limit=COMPARISON_MAX, offset=0
    )
    comparison_rows = {row["agent_id"]: row for row in comparison.get("agents") or []}
    activity_by = {row["agent_id"]: row for row in (build_run_agent_activity(db, run).get("agents") or [])}
    agent_ids = {row["agent_id"] for row in pack.get("agents") or []}
    comms = pack.get("communications") or []
    edges = _peer_edges(agent_ids, comms)

    agents_out: list[dict[str, Any]] = []
    for card in pack.get("agents") or []:
        aid = card["agent_id"]
        row = comparison_rows.get(aid) or {}
        activity = row.get("activity") or {}
        comm = row.get("communications") or {}
        memory = row.get("memory") or {}
        model = row.get("model") or {}
        execution = row.get("execution")
        contrib = row.get("contribution") or {}
        impact = row.get("impact") or {}
        replay = build_agent_replay(db, run, aid, limit=REPLAY_MAX, offset=0)
        timeline = [_activity_item(item) for item in (replay or {}).get("timeline") or []]
        current = timeline[-1] if timeline else None
        agents_out.append(
            {
                "agent_id": aid,
                "role": _redact(card.get("role") or row.get("role")),
                "viewpoint": _redact(activity_by.get(aid, {}).get("viewpoint") or card.get("viewpoint")),
                "memory_scope": activity_by.get(aid, {}).get("memory_scope") or row.get("memory_scope"),
                "activity_count": activity.get("activity_count", card.get("activity_count", 0)),
                "communication_count": (comm.get("sent") or 0) + (comm.get("received") or 0),
                "exploration_count": activity.get("exploration_count", 0),
                "proposal_count": activity.get("proposal_count", 0),
                "critique_count": activity.get("critique_count", 0),
                "execution_count": None if execution is None else execution.get("count"),
                "memory_stored": memory.get("stored_count", 0),
                "memory_used": memory.get("used_in_run", 0),
                "model_calls": model.get("calls", 0),
                "contribution_units": contrib.get("units", 0),
                "contribution_percentage": contrib.get("percentage"),
                "decision_influence": impact.get("decision_influence"),
                "decision_influence_count": None,
                "current_activity": current,
            }
        )
    agents_out.sort(key=lambda row: str(row["agent_id"]))

    selected: dict[str, Any] | None = None
    selected_event: dict[str, Any] | None = None
    if agent_id:
        try:
            profile = build_agent_profile(db, project, run, agent_id, event_id=event_id)
        except ProfileNotFound as exc:
            raise ActivityNotFound(exc.detail) from exc
        replay = build_agent_replay(
            db,
            run,
            agent_id,
            limit=limit,
            offset=offset,
            event_type=event_type,
            stage=stage,
            from_ts=from_ts,
            to_ts=to_ts,
        )
        if replay is None:
            raise ActivityNotFound("agent not found")
        timeline = [_activity_item(item) for item in replay.get("timeline") or []]
        full_replay = build_agent_replay(db, run, agent_id, limit=REPLAY_MAX, offset=0)
        full_items = (full_replay or {}).get("timeline") or []
        research = [_research_item(item) for item in full_items if item.get("type") == "exploration"]
        event = pack.get("selected_event")
        if event:
            selected_event = _activity_item({**event, "type": event.get("type"), "source": event.get("source_kind")})
        memory_pack = profile.get("memory") or {}
        trans_selected = pack.get("selected") or {}
        memory_records = trans_selected.get("memory", {}).get("records") or []
        retrievals = trans_selected.get("memory", {}).get("retrievals") or []
        agent_comms = trans_selected.get("communications", {}).get("items") or []
        selected = {
            "identity": profile.get("identity"),
            "configuration": profile.get("configuration"),
            "current_activity": timeline[-1] if timeline else None,
            "empty_activity": EMPTY_ACTIVITY if not timeline else None,
            "empty_memory": EMPTY_MEMORY if not memory_records and not retrievals else None,
            "empty_research": EMPTY_RESEARCH if not research else None,
            "timeline": timeline,
            "memory": {
                "note": MEMORY_NOTE,
                "memory_scope": memory_pack.get("memory_scope"),
                "stored": memory_pack.get("stored"),
                "used": memory_pack.get("used"),
                "retrieval_count": memory_pack.get("retrieval_count"),
                "records": [
                    {
                        "memory_id": item.get("memory_id"),
                        "timestamp": item.get("timestamp"),
                        "scope": item.get("memory_scope"),
                        "memory_type": item.get("memory_type"),
                        "source_type": item.get("source_type"),
                    }
                    for item in memory_records
                ],
                "retrievals": [
                    {
                        "memory_id": item.get("memory_id"),
                        "memory_ids": item.get("memory_ids") or [],
                        "timestamp": item.get("timestamp"),
                        "retrieval_count": item.get("memory_count"),
                        "event_id": item.get("event_id"),
                    }
                    for item in retrievals
                ],
            },
            "research": research,
            "communications": {
                "note": COMMUNICATION_NOTE,
                "sent": (profile.get("communications") or {}).get("sent", 0),
                "received": (profile.get("communications") or {}).get("received", 0),
                "total": (profile.get("communications") or {}).get("total", 0),
                "peer_communication": (profile.get("communications") or {}).get("peer_communication", False),
                "items": [
                    {
                        "communication_id": item.get("communication_id"),
                        "timestamp": item.get("timestamp"),
                        "sender": item.get("sender_agent_id"),
                        "receiver": item.get("receiver"),
                        "communication_type": item.get("message_type"),
                        "related_event_id": item.get("related_event_id") or item.get("event_id"),
                    }
                    for item in agent_comms
                ],
            },
            "contribution": {
                "label": CONTRIBUTION_LABEL,
                "units": (profile.get("contribution") or {}).get("units", 0),
                "percentage": (profile.get("contribution") or {}).get("percentage"),
                "decision_influence": (profile.get("contribution") or {}).get("decision_influence"),
            },
            "impact": {
                "label": INFLUENCE_LABEL,
                **(profile.get("impact") or {}),
            },
        }

    return {
        "note": ACTIVITY_NOTE,
        "prompt_note": PROMPT_NOTE,
        "event_note": EVENT_NOTE,
        "memory_note": MEMORY_NOTE,
        "communication_note": COMMUNICATION_NOTE,
        "contribution_note": CONTRIBUTION_NOTE,
        "impact_note": IMPACT_NOTE,
        "empty_activity": EMPTY_ACTIVITY,
        "empty_graph": EMPTY_GRAPH,
        "empty_agents": EMPTY_AGENTS,
        "empty_memory": EMPTY_MEMORY,
        "empty_research": EMPTY_RESEARCH,
        "project_id": project.id,
        "run": {
            "run_id": run.id,
            "project_id": project.id,
            "question": run_info.get("question"),
            "state": run_info.get("state"),
            "started_at": run_info.get("started_at"),
            "completed_at": completed_at,
            "duration": duration,
            "live": run_info.get("live", False),
            "terminal": terminal,
        },
        "agents": agents_out,
        "selected": selected,
        "selected_event": selected_event,
        "collaboration": {
            "note": EMPTY_GRAPH if not edges else COMMUNICATION_NOTE,
            "nodes": [{"agent_id": aid} for aid in sorted(agent_ids)],
            "edges": edges,
        },
        "related_links": _related_activity_links(project.id, run.id, agent_id),
        "live": pack.get("live", False),
        "limit": min(max(1, limit), REPLAY_MAX),
        "offset": max(0, offset),
    }


def build_agent_activity_observatory(
    db: Session,
    project: Any,
    run: Run,
    **kwargs: Any,
) -> dict[str, Any]:
    """Alias for STEP 29 `build_agent_activity` workspace (STEP 5 function keeps the original name)."""
    return build_agent_activity_workspace(db, project, run, **kwargs)
