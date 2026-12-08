"""Agent conversation and decision timeline. Read-only composition of persisted records."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import FinalOutput, Project, Run
from app.services.observability.communications import build_run_communications
from app.services.trust_gate.patterns import redact_secrets

TIMELINE_NOTE = (
    "Agent conversation timeline shows recorded activity, communication routing, "
    "and decision events for this run. It does not measure intelligence, reasoning quality, or agent value."
)
EVENT_NOTE = "Only observable metadata is shown. Hidden reasoning and private content are excluded."
COMM_NOTE = "Message content is private; only observable routing metadata is shown."
MEMORY_NOTE = "Memory content is private; only observable metadata is shown."
EVIDENCE_NOTE = "Evidence content is private; only observable references are shown."
EMPTY = "No recorded activity for this selection."
EMPTY_COMMS = "No recorded agent communication."
EMPTY_AGENTS = "No participating agents recorded for this run."

CATEGORIES = (
    "agent_activity",
    "research",
    "memory",
    "communication",
    "conversation",
    "proposal",
    "critique",
    "decision",
    "result",
)

_TYPE_CATEGORY = {
    "agent_started": "agent_activity",
    "agent_completed": "agent_activity",
    "agent_failed": "agent_activity",
    "execution": "agent_activity",
    "model_call": "agent_activity",
    "exploration": "research",
    "context_pack": "research",
    "memory_retrieval": "memory",
    "communication": "communication",
    "communication_sent": "communication",
    "communication_received": "communication",
    "conversation": "conversation",
    "proposal": "proposal",
    "critique": "critique",
    "critic": "critique",
    "blind_ballot": "decision",
    "candidate": "decision",
    "judge_vote": "decision",
    "vote": "decision",
    "final_output": "result",
}

_TITLES = {
    "agent_started": "Agent started",
    "agent_completed": "Agent completed",
    "agent_failed": "Agent failed",
    "execution": "Agent execution recorded",
    "exploration": "Research activity recorded",
    "context_pack": "Research context recorded",
    "memory_retrieval": "Memory activity recorded",
    "communication": "Agent communication recorded",
    "communication_sent": "Agent communication recorded",
    "communication_received": "Agent communication recorded",
    "conversation": "Meeting event recorded",
    "proposal": "Proposal recorded",
    "critique": "Critique recorded",
    "blind_ballot": "Voting/decision activity recorded",
    "final_output": "Final decision recorded",
}


class TimelineNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _redact(value: Any) -> Any:
    if isinstance(value, str):
        return redact_secrets(value)
    return value


def _parse_ts(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def _category(event_type: str) -> str:
    return _TYPE_CATEGORY.get(event_type, "agent_activity")


def _title(event_type: str) -> str:
    preset = _TITLES.get(event_type)
    if preset:
        return preset
    return "Recorded activity"


def _safe_comm(item: dict[str, Any]) -> dict[str, Any]:
    communication_id = item.get("message_id") or item.get("communication_id") or item.get("event_id")
    receiver = item.get("receiver_agent_id") or item.get("receiver")
    return {
        "communication_id": str(communication_id) if communication_id not in (None, "") else None,
        "timestamp": item.get("timestamp"),
        "sender_agent_id": item.get("sender_agent_id"),
        "receiver_agent_id": receiver,
        "communication_type": item.get("message_type") or item.get("communication_type"),
        "related_event_id": item.get("event_id") or item.get("related_event_id"),
        "source_kind": "messagebus",
        "source_event_id": item.get("event_id") or item.get("source_event_id"),
    }


def _from_replay(agent_id: str, role: str | None, item: dict[str, Any], comms: dict[str, dict[str, Any]]) -> dict[str, Any]:
    event_type = str(item.get("type") or "")
    event_id = item.get("event_id") or item.get("source_event_id")
    meta = dict(item.get("metadata") or {})
    comm = comms.get(str(event_id or ""))
    related_agent = None
    communication_id = None
    if comm:
        communication_id = comm.get("communication_id")
        sender = comm.get("sender_agent_id")
        receiver = comm.get("receiver_agent_id")
        if sender == agent_id:
            related_agent = receiver
        elif receiver == agent_id:
            related_agent = sender
        else:
            related_agent = receiver or sender
    memory_ids = meta.get("memory_ids") if isinstance(meta.get("memory_ids"), list) else []
    memory_id = str(memory_ids[0]) if memory_ids else meta.get("memory_id")
    refs = meta.get("evidence_refs") if isinstance(meta.get("evidence_refs"), list) else []
    ref_count = meta.get("evidence_ref_count")
    if ref_count is None and refs:
        ref_count = len(refs)
    stable_id = event_id or communication_id
    if not stable_id:
        return {}
    return {
        "id": str(stable_id),
        "timestamp": item.get("timestamp"),
        "category": _category(event_type),
        "type": event_type or None,
        "stage": item.get("stage"),
        "status": item.get("status"),
        "title": _title(event_type),
        "agent_id": agent_id,
        "role": _redact(role) if isinstance(role, str) else role,
        "source_kind": item.get("source") or item.get("source_kind"),
        "source_event_id": str(event_id) if event_id else None,
        "communication_id": communication_id,
        "related_agent_id": related_agent,
        "related_event_id": comm.get("related_event_id") if comm else None,
        "related_candidate_id": meta.get("candidate_id"),
        "related_memory_id": str(memory_id) if memory_id not in (None, "") else None,
        "communication_type": (comm or {}).get("communication_type"),
        "evidence_reference_count": ref_count,
        "sender_agent_id": (comm or {}).get("sender_agent_id") if comm else (agent_id if event_type.startswith("communication") else None),
        "receiver_agent_id": (comm or {}).get("receiver_agent_id") if comm else None,
    }


def _result_item(run: Run, row: FinalOutput) -> dict[str, Any]:
    ts = row.created_at.isoformat() if row.created_at else None
    return {
        "id": row.id,
        "timestamp": ts,
        "category": "result",
        "type": "final_output",
        "stage": "synthesis",
        "status": "recorded",
        "title": "Final decision recorded",
        "agent_id": None,
        "role": None,
        "source_kind": "final_output",
        "source_event_id": row.id,
        "communication_id": None,
        "related_agent_id": None,
        "related_event_id": None,
        "related_candidate_id": None,
        "related_memory_id": None,
        "communication_type": None,
        "evidence_reference_count": None,
        "sender_agent_id": None,
        "receiver_agent_id": None,
    }


def _related_links(
    project_id: str,
    run_id: str,
    agent_id: str | None,
    item: dict[str, Any] | None,
    has_result: bool,
) -> list[dict[str, str]]:
    base = f"/workspace/{project_id}/runs/{quote(run_id)}"
    agents = f"{base}/agents"
    q = f"?agent={quote(agent_id)}" if agent_id else ""
    event_id = (item or {}).get("source_event_id")
    event_q = f"{q}&event={quote(str(event_id))}" if agent_id and event_id else q
    comm_id = (item or {}).get("communication_id")
    links: list[dict[str, str]] = []
    if agent_id:
        links.extend(
            [
                {"label": "View Agent", "href": f"{agents}/profile{q}"},
                {"label": "Agent Profile", "href": f"{agents}/profile{q}"},
                {"label": "Agent Activity", "href": f"{agents}/activity{q}"},
                {"label": "Agent Transparency", "href": f"{agents}/transparency{q}"},
                {"label": "Agent Collaboration", "href": f"{agents}/collaboration{q}"},
                {"label": "Agent Replay", "href": f"{agents}/replay{event_q}"},
                {"label": "Agent Trace", "href": f"{agents}{q}#agent-trace"},
                {"label": "Agent Memory", "href": f"{agents}{q}#agent-memory"},
                {"label": "Agent Performance", "href": f"{agents}/performance{q}"},
                {"label": "Agent Decision", "href": f"{agents}/decision{q}"},
                {"label": "Agent Contribution", "href": f"{agents}{q}#agent-contribution"},
                {"label": "Agent Impact", "href": f"{agents}{q}#agent-impact"},
            ]
        )
    if event_id and agent_id:
        links.append({"label": "View Event", "href": f"{agents}/replay?agent={quote(agent_id)}&event={quote(str(event_id))}"})
        links.append({"label": "View Replay", "href": f"{agents}/replay?agent={quote(agent_id)}&event={quote(str(event_id))}"})
    if comm_id:
        href = f"{agents}/collaboration"
        if agent_id:
            href += f"?agent={quote(agent_id)}&communication={quote(str(comm_id))}"
        links.append({"label": "View Communication", "href": href})
    if (item or {}).get("related_memory_id") and agent_id:
        links.append({"label": "View Memory", "href": f"{agents}{q}#agent-memory"})
    if (item or {}).get("category") == "research" and agent_id:
        links.append({"label": "View Research", "href": f"{agents}/activity{q}"})
    links.append({"label": "View Discussion", "href": f"{agents}/discussion{q}"})
    if agent_id:
        links.append({"label": "View Contribution", "href": f"{agents}{q}#agent-contribution"})
        links.append({"label": "View Impact", "href": f"{agents}{q}#agent-impact"})
    if has_result:
        links.append({"label": "View Final Result", "href": base})
    return links


def build_agent_conversation_timeline(
    db: Session,
    project: Project,
    run: Run,
    *,
    agent_id: str | None = None,
    event_id: str | None = None,
    category: str | None = None,
    from_ts: str | None = None,
    to_ts: str | None = None,
    limit: int = 200,
    offset: int = 0,
) -> dict[str, Any]:
    from app.services.observability.agent_activity import ActivityNotFound, build_agent_activity_workspace
    from app.services.observability.replay import MAX_LIMIT as REPLAY_MAX, build_agent_replay

    if run.project_id != project.id:
        raise TimelineNotFound("run not found")
    if event_id and not agent_id:
        raise TimelineNotFound("event not found for this agent")
    wanted_category = category if category in CATEGORIES else None
    try:
        pack = build_agent_activity_workspace(db, project, run, agent_id=agent_id, event_id=event_id)
    except ActivityNotFound as exc:
        raise TimelineNotFound(exc.detail) from exc

    raw_comms = [_safe_comm(item) for item in (build_run_communications(db, run).get("communications") or [])]
    comms_by_event = {
        str(item.get("source_event_id") or item.get("related_event_id") or ""): item
        for item in raw_comms
        if item.get("source_event_id") or item.get("related_event_id")
    }
    roles = {row["agent_id"]: row.get("role") for row in pack.get("agents") or []}
    target_ids = [agent_id] if agent_id else [row["agent_id"] for row in pack.get("agents") or []]
    items: list[dict[str, Any]] = []
    for aid in target_ids:
        replay = build_agent_replay(db, run, aid, limit=REPLAY_MAX, offset=0)
        if replay is None:
            if agent_id:
                raise TimelineNotFound("agent not found")
            continue
        for row in replay.get("timeline") or []:
            item = _from_replay(aid, roles.get(aid), row, comms_by_event)
            if item.get("id"):
                items.append(item)

    result_row = db.query(FinalOutput).filter(FinalOutput.run_id == run.id).order_by(FinalOutput.created_at.asc()).first()
    if result_row and not agent_id:
        items.append(_result_item(run, result_row))
    elif result_row and agent_id and not any(item.get("category") == "result" for item in items):
        items.append(_result_item(run, result_row))

    items.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("id") or "")))
    start = _parse_ts(from_ts)
    end = _parse_ts(to_ts)
    filtered: list[dict[str, Any]] = []
    for item in items:
        if wanted_category and item.get("category") != wanted_category:
            continue
        stamp = _parse_ts(item.get("timestamp"))
        if start is not None and (stamp is None or stamp < start):
            continue
        if end is not None and (stamp is None or stamp > end):
            continue
        filtered.append(item)

    if event_id:
        match = next((item for item in filtered if str(item.get("source_event_id") or item.get("id")) == str(event_id)), None)
        if match is None:
            match = next((item for item in items if str(item.get("source_event_id") or item.get("id")) == str(event_id)), None)
        if match is None:
            raise TimelineNotFound("event not found")
        selected = match
    else:
        selected = None

    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), REPLAY_MAX)
    page = filtered[safe_offset : safe_offset + safe_limit]
    present = sorted({str(item.get("category")) for item in items if item.get("category")})
    selected_agent = next((row for row in pack.get("agents") or [] if row["agent_id"] == agent_id), None) if agent_id else None
    empty = EMPTY_COMMS if wanted_category == "communication" and not page else (EMPTY if not page else None)
    return {
        "note": TIMELINE_NOTE,
        "event_note": EVENT_NOTE,
        "communication_note": COMM_NOTE,
        "memory_note": MEMORY_NOTE,
        "evidence_note": EVIDENCE_NOTE,
        "empty": EMPTY,
        "empty_communication": EMPTY_COMMS,
        "empty_agents": EMPTY_AGENTS,
        "project_id": project.id,
        "run": pack.get("run"),
        "agents": [
            {
                "agent_id": row["agent_id"],
                "role": row.get("role"),
                "viewpoint": row.get("viewpoint"),
                "activity_count": row.get("activity_count", 0),
                "communication_count": row.get("communication_count", 0),
                "memory_stored": row.get("memory_stored", 0),
                "memory_used": row.get("memory_used", 0),
            }
            for row in pack.get("agents") or []
        ],
        "selected_agent": (
            {
                "agent_id": selected_agent["agent_id"],
                "role": selected_agent.get("role"),
                "viewpoint": selected_agent.get("viewpoint"),
                "activity_count": selected_agent.get("activity_count", 0),
                "communication_count": selected_agent.get("communication_count", 0),
                "memory_stored": selected_agent.get("memory_stored", 0),
                "memory_used": selected_agent.get("memory_used", 0),
            }
            if selected_agent
            else None
        ),
        "categories": present,
        "timeline": page,
        "selected_event": selected,
        "related_links": _related_links(project.id, run.id, agent_id, selected, result_row is not None),
        "has_final_result": result_row is not None,
        "live": pack.get("live", False),
        "empty_state": empty,
        "limit": safe_limit,
        "offset": safe_offset,
        "total": len(filtered),
    }
