"""Agent research and evidence transparency. Read-only composition of persisted records."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import FinalOutput, Project, Run
from app.services.observability.communications import build_run_communications
from app.services.trust_gate.patterns import redact_secrets

NOTE = (
    "Agent research shows recorded exploration and evidence-reference metadata for this run. "
    "It does not measure intelligence, reasoning quality, or research quality."
)
EVENT_NOTE = "Only observable metadata is shown. Hidden reasoning and private content are excluded."
EVIDENCE_NOTE = "Evidence content is private; only observable references are shown."
MEMORY_NOTE = "Memory content is private; only observable metadata is shown."
COMM_NOTE = "Message content is private; only observable routing metadata is shown."
DECISION_NOTE = "Related observable record"
EMPTY_AGENT = "Select an agent to inspect research activity."
EMPTY_RESEARCH = "No recorded research activity for this agent."
EMPTY_EVIDENCE = "No recorded evidence references for this agent."
EMPTY_SOURCE = "No recorded source metadata for this agent."
EMPTY_AGENTS = "No participating agents recorded for this run."
RESEARCH_TYPES = frozenset({"exploration", "context_pack"})
MEMORY_SOURCE_TYPES = frozenset({"exploration", "context_pack", "research", "finding"})

_TITLES = {
    "exploration": "Research activity recorded",
    "context_pack": "Evidence references recorded",
}


class ResearchNotFound(Exception):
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


def _safe_id(value: Any) -> str | None:
    if value in (None, ""):
        return None
    text = redact_secrets(str(value))
    return text or None


def _title(event_type: str) -> str:
    return _TITLES.get(event_type, "Research activity recorded")


def _safe_comm(item: dict[str, Any]) -> dict[str, Any]:
    communication_id = item.get("message_id") or item.get("communication_id") or item.get("event_id")
    return {
        "communication_id": _safe_id(communication_id),
        "timestamp": item.get("timestamp"),
        "sender_agent_id": item.get("sender_agent_id"),
        "receiver_agent_id": item.get("receiver_agent_id") or item.get("receiver"),
        "communication_type": item.get("message_type") or item.get("communication_type"),
        "related_event_id": item.get("event_id") or item.get("related_event_id"),
        "note": DECISION_NOTE,
    }


def _related_links(
    project_id: str,
    run_id: str,
    agent_id: str | None,
    event_id: str | None,
    communication_id: str | None,
    has_memory: bool,
    has_result: bool,
) -> list[dict[str, str]]:
    base = f"/workspace/{project_id}/runs/{quote(run_id)}"
    agents = f"{base}/agents"
    q = f"?agent={quote(agent_id)}" if agent_id else ""
    links: list[dict[str, str]] = []
    if agent_id:
        links.extend(
            [
                {"label": "View Agent Activity", "href": f"{agents}/activity{q}"},
                {"label": "View Agent Profile", "href": f"{agents}/profile{q}"},
                {"label": "View Agent Transparency", "href": f"{agents}/transparency{q}"},
                {"label": "View Agent Replay", "href": f"{agents}/replay{q}"},
                {"label": "View Agent Collaboration", "href": f"{agents}/collaboration{q}"},
                {"label": "View Contribution", "href": f"{agents}{q}#agent-contribution"},
                {"label": "View Impact", "href": f"{agents}{q}#agent-impact"},
            ]
        )
    if event_id and agent_id:
        href = f"{agents}/replay?agent={quote(agent_id)}&event={quote(str(event_id))}"
        links.append({"label": "View Event", "href": href})
        links.append({"label": "View Agent Replay", "href": href})
    if communication_id:
        href = f"{agents}/collaboration"
        if agent_id:
            href += f"?agent={quote(agent_id)}&communication={quote(str(communication_id))}"
        links.append({"label": "View Communication", "href": href})
    if has_memory and agent_id:
        links.append({"label": "View Memory", "href": f"{agents}/memory{q}"})
        links.append({"label": "View Performance", "href": f"{agents}/performance{q}"})
        links.append({"label": "View Decision", "href": f"{agents}/decision{q}"})
    if has_result:
        links.append({"label": "View Final Result", "href": base})
    return links


def _research_from_replay(agent_id: str, item: dict[str, Any]) -> dict[str, Any] | None:
    event_type = str(item.get("type") or "")
    if event_type not in RESEARCH_TYPES:
        return None
    event_id = item.get("event_id") or item.get("source_event_id")
    if not event_id:
        return None
    meta = dict(item.get("metadata") or {})
    refs_raw = meta.get("evidence_refs") if isinstance(meta.get("evidence_refs"), list) else []
    refs = [_safe_id(value) for value in refs_raw]
    refs = [value for value in refs if value]
    count = meta.get("evidence_ref_count")
    if count is None and refs:
        count = len(refs)
    source_ids = meta.get("source_ids") if isinstance(meta.get("source_ids"), list) else []
    memory_ids = meta.get("memory_ids") if isinstance(meta.get("memory_ids"), list) else []
    memory_id = str(memory_ids[0]) if memory_ids else meta.get("memory_id")
    return {
        "event_id": str(event_id),
        "timestamp": item.get("timestamp"),
        "event_type": event_type,
        "category": "research",
        "title": _title(event_type),
        "stage": item.get("stage"),
        "status": item.get("status"),
        "agent_id": agent_id,
        "source_kind": item.get("source") or item.get("source_kind"),
        "source_event_id": str(event_id),
        "evidence_reference_count": count,
        "evidence_reference_ids": refs,
        "source_ids": [_safe_id(value) for value in source_ids if _safe_id(value)],
        "related_memory_id": _safe_id(memory_id),
        "related_candidate_id": _safe_id(meta.get("candidate_id")),
        "context_source_count": meta.get("context_source_count"),
    }


def _agent_research_pack(agent_id: str, replay: dict[str, Any]) -> dict[str, Any]:
    activities: list[dict[str, Any]] = []
    for row in replay.get("timeline") or []:
        item = _research_from_replay(agent_id, row)
        if item:
            activities.append(item)
    activities.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("event_id") or "")))
    evidence: list[dict[str, Any]] = []
    sources: list[dict[str, Any]] = []
    seen_refs: set[str] = set()
    seen_sources: set[str] = set()
    for item in activities:
        for ref in item.get("evidence_reference_ids") or []:
            if ref in seen_refs:
                continue
            seen_refs.add(ref)
            evidence.append(
                {
                    "evidence_id": ref,
                    "source_kind": item.get("source_kind"),
                    "source_id": None,
                    "related_event_id": item.get("event_id"),
                    "timestamp": item.get("timestamp"),
                    "count": 1,
                }
            )
        for sid in item.get("source_ids") or []:
            if sid in seen_sources:
                continue
            seen_sources.add(sid)
            sources.append(
                {
                    "source_id": sid,
                    "source_kind": item.get("source_kind"),
                    "source_type": "context_pack" if item.get("event_type") == "context_pack" else None,
                    "source_event_id": item.get("event_id"),
                    "timestamp": item.get("timestamp"),
                    "reference_count": item.get("context_source_count") if item.get("context_source_count") is not None else 1,
                }
            )
    evidence.sort(key=lambda row: (str(row.get("evidence_id") or ""), str(row.get("related_event_id") or "")))
    sources.sort(key=lambda row: (str(row.get("source_id") or ""), str(row.get("source_event_id") or "")))
    stamps = [item.get("timestamp") for item in activities if item.get("timestamp")]
    unique_refs = len(seen_refs)
    unique_sources = len(seen_sources)
    has_research = bool(activities)
    return {
        "activities": activities,
        "evidence": evidence,
        "sources": sources,
        "summary": {
            "research_activity_count": len(activities),
            "research_event_count": len(activities),
            "evidence_reference_count": unique_refs if has_research else None,
            "source_reference_count": unique_sources if any(item.get("source_ids") for item in activities) or any(item.get("event_type") == "context_pack" for item in activities) else (None if not has_research else 0),
            "first_research_at": stamps[0] if stamps else None,
            "last_research_at": stamps[-1] if stamps else None,
        },
    }


def build_agent_research_transparency(
    db: Session,
    project: Project,
    run: Run,
    *,
    agent_id: str | None = None,
    event_id: str | None = None,
    source_id: str | None = None,
    from_ts: str | None = None,
    to_ts: str | None = None,
    limit: int = 200,
    offset: int = 0,
) -> dict[str, Any]:
    from app.services.observability.agent_activity import ActivityNotFound, build_agent_activity_workspace
    from app.services.observability.agent_transparency import _memory_records, _retrieval_records
    from app.services.observability.replay import MAX_LIMIT as REPLAY_MAX, build_agent_replay

    if run.project_id != project.id:
        raise ResearchNotFound("run not found")
    if event_id and not agent_id:
        raise ResearchNotFound("event not found for this agent")
    if source_id and not agent_id:
        raise ResearchNotFound("source not found")
    try:
        pack = build_agent_activity_workspace(db, project, run, agent_id=agent_id, event_id=event_id)
    except ActivityNotFound as exc:
        raise ResearchNotFound(exc.detail) from exc

    raw_comms = [_safe_comm(item) for item in (build_run_communications(db, run).get("communications") or [])]
    result_row = db.query(FinalOutput).filter(FinalOutput.run_id == run.id).first()
    agents_out: list[dict[str, Any]] = []
    packs: dict[str, dict[str, Any]] = {}
    for card in pack.get("agents") or []:
        aid = card["agent_id"]
        replay = build_agent_replay(db, run, aid, limit=REPLAY_MAX, offset=0)
        if replay is None:
            continue
        research = _agent_research_pack(aid, replay)
        packs[aid] = {**research, "replay": replay}
        agents_out.append(
            {
                "agent_id": aid,
                "role": _redact(card.get("role")) if isinstance(card.get("role"), str) else card.get("role"),
                "viewpoint": _redact(card.get("viewpoint")) if isinstance(card.get("viewpoint"), str) else card.get("viewpoint"),
                "memory_scope": card.get("memory_scope"),
                "research_activity_count": research["summary"]["research_activity_count"],
                "evidence_reference_count": research["summary"]["evidence_reference_count"],
                "source_reference_count": research["summary"]["source_reference_count"],
                "memory_stored": card.get("memory_stored", 0),
                "memory_used": card.get("memory_used", 0),
            }
        )
    agents_out.sort(key=lambda row: str(row["agent_id"]))

    selected_card = next((row for row in agents_out if row["agent_id"] == agent_id), None) if agent_id else None
    selected_pack = packs.get(agent_id or "") if agent_id else None
    activities = list((selected_pack or {}).get("activities") or [])
    sources = list((selected_pack or {}).get("sources") or [])
    evidence = list((selected_pack or {}).get("evidence") or [])
    start = _parse_ts(from_ts)
    end = _parse_ts(to_ts)

    def _in_range(item: dict[str, Any]) -> bool:
        stamp = _parse_ts(item.get("timestamp"))
        if start is not None and (stamp is None or stamp < start):
            return False
        if end is not None and (stamp is None or stamp > end):
            return False
        return True

    activities = [item for item in activities if _in_range(item)]
    sources = [item for item in sources if _in_range(item)]
    evidence = [item for item in evidence if _in_range(item)]
    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), REPLAY_MAX)
    page = activities[safe_offset : safe_offset + safe_limit]

    selected_event = None
    if event_id:
        selected_event = next((item for item in activities if str(item.get("event_id")) == str(event_id)), None)
        if selected_event is None:
            selected_event = next((item for item in (selected_pack or {}).get("activities") or [] if str(item.get("event_id")) == str(event_id)), None)
        if selected_event is None:
            raise ResearchNotFound("event not found for this agent")

    selected_source = None
    if source_id:
        selected_source = next((item for item in sources if str(item.get("source_id")) == str(source_id)), None)
        if selected_source is None:
            selected_source = next(
                (item for item in (selected_pack or {}).get("sources") or [] if str(item.get("source_id")) == str(source_id)),
                None,
            )
        if selected_source is None:
            raise ResearchNotFound("source not found")

    research_ids = {str(item.get("event_id")) for item in (selected_pack or {}).get("activities") or []}
    comms: list[dict[str, Any]] = []
    if agent_id:
        for item in raw_comms:
            related = str(item.get("related_event_id") or "")
            if related and related in research_ids:
                comms.append(item)
        comms.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("communication_id") or "")))

    memories: list[dict[str, Any]] = []
    if agent_id:
        stored = _memory_records(db, run, agent_id)
        retrievals = _retrieval_records((selected_pack or {}).get("replay", {}).get("timeline") or [])
        for row in stored:
            related = _safe_id(row.get("source_id"))
            source_type = str(row.get("source_type") or "")
            if related in research_ids or source_type in MEMORY_SOURCE_TYPES:
                memories.append(
                    {
                        "memory_id": row.get("memory_id"),
                        "timestamp": row.get("timestamp"),
                        "scope": row.get("memory_scope"),
                        "memory_type": row.get("memory_type"),
                        "source_type": row.get("source_type"),
                        "related_research_event_id": related if related in research_ids else None,
                        "kind": "stored",
                    }
                )
        for row in retrievals:
            related = _safe_id(row.get("event_id"))
            if related in research_ids:
                memories.append(
                    {
                        "memory_id": row.get("memory_id"),
                        "timestamp": row.get("timestamp"),
                        "scope": None,
                        "memory_type": None,
                        "source_type": "memory_retrieval",
                        "related_research_event_id": related,
                        "retrieval_count": row.get("memory_count"),
                        "kind": "retrieved",
                    }
                )
        memories.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("memory_id") or "")))

    decisions: list[dict[str, Any]] = []
    if agent_id:
        for item in (selected_pack or {}).get("activities") or []:
            candidate = item.get("related_candidate_id")
            if candidate:
                decisions.append(
                    {
                        "kind": "candidate",
                        "related_id": candidate,
                        "related_event_id": item.get("event_id"),
                        "timestamp": item.get("timestamp"),
                        "note": DECISION_NOTE,
                    }
                )
        decisions.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("related_id") or "")))

    summary = (selected_pack or {}).get("summary") if agent_id else None
    empty_research = EMPTY_RESEARCH if agent_id and not activities else (EMPTY_AGENT if not agent_id else None)
    return {
        "note": NOTE,
        "event_note": EVENT_NOTE,
        "evidence_note": EVIDENCE_NOTE,
        "memory_note": MEMORY_NOTE,
        "communication_note": COMM_NOTE,
        "decision_note": DECISION_NOTE,
        "empty_agent": EMPTY_AGENT,
        "empty_research": EMPTY_RESEARCH,
        "empty_evidence": EMPTY_EVIDENCE,
        "empty_source": EMPTY_SOURCE,
        "empty_agents": EMPTY_AGENTS,
        "project_id": project.id,
        "run": pack.get("run"),
        "agents": agents_out,
        "selected_agent": selected_card,
        "summary": summary,
        "research_activities": page,
        "sources": sources,
        "evidence_references": evidence,
        "memory_relationships": memories,
        "communication_relationships": comms,
        "decision_relationships": decisions,
        "selected_event": selected_event,
        "selected_source": selected_source,
        "related_links": _related_links(
            project.id,
            run.id,
            agent_id,
            (selected_event or {}).get("event_id") if selected_event else None,
            comms[0]["communication_id"] if comms else None,
            bool(memories),
            result_row is not None,
        ),
        "live": pack.get("live", False),
        "empty_state": empty_research,
        "limit": safe_limit,
        "offset": safe_offset,
        "total": len(activities),
    }
