"""Project observability overview: compose existing builders. Not a ranking or intelligence score."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import Project, Run
from app.services.observability.project_agent_observatory import build_project_agent_observatory
from app.services.observability.project_run_analytics import build_project_run_analytics
from app.services.observability.project_run_history import _direction
from app.services.observability.run_analytics import build_run_analytics
from app.services.observability.run_comparison import _numeric
from app.services.trust_gate.patterns import redact_secrets

OVERVIEW_NOTE = (
    "Recorded activity and system telemetry across this project. "
    "These metrics describe observable participation. They do not measure intelligence, "
    "reasoning quality, or agent value."
)
DEFAULT_RUN_LIMIT = 20
DEFAULT_AGENT_LIMIT = 20
MAX_RUN_LIMIT = 100
MAX_AGENT_LIMIT = 100
ACTIVITY_LIMIT = 40

CATEGORY = {
    "agent": "Agent",
    "memory": "Memory",
    "communication": "Communication",
    "conversation": "Conversation",
    "proposal": "Decision",
    "critique": "Decision",
    "execution": "Execution",
    "model": "Model",
    "system": "System",
}


def _category(event_type: str, filter_type: str) -> str:
    if event_type in {"exploration", "context_pack"}:
        return "Research"
    if event_type in {"candidate", "final_output", "proposal", "critic", "critique"}:
        return "Decision"
    return CATEGORY.get(filter_type, "System")


def _agent_card(row: dict[str, Any]) -> dict[str, Any]:
    execution = row.get("execution") or {}
    evidence = row.get("evidence") or {}
    contrib = row.get("contribution") or {}
    impact = row.get("impact") or {}
    comm = row.get("communications") or {}
    activity = row.get("activity") or {}
    model = row.get("model") or {}
    return {
        "agent_id": row["agent_id"],
        "run_count": row.get("run_count", 0),
        "activity_count": activity.get("total", 0),
        "communications_sent": comm.get("sent", 0),
        "communications_received": comm.get("received", 0),
        "memory_used": (row.get("memory") or {}).get("used", 0),
        "model_calls": model.get("calls", 0),
        "execution_count": execution.get("count"),
        "execution_duration": execution.get("duration_ms"),
        "evidence_refs": evidence.get("unique_refs"),
        "contribution_units": contrib.get("units", 0),
        "contribution_percentage": contrib.get("average_percentage"),
        "decision_influence_count": impact.get("decision_influence_count"),
    }


def _candidate_trends(runs: list[dict[str, Any]]) -> dict[str, Any]:
    chrono = sorted(runs, key=lambda row: (row.get("started_at") or "", row.get("run_id") or ""))
    previous = None
    increased = decreased = unchanged = not_comparable = 0
    last = None
    for row in chrono:
        pack = _numeric(previous, row.get("candidate_count"))
        item = {
            "delta": pack["delta"],
            "percentage_change": pack["percentage_change"],
            "comparable": pack["comparable"],
            "direction": _direction(pack["delta"], pack["comparable"]),
        }
        if not item["comparable"]:
            not_comparable += 1
        else:
            last = item
            delta = item["delta"]
            if delta is None:
                not_comparable += 1
            elif delta > 0:
                increased += 1
            elif delta < 0:
                decreased += 1
            else:
                unchanged += 1
        previous = row.get("candidate_count")
    return {
        "increased": increased,
        "decreased": decreased,
        "unchanged": unchanged,
        "not_comparable": not_comparable,
        "latest_delta": None if last is None else last.get("delta"),
        "latest_percentage_change": None if last is None else last.get("percentage_change"),
        "latest_direction": None if last is None else last.get("direction"),
        "comparable": last is not None and bool(last.get("comparable")),
    }


def _activity_feed(db: Session, runs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for row in runs:
        run = db.get(Run, row["run_id"])
        if run is None:
            continue
        pack = build_run_analytics(db, run, limit=20, offset=0)
        for item in pack.get("timeline") or []:
            title = item.get("title")
            items.append(
                {
                    "event_id": None if item.get("event_id") is None else str(item.get("event_id")),
                    "run_id": row["run_id"],
                    "timestamp": item.get("timestamp"),
                    "category": _category(str(item.get("type") or ""), str(item.get("filter_type") or "")),
                    "title": redact_secrets(str(title)) if title else None,
                    "agent_id": item.get("agent_id"),
                    "stage": item.get("stage"),
                }
            )
    items.sort(key=lambda row: (row.get("timestamp") or "", row.get("event_id") or ""), reverse=True)
    return items[:ACTIVITY_LIMIT]


def build_project_overview(
    db: Session,
    project: Project,
    *,
    run_limit: int = DEFAULT_RUN_LIMIT,
    agent_limit: int = DEFAULT_AGENT_LIMIT,
    from_ts: str | None = None,
    to_ts: str | None = None,
    state: str | None = None,
) -> dict[str, Any]:
    safe_runs = min(max(1, run_limit), MAX_RUN_LIMIT)
    safe_agents = min(max(1, agent_limit), MAX_AGENT_LIMIT)
    analytics = build_project_run_analytics(
        db,
        project,
        limit=safe_runs,
        offset=0,
        from_ts=from_ts,
        to_ts=to_ts,
        state=state,
        sort_by="started_at",
        order="desc",
    )
    observatory = build_project_agent_observatory(
        db,
        project,
        run_limit=safe_runs,
        agent_limit=MAX_AGENT_LIMIT,
        run_offset=0,
        agent_offset=0,
        sort_by="started_at",
        order="desc",
    )
    agent_items = (observatory.get("agents") or {}).get("items") or []
    agents = sorted([_agent_card(row) for row in agent_items], key=lambda row: row["agent_id"])[:safe_agents]
    summary = analytics["summary"]
    runs = analytics["runs"]
    trends = dict(analytics.get("trends") or {})
    trends["candidate_count"] = _candidate_trends(runs)
    agent_count = int((observatory.get("summary") or {}).get("agent_count") or len(agent_items))
    return {
        "note": OVERVIEW_NOTE,
        "project_id": project.id,
        "summary": {
            "project_id": project.id,
            "total_runs": summary["total_runs"],
            "completed_runs": summary["completed_runs"],
            "failed_runs": summary["failed_runs"],
            "cancelled_runs": summary["cancelled_runs"],
            "degraded_runs": summary["degraded_runs"],
            "active_runs": summary["active_runs"],
            "synthesizing_runs": summary["synthesizing_runs"],
            "agent_count": agent_count,
            "activity_count": summary["activity_count"],
            "communications": summary["communication_count"],
            "conversations": summary["conversation_count"],
            "explorations": summary["exploration_count"],
            "proposals": summary["proposal_count"],
            "critiques": summary["critique_count"],
            "steer": summary["steer_count"],
            "memory_stored": summary["memory_stored"],
            "memory_used": summary["memory_used"],
            "model_calls": summary["model_calls"],
            "model_tokens": summary["model_tokens"],
            "execution_count": summary["execution_count"],
            "execution_duration": summary["execution_duration"],
            "evidence_refs": summary["evidence_refs"],
            "candidate_count": summary["candidate_count"],
        },
        "runs": runs,
        "agents": agents,
        "activity": _activity_feed(db, runs),
        "trends": trends,
        "state_distribution": analytics.get("state_distribution") or {},
        "live": analytics.get("live", False),
        "run_limit": safe_runs,
        "agent_limit": safe_agents,
        "filtered_run_count": analytics.get("filtered_count", len(runs)),
    }
