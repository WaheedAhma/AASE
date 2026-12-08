"""Project Agent Observatory: cross-run factual telemetry. Not a ranking or intelligence evaluation."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentSpecRow, Project, Run
from app.services.observability.historical_agent import COMPLETED_STATES, _iso, _record
from app.services.state_machine import RunState
from app.services.trust_gate.patterns import redact_secrets

OBSERVATORY_NOTE = (
    "These metrics describe observable participation and recorded relationships. "
    "They do not measure intelligence, reasoning quality, or agent value."
)
DEFAULT_RUN_LIMIT = 20
MAX_RUN_LIMIT = 100
DEFAULT_AGENT_LIMIT = 100
MAX_AGENT_LIMIT = 200
SORT_FIELDS = frozenset(
    {"started_at", "activity", "communications", "memory_used", "model_calls", "evidence_refs"}
)
TERMINAL_LIVE = frozenset(
    {RunState.SYNTHESIZING, RunState.CANCELLED, RunState.FAILED, RunState.DEGRADED_COMPLETE}
)


def _run_state(state: str | None) -> RunState | None:
    try:
        return RunState(state or "")
    except ValueError:
        return None


def _empty_activity() -> dict[str, int]:
    return {
        "total": 0,
        "exploration": 0,
        "conversation": 0,
        "proposal": 0,
        "critique": 0,
        "steer": 0,
    }


def _collect_records(db: Session, project_id: str) -> tuple[list[Run], dict[str, list[dict[str, Any]]]]:
    runs = (
        db.query(Run)
        .filter(Run.project_id == project_id)
        .order_by(Run.created_at.desc(), Run.id.desc())
        .all()
    )
    by_run: dict[str, list[dict[str, Any]]] = {}
    for run in runs:
        specs = db.query(AgentSpecRow).filter(AgentSpecRow.run_id == run.id).all()
        items: list[dict[str, Any]] = []
        for spec in specs:
            payload = dict(spec.payload or {})
            agent_id = str(payload.get("id") or "")
            if not agent_id:
                continue
            rec = _record(db, run, agent_id, payload)
            if rec:
                items.append(rec)
        by_run[run.id] = items
    return runs, by_run


def _agent_row(agent_id: str, records: list[dict[str, Any]]) -> dict[str, Any]:
    records = sorted(
        records, key=lambda row: (row.get("started_at") or "", row.get("run_id") or ""), reverse=True
    )
    latest_role = records[0]["agent"]["role"] if records else None
    activity = _empty_activity()
    sent = 0
    received = 0
    stored = 0
    used = 0
    calls = 0
    tokens: list[int] = []
    costs: list[float] = []
    latencies: list[float] = []
    exec_counts: list[int] = []
    exec_durations: list[float] = []
    findings = 0
    unique_refs: list[int] = []
    units = 0
    percents: list[float] = []
    proposals = 0
    linked = 0
    influences: list[bool] = []
    participation = 0
    completed = 0
    failed = 0
    for row in records:
        state = _run_state(row["run_status"])
        if state in COMPLETED_STATES:
            completed += 1
        elif state == RunState.FAILED:
            failed += 1
        for key in activity:
            activity[key] += int(row["activity"].get(key, 0) or 0)
        sent += row["communications"]["sent"]
        received += row["communications"]["received"]
        stored += row["memory"]["stored"]
        used += row["memory"]["used"]
        calls += row["model"]["calls"]
        if row["model"]["tokens"] is not None:
            tokens.append(int(row["model"]["tokens"]))
        if row["model"]["cost"] is not None:
            costs.append(float(row["model"]["cost"]))
        if row["model"]["latency_ms"] is not None:
            latencies.append(float(row["model"]["latency_ms"]))
        if row["execution"]["count"] is not None:
            exec_counts.append(int(row["execution"]["count"]))
        if row["execution"]["total_duration_ms"] is not None:
            exec_durations.append(float(row["execution"]["total_duration_ms"]))
        findings += row["evidence"]["findings"]
        if row["evidence"]["unique_evidence_ref_count"] is not None:
            unique_refs.append(int(row["evidence"]["unique_evidence_ref_count"]))
        units += row["contribution"]["units"]
        if row["contribution"]["percentage"] is not None:
            percents.append(float(row["contribution"]["percentage"]))
        proposals += row["impact"]["proposals"]
        linked += row["impact"]["linked_candidates"]
        if row["impact"]["decision_influence"] is not None:
            influences.append(bool(row["impact"]["decision_influence"]))
        participation += row["discussion"]["participation_count"]
    return {
        "agent_id": agent_id,
        "latest_role": latest_role,
        "run_count": len(records),
        "completed_run_count": completed,
        "failed_run_count": failed,
        "activity": activity,
        "communications": {"sent": sent, "received": received},
        "memory": {"stored": stored, "used": used},
        "model": {
            "calls": calls,
            "tokens": sum(tokens) if tokens else None,
            "cost": sum(costs) if costs else None,
            "latency_ms": sum(latencies) if latencies else None,
        },
        "execution": {
            "count": sum(exec_counts) if exec_counts else None,
            "duration_ms": sum(exec_durations) if exec_durations else None,
        },
        "evidence": {
            "findings": findings,
            "unique_refs": sum(unique_refs) if unique_refs else None,
        },
        "contribution": {
            "units": units,
            "percentage_available_run_count": len(percents),
            "average_percentage": (sum(percents) / len(percents)) if percents else None,
        },
        "impact": {
            "proposals": proposals,
            "linked_candidates": linked,
            "decision_influence_count": sum(1 for item in influences if item) if influences else None,
        },
        "discussion": {"participation_count": participation},
    }


def _matrix_run(run: Run, records: list[dict[str, Any]]) -> dict[str, Any]:
    state = _run_state(run.state)
    live = state is not None and state not in TERMINAL_LIVE
    return {
        "run_id": run.id,
        "question": redact_secrets(run.query),
        "status": run.state,
        "started_at": _iso(run.created_at),
        "live": live,
        "agent_metrics": [
            {
                "agent_id": rec["agent"]["agent_id"],
                "role": rec["agent"]["role"],
                "activity": rec["activity"]["total"],
                "communications": rec["communications"]["sent"] + rec["communications"]["received"],
                "memory_used": rec["memory"]["used"],
                "model_calls": rec["model"]["calls"],
                "evidence_refs": rec["evidence"]["unique_evidence_ref_count"],
                "contribution_percentage": rec["contribution"]["percentage"],
                "decision_influence": rec["impact"]["decision_influence"],
            }
            for rec in sorted(records, key=lambda row: row["agent"]["agent_id"])
        ],
    }


def _agent_sort_key(row: dict[str, Any], field: str) -> tuple[Any, ...]:
    if field == "activity":
        return (row["activity"]["total"], row["agent_id"])
    if field == "communications":
        return (row["communications"]["sent"] + row["communications"]["received"], row["agent_id"])
    if field == "memory_used":
        return (row["memory"]["used"], row["agent_id"])
    if field == "model_calls":
        return (row["model"]["calls"], row["agent_id"])
    if field == "evidence_refs":
        refs = row["evidence"]["unique_refs"]
        return (0 if refs is None else 1, refs or 0, row["agent_id"])
    return (row["agent_id"],)


def build_project_agent_observatory(
    db: Session,
    project: Project,
    *,
    run_limit: int = DEFAULT_RUN_LIMIT,
    agent_limit: int = DEFAULT_AGENT_LIMIT,
    run_offset: int = 0,
    agent_offset: int = 0,
    sort_by: str = "started_at",
    order: str = "desc",
) -> dict[str, Any]:
    if sort_by in SORT_FIELDS:
        field = sort_by
        reverse = str(order).lower() != "asc"
    else:
        field = "started_at"
        reverse = True
    runs, by_run = _collect_records(db, project.id)
    if field == "started_at":
        runs.sort(key=lambda run: (_iso(run.created_at) or "", run.id), reverse=reverse)
    else:

        def run_metric(run: Run) -> tuple[Any, ...]:
            recs = by_run.get(run.id, [])
            if field == "activity":
                present, value = 1, sum(row["activity"]["total"] for row in recs)
            elif field == "communications":
                present, value = 1, sum(
                    row["communications"]["sent"] + row["communications"]["received"] for row in recs
                )
            elif field == "memory_used":
                present, value = 1, sum(row["memory"]["used"] for row in recs)
            elif field == "model_calls":
                present, value = 1, sum(row["model"]["calls"] for row in recs)
            else:
                available = [
                    row["evidence"]["unique_evidence_ref_count"]
                    for row in recs
                    if row["evidence"]["unique_evidence_ref_count"] is not None
                ]
                present, value = (1, sum(available)) if available else (0, 0)
            return (present, value, _iso(run.created_at) or "", run.id)

        runs.sort(key=run_metric, reverse=reverse)

    safe_run_off = max(0, run_offset)
    safe_run_lim = min(max(1, run_limit), MAX_RUN_LIMIT)
    run_page = runs[safe_run_off : safe_run_off + safe_run_lim]

    by_agent: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for recs in by_run.values():
        for rec in recs:
            by_agent[rec["agent"]["agent_id"]].append(rec)
    agents = [_agent_row(agent_id, recs) for agent_id, recs in by_agent.items()]
    if field == "started_at":
        agents.sort(key=lambda row: row["agent_id"])
    else:
        agents.sort(key=lambda row: _agent_sort_key(row, field), reverse=reverse)
    safe_agent_off = max(0, agent_offset)
    safe_agent_lim = min(max(1, agent_limit), MAX_AGENT_LIMIT)
    agent_page = agents[safe_agent_off : safe_agent_off + safe_agent_lim]

    completed = 0
    failed = 0
    for run in runs:
        state = _run_state(run.state)
        if state in COMPLETED_STATES:
            completed += 1
        elif state == RunState.FAILED:
            failed += 1
    all_recs = [rec for recs in by_run.values() for rec in recs]
    evidence_vals = [
        rec["evidence"]["unique_evidence_ref_count"]
        for rec in all_recs
        if rec["evidence"]["unique_evidence_ref_count"] is not None
    ]
    return {
        "project_id": project.id,
        "note": OBSERVATORY_NOTE,
        "runs": {
            "items": [_matrix_run(run, by_run.get(run.id, [])) for run in run_page],
            "total": len(runs),
            "limit": safe_run_lim,
            "offset": safe_run_off,
        },
        "agents": {
            "items": agent_page,
            "total": len(agents),
            "limit": safe_agent_lim,
            "offset": safe_agent_off,
        },
        "summary": {
            "run_count": len(runs),
            "agent_count": len(agents),
            "completed_run_count": completed,
            "failed_run_count": failed,
            "total_activity_events": sum(rec["activity"]["total"] for rec in all_recs),
            "total_communications": sum(
                rec["communications"]["sent"] + rec["communications"]["received"] for rec in all_recs
            ),
            "total_memory_used": sum(rec["memory"]["used"] for rec in all_recs),
            "total_model_calls": sum(rec["model"]["calls"] for rec in all_recs),
            "total_evidence_refs": sum(evidence_vals) if evidence_vals else None,
        },
        "sort_by": field,
        "order": "desc" if reverse else "asc",
    }
