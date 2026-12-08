"""Read-only agent audit export over existing observability metadata."""

from __future__ import annotations

import csv
from io import StringIO
from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import Project, Run
from app.services.observability.agent_observability_search import _matches_status, _redact
from app.services.observability.agent_unified_timeline import (
    UnifiedTimelineNotFound,
    build_agent_unified_timeline,
)

NOTE = (
    "Agent audit is a read-only record of observable activity. "
    "It does not rank agents, measure quality, or assign causal responsibility."
)
PRIVACY_NOTE = "Only observable audit metadata is shown. Private reasoning and content are excluded."
EMPTY_FILTERS = "No observable audit records match the current filters."
EMPTY_TELEMETRY = "Audit information is not available for this run."
SELECT_AGENT = "Select an agent to inspect its observable audit trail."
LIVE_NOTE = "The run is still in progress. Audit data may change."
RESULT_AVAILABLE = "Final result available"
RESULT_MISSING = "Final result is not available yet."
SOURCE_LIMIT = 1000
CSV_COLUMNS = (
    "timestamp",
    "id",
    "agent_id",
    "category",
    "record_type",
    "title",
    "status",
    "event_id",
    "source_id",
    "memory_id",
    "candidate_id",
    "related_event_id",
)


class AuditNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _cell(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return _redact(value)
    return str(value)


def _audit_row(item: dict[str, Any]) -> dict[str, Any]:
    title = item.get("title")
    status = item.get("status")
    source_id = item.get("related_source_id") or item.get("source_id")
    return {
        "id": item.get("id"),
        "timestamp": item.get("timestamp"),
        "agent_id": item.get("agent_id"),
        "category": item.get("category"),
        "title": _redact(title) if isinstance(title, str) else title,
        "status": _redact(status) if isinstance(status, str) else status,
        "event_id": item.get("event_id"),
        "source_id": _redact(source_id) if isinstance(source_id, str) else source_id,
        "memory_id": item.get("related_memory_id") or item.get("memory_id"),
        "candidate_id": item.get("related_candidate_id") or item.get("candidate_id"),
        "related_event_id": item.get("related_event_id"),
        "record_type": item.get("event_type") or item.get("category"),
        "counts": item.get("counts"),
    }


def render_audit_csv(rows: list[dict[str, Any]]) -> str:
    buf = StringIO()
    writer = csv.DictWriter(buf, fieldnames=CSV_COLUMNS, extrasaction="ignore", lineterminator="\n")
    writer.writeheader()
    for row in rows:
        writer.writerow({column: _cell(row.get(column)) for column in CSV_COLUMNS})
    return buf.getvalue()


def build_agent_audit(
    db: Session,
    project: Project,
    run: Run,
    *,
    agent_id: str | None = None,
    event_id: str | None = None,
    category: str | None = None,
    from_ts: str | None = None,
    to_ts: str | None = None,
    status: str | None = None,
    limit: int = 200,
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
        raise AuditNotFound(exc.detail) from exc

    source = list(pack.get("timeline") or [])
    statuses = sorted({str(row.get("status")) for row in source if row.get("status") not in (None, "")})
    matched = [row for row in source if _matches_status(row, status)]
    matched.sort(key=lambda item: (str(item.get("timestamp") or ""), str(item.get("id") or "")), reverse=True)
    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), 1000)
    page = [_audit_row(row) for row in matched[safe_offset : safe_offset + safe_limit]]
    selected = None
    if event_id:
        selected = next((row for row in page if str(row.get("event_id")) == str(event_id)), None)
        if selected is None:
            found = next((row for row in matched if str(row.get("event_id")) == str(event_id)), None)
            if found is not None:
                selected = _audit_row(found)
    telemetry = bool(source)
    empty_state = None if page else (EMPTY_TELEMETRY if not telemetry else EMPTY_FILTERS)
    run_block = pack.get("run") or {}
    final = pack.get("final_result") or {}
    return {
        "note": NOTE,
        "privacy_note": PRIVACY_NOTE,
        "live_note": LIVE_NOTE,
        "empty_state": empty_state,
        "empty_filters": EMPTY_FILTERS,
        "empty_telemetry": EMPTY_TELEMETRY,
        "select_agent": SELECT_AGENT,
        "project_id": project.id,
        "run_id": run.id,
        "run": run_block,
        "agent_id": agent_id,
        "agents": pack.get("agents") or [],
        "available_categories": pack.get("available_categories") or [],
        "available_statuses": statuses,
        "filters": {
            "category": category,
            "status": status,
            "from": from_ts,
            "to": to_ts,
        },
        "rows": page,
        "selected": selected,
        "final_result": {
            "available": bool(final.get("available")),
            "status": RESULT_AVAILABLE if final.get("available") else RESULT_MISSING,
            "href": f"/workspace/{project.id}/runs/{quote(run.id)}",
            "note": LIVE_NOTE if run_block.get("live") else (RESULT_AVAILABLE if final.get("available") else RESULT_MISSING),
        },
        "navigation": pack.get("navigation") or [],
        "live": bool(pack.get("live")),
        "limit": safe_limit,
        "offset": safe_offset,
        "total": len(matched),
    }
