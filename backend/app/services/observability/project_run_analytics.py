"""Project-level run analytics dashboard. Aggregation of STEP 21 history; not a ranking."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import Project
from app.services.observability.project_run_history import (
    DEFAULT_LIMIT,
    MAX_LIMIT,
    build_project_run_history,
)

ANALYTICS_NOTE = (
    "Recorded observability across this project's runs. "
    "These metrics describe observable participation and telemetry. "
    "They do not measure intelligence, reasoning quality, or run quality."
)


def _calendar_bound(value: str | None, *, end: bool) -> str | None:
    if not value:
        return None
    text = value.strip()
    if "T" not in text and len(text) >= 10:
        day = text[:10]
        return f"{day}T23:59:59.999Z" if end else f"{day}T00:00:00.000Z"
    return text


def _optional_sum(values: list[Any]) -> Any:
    present = [value for value in values if value is not None]
    if not present:
        return None
    return sum(present)


def _totals(runs: list[dict[str, Any]]) -> dict[str, Any]:
    model_calls = sum(row.get("model_calls") or 0 for row in runs)
    return {
        "activity_count": sum(row.get("activity_count") or 0 for row in runs),
        "communication_count": sum(row.get("communication_count") or 0 for row in runs),
        "conversation_count": sum(row.get("conversation_count") or 0 for row in runs),
        "exploration_count": sum(row.get("exploration_count") or 0 for row in runs),
        "proposal_count": sum(row.get("proposal_count") or 0 for row in runs),
        "critique_count": sum(row.get("critique_count") or 0 for row in runs),
        "steer_count": sum(row.get("steer_count") or 0 for row in runs),
        "memory_stored": sum(row.get("memory_stored") or 0 for row in runs),
        "memory_used": sum(row.get("memory_used") or 0 for row in runs),
        "model_calls": model_calls,
        "model_tokens": None if model_calls == 0 else _optional_sum([row.get("model_tokens") for row in runs]),
        "model_cost": None if model_calls == 0 else _optional_sum([row.get("model_cost") for row in runs]),
        "model_latency": None if model_calls == 0 else _optional_sum([row.get("model_latency") for row in runs]),
        "execution_count": _optional_sum([row.get("execution_count") for row in runs]),
        "execution_duration": _optional_sum([row.get("execution_duration") for row in runs]),
        "evidence_refs": _optional_sum([row.get("evidence_refs") for row in runs]),
        "candidate_count": sum(row.get("candidate_count") or 0 for row in runs),
    }


def _run_row(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "run_id": row["run_id"],
        "question": row["question"],
        "state": row["state"],
        "started_at": row.get("started_at"),
        "completed_at": row.get("completed_at"),
        "duration": row.get("duration"),
        "agent_count": row.get("agent_count", 0),
        "live": row.get("live", False),
        "terminal": row.get("terminal", False),
        "activity_count": row.get("activity_count", 0),
        "communications": row.get("communication_count", 0),
        "memory_used": row.get("memory_used", 0),
        "memory_stored": row.get("memory_stored", 0),
        "model_calls": row.get("model_calls", 0),
        "model_tokens": row.get("model_tokens"),
        "model_cost": row.get("model_cost"),
        "model_latency": row.get("model_latency"),
        "execution_count": row.get("execution_count"),
        "execution_duration": row.get("execution_duration"),
        "evidence_refs": row.get("evidence_refs"),
        "candidate_count": row.get("candidate_count", 0),
        "conversation_count": row.get("conversation_count", 0),
        "exploration_count": row.get("exploration_count", 0),
        "proposal_count": row.get("proposal_count", 0),
        "critique_count": row.get("critique_count", 0),
        "steer_count": row.get("steer_count", 0),
        "contribution_units": row.get("contribution_units", 0),
        "contribution_percentage": row.get("contribution_percentage"),
        "decision_influence": row.get("decision_influence"),
        "changes": row.get("changes") or {},
    }


def build_project_run_analytics(
    db: Session,
    project: Project,
    *,
    limit: int = DEFAULT_LIMIT,
    offset: int = 0,
    from_ts: str | None = None,
    to_ts: str | None = None,
    state: str | None = None,
    sort_by: str = "started_at",
    order: str = "desc",
) -> dict[str, Any]:
    pack = build_project_run_history(
        db,
        project,
        limit=limit,
        offset=offset,
        from_ts=_calendar_bound(from_ts, end=False),
        to_ts=_calendar_bound(to_ts, end=True),
        state=state,
        sort_by=sort_by,
        order=order,
    )
    runs = [_run_row(row) for row in pack["runs"]]
    counts = pack["summary"]
    return {
        "note": ANALYTICS_NOTE,
        "project_id": pack["project_id"],
        "summary": {
            "project_id": pack["project_id"],
            "total_runs": counts["total_runs"],
            "completed_runs": counts["completed_runs"],
            "failed_runs": counts["failed_runs"],
            "cancelled_runs": counts["cancelled_runs"],
            "degraded_runs": counts["degraded_runs"],
            "active_runs": counts["active_runs"],
            "synthesizing_runs": counts["synthesizing_runs"],
            **_totals(runs),
        },
        "runs": runs,
        "trends": pack["trends"],
        "state_distribution": pack["state_distribution"],
        "sort_by": pack["sort_by"],
        "order": pack["order"],
        "filtered_count": pack["filtered_count"],
        "limit": pack["limit"],
        "offset": pack["offset"],
        "live": any(row.get("live") for row in runs),
    }
