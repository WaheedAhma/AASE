"""Run-to-run agent trends from persisted observability. Not a ranking or intelligence score."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy.orm import Session

from app.models import Project
from app.services.observability.historical_agent import (
    _agent_ids_in_project,
    _record,
    _runs_for_agent,
)

TRENDS_NOTE = (
    "Run-to-run trends show recorded observability metrics for this agent across the selected project runs. "
    "These metrics describe observable participation and telemetry. They do not measure intelligence, "
    "reasoning quality, or agent value."
)
DEFAULT_RUN_LIMIT = 20
MAX_RUN_LIMIT = 100
SORT_FIELDS = frozenset(
    {
        "started_at",
        "activity_count",
        "communications",
        "memory_used",
        "model_calls",
        "execution_duration",
        "contribution_units",
    }
)


def _parse_ts(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=UTC)
    return parsed


def _duration_ms(started: str | None, completed: str | None) -> float | None:
    start = _parse_ts(started)
    end = _parse_ts(completed)
    if start is None or end is None:
        return None
    return (end - start).total_seconds() * 1000.0


def _change(previous: float | int | None, current: float | int | None) -> dict[str, Any]:
    if previous is None or current is None:
        return {"delta": None, "percentage_change": None, "available": False}
    prev = float(previous)
    curr = float(current)
    delta = curr - prev
    pct = None if prev == 0 else (delta / prev) * 100.0
    return {"delta": delta, "percentage_change": pct, "available": True}


def _metrics(record: dict[str, Any]) -> dict[str, Any]:
    comm = record["communications"]
    model = record["model"]
    execution = record["execution"]
    evidence = record["evidence"]
    return {
        "activity_count": record["activity"]["total"],
        "communications_sent": comm["sent"],
        "communications_received": comm["received"],
        "conversation_count": record["activity"]["conversation"],
        "exploration_count": record["activity"]["exploration"],
        "proposal_count": record["activity"]["proposal"],
        "critique_count": record["activity"]["critique"],
        "memory_stored": record["memory"]["stored"],
        "memory_used": record["memory"]["used"],
        "model_calls": model["calls"],
        "model_tokens": model["tokens"],
        "model_cost": model["cost"],
        "model_latency": model["latency_ms"],
        "execution_count": execution["count"],
        "execution_duration": execution["total_duration_ms"],
        "evidence_ref_count": evidence["unique_evidence_ref_count"],
        "contribution_units": record["contribution"]["units"],
        "contribution_percentage": record["contribution"]["percentage"],
        "decision_influence": record["impact"]["decision_influence"],
    }


def _row(record: dict[str, Any], previous: dict[str, Any] | None) -> dict[str, Any]:
    metrics = _metrics(record)
    prev_metrics = _metrics(previous) if previous else None
    numeric = (
        "activity_count",
        "communications_sent",
        "communications_received",
        "memory_used",
        "model_calls",
        "execution_duration",
        "contribution_units",
        "contribution_percentage",
        "model_tokens",
        "model_cost",
        "model_latency",
        "execution_count",
        "evidence_ref_count",
    )
    changes: dict[str, Any] = {}
    for key in numeric:
        prior = None if prev_metrics is None else prev_metrics.get(key)
        changes[key] = _change(prior, metrics.get(key))
    comm_prev = None
    comm_curr = metrics["communications_sent"] + metrics["communications_received"]
    if prev_metrics is not None:
        comm_prev = prev_metrics["communications_sent"] + prev_metrics["communications_received"]
    changes["communications"] = _change(comm_prev, comm_curr)
    return {
        "run_id": record["run_id"],
        "question": record["question"],
        "run_state": record["run_status"],
        "started_at": record["started_at"],
        "completed_at": record["completed_at"],
        "duration": _duration_ms(record["started_at"], record["completed_at"]),
        "live": record["live"],
        "terminal": record["terminal"],
        **metrics,
        "changes": changes,
    }


def _sort_key(row: dict[str, Any], field: str) -> tuple[Any, ...]:
    started = row.get("started_at") or ""
    run_id = row.get("run_id") or ""
    if field == "activity_count":
        return (row["activity_count"], started, run_id)
    if field == "communications":
        return (row["communications_sent"] + row["communications_received"], started, run_id)
    if field == "memory_used":
        return (row["memory_used"], started, run_id)
    if field == "model_calls":
        return (row["model_calls"], started, run_id)
    if field == "execution_duration":
        dur = row["execution_duration"]
        return (0 if dur is None else 1, dur or 0, started, run_id)
    if field == "contribution_units":
        return (row["contribution_units"], started, run_id)
    return (started, run_id)


def _summary(rows: list[dict[str, Any]]) -> dict[str, Any]:
    exec_durs = [row["execution_duration"] for row in rows if row["execution_duration"] is not None]
    return {
        "run_count": len(rows),
        "total_activity": sum(row["activity_count"] for row in rows),
        "total_communications": sum(
            row["communications_sent"] + row["communications_received"] for row in rows
        ),
        "total_memory_used": sum(row["memory_used"] for row in rows),
        "total_model_calls": sum(row["model_calls"] for row in rows),
        "total_execution_duration": sum(exec_durs) if exec_durs else None,
        "total_contribution_units": sum(row["contribution_units"] for row in rows),
    }


def build_agent_trends(
    db: Session,
    project: Project,
    *,
    agent_id: str | None = None,
    run_limit: int = DEFAULT_RUN_LIMIT,
    run_offset: int = 0,
    from_ts: str | None = None,
    to_ts: str | None = None,
    sort_by: str = "started_at",
    order: str = "desc",
) -> dict[str, Any] | None:
    ids = _agent_ids_in_project(db, project.id)
    agents = [{"agent_id": aid} for aid in ids]
    if not agent_id:
        return {
            "project_id": project.id,
            "note": TRENDS_NOTE,
            "agent": None,
            "agents": agents,
            "runs": [],
            "summary": _summary([]),
            "sort_by": "started_at",
            "order": "desc",
            "filtered_count": 0,
            "limit": min(max(1, run_limit), MAX_RUN_LIMIT),
            "offset": max(0, run_offset),
        }
    if agent_id not in ids:
        return None
    pairs = _runs_for_agent(db, project.id, agent_id)
    records: list[dict[str, Any]] = []
    for run, payload in pairs:
        item = _record(db, run, agent_id, payload)
        if item:
            records.append(item)
    start = _parse_ts(from_ts)
    end = _parse_ts(to_ts)
    if start or end:
        kept: list[dict[str, Any]] = []
        for rec in records:
            stamp = _parse_ts(rec.get("started_at"))
            if start is not None and (stamp is None or stamp < start):
                continue
            if end is not None and (stamp is None or stamp > end):
                continue
            kept.append(rec)
        records = kept
    records.sort(key=lambda rec: (rec.get("started_at") or "", rec.get("run_id") or ""), reverse=True)
    safe_off = max(0, run_offset)
    safe_lim = min(max(1, run_limit), MAX_RUN_LIMIT)
    window = records[safe_off : safe_off + safe_lim]
    window.sort(key=lambda rec: (rec.get("started_at") or "", rec.get("run_id") or ""))
    rows: list[dict[str, Any]] = []
    previous = None
    for rec in window:
        rows.append(_row(rec, previous))
        previous = rec
    if sort_by in SORT_FIELDS:
        field = sort_by
        reverse = str(order).lower() != "asc"
    else:
        field = "started_at"
        reverse = True
    rows.sort(key=lambda row: _sort_key(row, field), reverse=reverse)
    snapshot = {}
    if window:
        newest = max(window, key=lambda rec: (rec.get("started_at") or "", rec.get("run_id") or ""))
        snapshot = newest.get("agent") or {}
    return {
        "project_id": project.id,
        "note": TRENDS_NOTE,
        "agent": {
            "agent_id": agent_id,
            "role": snapshot.get("role"),
            "memory_scope": snapshot.get("memory_scope"),
        },
        "agents": agents,
        "runs": rows,
        "summary": _summary(rows),
        "sort_by": field,
        "order": "desc" if reverse else "asc",
        "filtered_count": len(records),
        "limit": safe_lim,
        "offset": safe_off,
    }
