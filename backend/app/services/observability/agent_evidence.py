"""Agent data collection and evidence transparency. Read-only composition of existing builders."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import Project, Run
from app.services.observability.agent_memory import MemoryNotFound, build_agent_memory_transparency
from app.services.observability.agent_research import ResearchNotFound, build_agent_research_transparency
from app.services.trust_gate.patterns import redact_secrets

NOTE = (
    "Agent evidence and data shows recorded research activity, source metadata, and evidence "
    "references for this agent. It does not measure intelligence, reasoning quality, or research quality."
)
EVENT_NOTE = "Only observable metadata is shown. Hidden reasoning and private content are excluded."
EVIDENCE_NOTE = "Evidence content is private; only observable references are shown."
MEMORY_NOTE = "Related observable memory. Memory content is private; only observable metadata is shown."
COMM_NOTE = "Message content is private; only observable routing metadata is shown."
DECISION_NOTE = "Related observable decision activity"
EMPTY_AGENT = "Select an agent to inspect collected evidence and data."
EMPTY_RESEARCH = "No recorded research activity for this agent."
EMPTY_EVIDENCE = "No recorded evidence references for this agent."
EMPTY_SOURCE = "No recorded source activity for this agent."
EMPTY_MEMORY = "No related observable memory for this agent."
EMPTY_COMM = "No related observable communications for this agent."
EMPTY_AGENTS = "No participating agents recorded for this run."
LIVE_NOTE = "Research and evidence records may continue to update while the run is live."


class EvidenceNotFound(Exception):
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


def _related_links(
    project_id: str,
    run_id: str,
    agent_id: str | None,
    event_id: str | None,
) -> list[dict[str, str]]:
    base = f"/workspace/{project_id}/runs/{quote(run_id)}"
    agents = f"{base}/agents"
    q = f"?agent={quote(agent_id)}" if agent_id else ""
    links: list[dict[str, str]] = []
    if agent_id:
        links.extend(
            [
                {"label": "View Agent Research", "href": f"{agents}/research{q}"},
                {"label": "View Agent Memory", "href": f"{agents}/memory{q}"},
                {"label": "View Agent Communications", "href": f"{agents}/collaboration{q}"},
                {"label": "View Conversation Timeline", "href": f"{agents}/conversation-timeline{q}"},
                {"label": "View Agent Activity", "href": f"{agents}/activity{q}"},
                {"label": "View Agent Decision", "href": f"{agents}/decision{q}"},
                {"label": "View Agent Replay", "href": f"{agents}/replay{q}"},
            ]
        )
    if event_id and agent_id:
        href = f"{agents}/replay?agent={quote(agent_id)}&event={quote(str(event_id))}"
        links.append({"label": "View Event", "href": href})
    links.append({"label": "View Final Result", "href": base})
    return links


def _timeline_id(row: dict[str, Any]) -> str:
    return str(
        row.get("event_id")
        or row.get("source_id")
        or row.get("evidence_id")
        or row.get("memory_id")
        or row.get("communication_id")
        or ""
    )


def _build_timeline(
    *,
    agent_id: str | None,
    activities: list[dict[str, Any]],
    sources: list[dict[str, Any]],
    evidence: list[dict[str, Any]],
    memories: list[dict[str, Any]],
    communications: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for item in activities:
        event_id = item.get("event_id")
        if not event_id:
            continue
        source_ids = item.get("source_ids") or []
        rows.append(
            {
                "timestamp": item.get("timestamp"),
                "category": "research",
                "event_id": str(event_id),
                "agent_id": item.get("agent_id") or agent_id,
                "title": item.get("title"),
                "event_type": item.get("event_type"),
                "source_kind": item.get("source_kind"),
                "evidence_reference_count": item.get("evidence_reference_count"),
                "source_count": len(source_ids) if source_ids else item.get("context_source_count"),
                "related_event_id": str(event_id),
            }
        )
    for item in sources:
        source_id = item.get("source_id")
        if not source_id:
            continue
        rows.append(
            {
                "timestamp": item.get("timestamp"),
                "category": "source",
                "event_id": item.get("source_event_id"),
                "agent_id": agent_id,
                "source_id": source_id,
                "source_kind": item.get("source_kind") or item.get("source_type"),
                "evidence_reference_count": item.get("reference_count"),
                "related_event_id": item.get("source_event_id"),
            }
        )
    for item in evidence:
        evidence_id = item.get("evidence_id")
        if not evidence_id:
            continue
        rows.append(
            {
                "timestamp": item.get("timestamp"),
                "category": "evidence",
                "event_id": item.get("related_event_id"),
                "agent_id": agent_id,
                "source_id": item.get("source_id"),
                "evidence_id": evidence_id,
                "source_kind": item.get("source_kind"),
                "related_event_id": item.get("related_event_id"),
            }
        )
    for item in memories:
        memory_id = item.get("memory_id")
        if not memory_id:
            continue
        rows.append(
            {
                "timestamp": item.get("timestamp"),
                "category": "memory",
                "event_id": item.get("related_research_event_id") or item.get("related_event_id"),
                "agent_id": agent_id,
                "memory_id": memory_id,
                "related_event_id": item.get("related_research_event_id") or item.get("related_event_id"),
            }
        )
    for item in communications:
        communication_id = item.get("communication_id")
        if not communication_id:
            continue
        rows.append(
            {
                "timestamp": item.get("timestamp"),
                "category": "communication",
                "event_id": item.get("related_event_id"),
                "agent_id": item.get("sender_agent_id") or agent_id,
                "communication_id": communication_id,
                "related_event_id": item.get("related_event_id"),
            }
        )
    rows.sort(key=lambda row: (str(row.get("timestamp") or ""), _timeline_id(row)))
    return rows


def _overlay_memory(
    related: list[dict[str, Any]],
    memory_pack: dict[str, Any] | None,
) -> list[dict[str, Any]]:
    if not related:
        return []
    by_id: dict[str, dict[str, Any]] = {}
    if memory_pack:
        for row in memory_pack.get("records") or []:
            mid = _safe_id(row.get("memory_id"))
            if mid:
                by_id[mid] = row
    out: list[dict[str, Any]] = []
    for item in related:
        mid = _safe_id(item.get("memory_id"))
        extra = by_id.get(mid or "")
        row = {
            "memory_id": mid,
            "timestamp": item.get("timestamp"),
            "scope": item.get("scope"),
            "memory_type": item.get("memory_type"),
            "source_type": item.get("source_type"),
            "related_event_id": item.get("related_research_event_id") or item.get("related_event_id"),
            "retrieval_count": item.get("retrieval_count"),
            "used_count": extra.get("used_count") if extra else None,
            "kind": item.get("kind"),
        }
        if extra:
            if row["scope"] is None:
                row["scope"] = extra.get("scope")
            if row["retrieval_count"] is None:
                row["retrieval_count"] = extra.get("retrieval_count")
        out.append(row)
    return out


def build_agent_evidence_transparency(
    db: Session,
    project: Project,
    run: Run,
    *,
    agent_id: str | None = None,
    event_id: str | None = None,
    source_id: str | None = None,
    evidence_id: str | None = None,
    from_ts: str | None = None,
    to_ts: str | None = None,
    limit: int = 200,
    offset: int = 0,
) -> dict[str, Any]:
    if run.project_id != project.id:
        raise EvidenceNotFound("run not found")
    if event_id and not agent_id:
        raise EvidenceNotFound("event not found for this agent")
    if source_id and not agent_id:
        raise EvidenceNotFound("source not found")
    if evidence_id and not agent_id:
        raise EvidenceNotFound("evidence not found")
    try:
        research = build_agent_research_transparency(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            source_id=source_id,
            from_ts=from_ts,
            to_ts=to_ts,
            limit=1000,
            offset=0,
        )
    except ResearchNotFound as exc:
        raise EvidenceNotFound(exc.detail) from exc

    memory_pack: dict[str, Any] | None = None
    if agent_id:
        try:
            memory_pack = build_agent_memory_transparency(
                db,
                project,
                run,
                agent_id=agent_id,
                from_ts=from_ts,
                to_ts=to_ts,
                limit=1000,
                offset=0,
            )
        except MemoryNotFound as exc:
            raise EvidenceNotFound(exc.detail) from exc

    activities = list(research.get("research_activities") or [])
    sources = list(research.get("sources") or [])
    evidence_refs = list(research.get("evidence_references") or [])
    memories = _overlay_memory(list(research.get("memory_relationships") or []), memory_pack)
    communications = list(research.get("communication_relationships") or [])

    selected_evidence = None
    if evidence_id:
        selected_evidence = next(
            (item for item in evidence_refs if str(item.get("evidence_id")) == str(evidence_id)),
            None,
        )
        if selected_evidence is None:
            raise EvidenceNotFound("evidence not found")

    timeline = _build_timeline(
        agent_id=agent_id,
        activities=activities,
        sources=sources,
        evidence=evidence_refs,
        memories=memories,
        communications=communications,
    )
    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), 1000)
    page = timeline[safe_offset : safe_offset + safe_limit]

    research_summary = research.get("summary") if agent_id else None
    summary = None
    if agent_id and research_summary is not None:
        summary = {
            "research_activity_count": research_summary.get("research_activity_count"),
            "source_count": research_summary.get("source_reference_count"),
            "evidence_reference_count": research_summary.get("evidence_reference_count"),
            "memory_count": len(memories),
            "communication_count": len(communications),
            "first_research_at": research_summary.get("first_research_at"),
            "last_research_at": research_summary.get("last_research_at"),
        }

    selected_event = research.get("selected_event")
    empty_state = None if agent_id else EMPTY_AGENT
    if agent_id and not activities:
        empty_state = EMPTY_RESEARCH

    agents_out = []
    for card in research.get("agents") or []:
        agents_out.append(
            {
                "agent_id": card.get("agent_id"),
                "role": _redact(card.get("role")) if isinstance(card.get("role"), str) else card.get("role"),
                "viewpoint": _redact(card.get("viewpoint")) if isinstance(card.get("viewpoint"), str) else card.get("viewpoint"),
                "memory_scope": card.get("memory_scope"),
                "research_activity_count": card.get("research_activity_count"),
                "source_count": card.get("source_reference_count"),
                "evidence_reference_count": card.get("evidence_reference_count"),
                "memory_stored": card.get("memory_stored"),
                "memory_used": card.get("memory_used"),
            }
        )

    selected_card = next((row for row in agents_out if row["agent_id"] == agent_id), None) if agent_id else None

    return {
        "note": NOTE,
        "event_note": EVENT_NOTE,
        "evidence_note": EVIDENCE_NOTE,
        "memory_note": MEMORY_NOTE,
        "communication_note": COMM_NOTE,
        "decision_note": DECISION_NOTE,
        "live_note": LIVE_NOTE,
        "empty_agent": EMPTY_AGENT,
        "empty_research": EMPTY_RESEARCH,
        "empty_evidence": EMPTY_EVIDENCE,
        "empty_source": EMPTY_SOURCE,
        "empty_memory": EMPTY_MEMORY,
        "empty_communication": EMPTY_COMM,
        "empty_agents": EMPTY_AGENTS,
        "project_id": project.id,
        "run": research.get("run"),
        "agents": agents_out,
        "selected_agent": selected_card,
        "summary": summary,
        "research_activities": activities,
        "sources": sources,
        "evidence_references": evidence_refs,
        "memory_records": memories,
        "communications": communications,
        "timeline": page,
        "decision_relationships": list(research.get("decision_relationships") or []),
        "selected_event": selected_event,
        "selected_source": research.get("selected_source"),
        "selected_evidence": selected_evidence,
        "related_links": _related_links(
            project.id,
            run.id,
            agent_id,
            (selected_event or {}).get("event_id") if selected_event else None,
        ),
        "live": research.get("live", False),
        "empty_state": empty_state,
        "limit": safe_limit,
        "offset": safe_offset,
        "total": len(timeline),
    }
