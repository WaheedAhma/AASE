"""Read-only search over safe agent observability metadata."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import Project, Run
from app.services.observability.agent_unified_timeline import (
    UnifiedTimelineNotFound,
    build_agent_unified_timeline,
)
from app.services.trust_gate.patterns import redact_secrets

NOTE = (
    "Search covers recorded observable metadata for this run. "
    "It does not rank agents, measure quality, or search private content."
)
PRIVACY_NOTE = "Search covers observable metadata only. Private reasoning and content are excluded."
EMPTY = "No observable records found."
EMPTY_HINT = "Try a different search term or adjust the filters."
LIVE_NOTE = "The run is still in progress. Observability data may change."
SOURCE_LIMIT = 1000
SEARCHABLE = (
    "id",
    "event_id",
    "agent_id",
    "category",
    "title",
    "status",
    "related_source_id",
    "related_memory_id",
    "related_candidate_id",
    "related_event_id",
    "model",
    "event_type",
    "timestamp",
    "communication_id",
)
CATEGORY_PATH = {
    "activity": "/agents/activity",
    "research": "/agents/research",
    "evidence": "/agents/evidence",
    "memory": "/agents/memory",
    "communication": "/agents/collaboration",
    "execution": "/agents/execution",
    "model_call": "/agents/execution",
    "conversation": "/agents/conversation-timeline",
    "contribution": "/agents/contribution",
    "decision": "/agents/decision",
    "trust": "/agents/trust",
    "impact": "/agents/impact",
    "result": "",
}


class ObservabilitySearchNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _redact(value: Any) -> Any:
    if isinstance(value, str):
        return redact_secrets(value)
    return value


def _normalize(value: Any) -> str:
    if value is None:
        return ""
    return " ".join(str(value).lower().split())


def _haystack(item: dict[str, Any], role: str | None) -> str:
    parts = [_normalize(item.get(key)) for key in SEARCHABLE]
    parts.append(_normalize(role))
    return " ".join(part for part in parts if part)


def _matches_query(item: dict[str, Any], query: str | None, role: str | None) -> bool:
    needle = _normalize(query)
    if not needle:
        return True
    return needle in _haystack(item, role)


def _matches_status(item: dict[str, Any], status: str | None) -> bool:
    wanted = _normalize(status)
    if not wanted:
        return True
    current = item.get("status")
    if current is None or current == "":
        return False
    return _normalize(current) == wanted


def _href(project_id: str, run_id: str, category: str, agent_id: str | None, event_id: str | None) -> str:
    if category == "result":
        return f"/workspace/{project_id}/runs/{quote(run_id)}"
    path = CATEGORY_PATH.get(category, "/agents/timeline")
    base = f"/workspace/{project_id}/runs/{quote(run_id)}{path}"
    if not agent_id:
        return base
    query = f"?agent={quote(agent_id)}"
    if event_id:
        query += f"&event={quote(str(event_id))}"
    return f"{base}{query}"


def _timeline_href(project_id: str, run_id: str, agent_id: str | None, event_id: str | None) -> str:
    return _href(project_id, run_id, "activity", agent_id, event_id).replace("/agents/activity", "/agents/timeline")


def _result_item(item: dict[str, Any], project_id: str, run_id: str) -> dict[str, Any]:
    category = str(item.get("category") or "")
    agent_id = item.get("agent_id")
    event_id = item.get("event_id")
    return {
        "id": item.get("id"),
        "timestamp": item.get("timestamp"),
        "agent_id": agent_id,
        "category": category,
        "title": _redact(item.get("title")) if isinstance(item.get("title"), str) else item.get("title"),
        "event_id": event_id,
        "event_type": item.get("event_type"),
        "status": _redact(item.get("status")) if isinstance(item.get("status"), str) else item.get("status"),
        "related_event_id": item.get("related_event_id"),
        "related_source_id": _redact(item.get("related_source_id")) if item.get("related_source_id") else None,
        "related_memory_id": item.get("related_memory_id"),
        "related_candidate_id": item.get("related_candidate_id"),
        "communication_id": item.get("communication_id"),
        "model": _redact(item.get("model")) if item.get("model") else None,
        "counts": item.get("counts"),
        "href": _href(project_id, run_id, category, agent_id, event_id),
        "timeline_href": _timeline_href(project_id, run_id, agent_id, event_id),
    }


def build_agent_observability_search(
    db: Session,
    project: Project,
    run: Run,
    *,
    agent_id: str | None = None,
    category: str | None = None,
    event_id: str | None = None,
    query: str | None = None,
    from_ts: str | None = None,
    to_ts: str | None = None,
    status: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> dict[str, Any]:
    try:
        pack = build_agent_unified_timeline(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            from_ts=from_ts,
            to_ts=to_ts,
            category=category,
            limit=SOURCE_LIMIT,
            offset=0,
        )
    except UnifiedTimelineNotFound as exc:
        raise ObservabilitySearchNotFound(exc.detail) from exc

    roles = {row.get("agent_id"): row.get("role") for row in pack.get("agents") or []}
    source = list(pack.get("timeline") or [])
    statuses = sorted({str(row.get("status")) for row in source if row.get("status") not in (None, "")})
    matched = [
        row
        for row in source
        if _matches_status(row, status) and _matches_query(row, query, roles.get(row.get("agent_id")))
    ]
    matched.sort(key=lambda item: (str(item.get("timestamp") or ""), str(item.get("id") or "")), reverse=True)
    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), 200)
    page = [_result_item(row, project.id, run.id) for row in matched[safe_offset : safe_offset + safe_limit]]
    selected = None
    if event_id:
        selected = next((row for row in page if str(row.get("event_id")) == str(event_id)), None)
        if selected is None:
            selected = next((row for row in matched if str(row.get("event_id")) == str(event_id)), None)
            if selected is not None:
                selected = _result_item(selected, project.id, run.id)

    return {
        "note": NOTE,
        "privacy_note": PRIVACY_NOTE,
        "live_note": LIVE_NOTE,
        "empty_state": EMPTY,
        "empty_hint": EMPTY_HINT,
        "project_id": project.id,
        "run": pack.get("run"),
        "agent_id": agent_id,
        "agents": pack.get("agents") or [],
        "available_categories": pack.get("available_categories") or [],
        "available_statuses": statuses,
        "category": category,
        "query": query,
        "status": status,
        "items": page,
        "selected": selected,
        "navigation": pack.get("navigation") or [],
        "live": bool(pack.get("live")),
        "limit": safe_limit,
        "offset": safe_offset,
        "total": len(matched),
    }
