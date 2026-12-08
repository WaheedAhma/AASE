"""Historical agent observatory: project-scoped aggregation of persisted run observability. Not a ranking or intelligence evaluation."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentEvent, AgentSpecRow, Project, Run
from app.services.observability.comparison import build_agent_comparison
from app.services.observability.impact import build_agent_impact
from app.services.state_machine import RunState
from app.services.trust_gate.patterns import redact_secrets

HISTORY_NOTE = (
    "Historical agent observatory aggregates persisted observability across runs in one project. "
    "It is not a ranking or intelligence evaluation."
)
DEFAULT_LIMIT = 50
MAX_LIMIT = 100
SORT_FIELDS = frozenset({"started_at", "activity", "model_calls", "communications", "memory_used"})
COMPLETED_STATES = frozenset({RunState.SYNTHESIZING, RunState.DEGRADED_COMPLETE})


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _spec_snapshot(payload: dict[str, Any], agent_id: str) -> dict[str, Any]:
    viewpoint = payload.get("viewpoint")
    scope = payload.get("memory_scope")
    role = payload.get("role")
    return {
        "agent_id": agent_id,
        "role": str(role) if role not in (None, "") else None,
        "viewpoint": redact_secrets(str(viewpoint)) if viewpoint not in (None, "") else None,
        "memory_scope": str(scope) if scope not in (None, "") else None,
    }


def _runs_for_agent(db: Session, project_id: str, agent_id: str) -> list[tuple[Run, dict[str, Any]]]:
    rows = (
        db.query(Run, AgentSpecRow)
        .join(AgentSpecRow, AgentSpecRow.run_id == Run.id)
        .filter(Run.project_id == project_id)
        .all()
    )
    out: list[tuple[Run, dict[str, Any]]] = []
    for run, spec in rows:
        payload = dict(spec.payload or {})
        if str(payload.get("id") or "") != agent_id:
            continue
        out.append((run, payload))
    return out


def _agent_ids_in_project(db: Session, project_id: str) -> list[str]:
    rows = (
        db.query(AgentSpecRow.payload)
        .join(Run, Run.id == AgentSpecRow.run_id)
        .filter(Run.project_id == project_id)
        .all()
    )
    ids: set[str] = set()
    for (payload,) in rows:
        agent_id = str((payload or {}).get("id") or "")
        if agent_id:
            ids.add(agent_id)
    return sorted(ids)


def _steer_count(db: Session, run_id: str, agent_id: str) -> int:
    return (
        db.query(AgentEvent)
        .filter(
            AgentEvent.run_id == run_id,
            AgentEvent.agent_id == agent_id,
            AgentEvent.event_type == "steer",
        )
        .count()
    )


def _record(db: Session, run: Run, agent_id: str, payload: dict[str, Any]) -> dict[str, Any] | None:
    pack = build_agent_comparison(db, run, agent_id)
    if pack is None:
        return None
    row = pack["agent"]
    talk = row.get("discussion") or {}
    execution = row.get("execution")
    model = row.get("model") or {}
    terminal = pack["terminal"]
    impact_pack = build_agent_impact(db, run, agent_id)
    impact_card = (impact_pack or {}).get("agent") or {}
    findings = impact_card.get("findings") or {}
    proposals = impact_card.get("proposals") or {}
    decision = impact_card.get("decision") or {}
    return {
        "run_id": run.id,
        "project_id": run.project_id,
        "question": redact_secrets(run.query),
        "run_status": run.state,
        "terminal": terminal,
        "live": not terminal,
        "started_at": _iso(run.created_at),
        "completed_at": _iso(run.updated_at) if terminal else None,
        "agent": _spec_snapshot(payload, agent_id),
        "activity": {
            "total": row["activity"]["activity_count"],
            "exploration": row["activity"]["exploration_count"],
            "conversation": row["activity"]["conversation_count"],
            "proposal": row["activity"]["proposal_count"],
            "critique": row["activity"]["critique_count"],
            "steer": _steer_count(db, run.id, agent_id),
        },
        "communications": {
            "sent": row["communications"]["sent"],
            "received": row["communications"]["received"],
        },
        "memory": {
            "stored": row["memory"]["stored_count"],
            "used": row["memory"]["used_in_run"],
        },
        "execution": {
            "count": None if execution is None else execution.get("count"),
            "total_duration_ms": None if execution is None else execution.get("duration_ms"),
        },
        "model": {
            "calls": model.get("calls", 0),
            "tokens": model.get("total_tokens"),
            "cost": model.get("cost_usd"),
            "latency_ms": model.get("latency_ms"),
        },
        "evidence": {
            "findings": findings.get("count", 0),
            "evidence_ref_count": row["impact"]["evidence_ref_count"],
            "unique_evidence_ref_count": row["impact"]["evidence_ref_count"],
        },
        "contribution": {
            "units": row["contribution"]["units"],
            "percentage": row["contribution"]["percentage"],
        },
        "impact": {
            "findings": findings.get("count", 0),
            "evidence_ref_count": findings.get("evidence_ref_count", 0),
            "proposals": proposals.get("count", 0),
            "linked_candidates": proposals.get("linked_candidates", 0),
            "decision_influence": decision.get("decision_influence"),
        },
        "discussion": {
            "participation_count": sum(
                int(talk.get(key, 0) or 0)
                for key in (
                    "conversation_count",
                    "communication_count",
                    "proposal_count",
                    "critique_count",
                    "consensus_count",
                )
            ),
        },
    }


def _sort_tuple(record: dict[str, Any], field: str) -> tuple[Any, ...]:
    started = record.get("started_at") or ""
    run_id = record.get("run_id") or ""
    if field == "activity":
        return (record["activity"]["total"], started, run_id)
    if field == "model_calls":
        return (record["model"]["calls"], started, run_id)
    if field == "communications":
        comm = record["communications"]
        return (comm["sent"] + comm["received"], started, run_id)
    if field == "memory_used":
        return (record["memory"]["used"], started, run_id)
    return (started, run_id)


def _summary(project_id: str, agent_id: str, records: list[dict[str, Any]]) -> dict[str, Any]:
    percents = [
        row["contribution"]["percentage"]
        for row in records
        if row["contribution"]["percentage"] is not None
    ]
    tokens = [row["model"]["tokens"] for row in records if row["model"]["tokens"] is not None]
    costs = [row["model"]["cost"] for row in records if row["model"]["cost"] is not None]
    exec_counts = [row["execution"]["count"] for row in records if row["execution"]["count"] is not None]
    exec_durations = [
        row["execution"]["total_duration_ms"]
        for row in records
        if row["execution"]["total_duration_ms"] is not None
    ]
    evidence_refs = [
        row["evidence"]["evidence_ref_count"]
        for row in records
        if row["evidence"]["evidence_ref_count"] is not None
    ]
    influences = [
        row["impact"]["decision_influence"]
        for row in records
        if row["impact"]["decision_influence"] is not None
    ]
    completed_units = sum(row["contribution"]["units"] for row in records if row.get("terminal"))
    completed = 0
    failed = 0
    for row in records:
        try:
            state = RunState(row["run_status"])
        except ValueError:
            continue
        if state in COMPLETED_STATES:
            completed += 1
        elif state == RunState.FAILED:
            failed += 1
    return {
        "agent_id": agent_id,
        "project_id": project_id,
        "run_count": len(records),
        "completed_run_count": completed,
        "failed_run_count": failed,
        "total_activity": sum(row["activity"]["total"] for row in records),
        "total_communications_sent": sum(row["communications"]["sent"] for row in records),
        "total_communications_received": sum(row["communications"]["received"] for row in records),
        "total_memory_stored": sum(row["memory"]["stored"] for row in records),
        "total_memory_used": sum(row["memory"]["used"] for row in records),
        "total_model_calls": sum(row["model"]["calls"] for row in records),
        "total_tokens": sum(tokens) if tokens else None,
        "total_cost": sum(costs) if costs else None,
        "total_execution_count": sum(exec_counts) if exec_counts else None,
        "total_execution_duration_ms": sum(exec_durations) if exec_durations else None,
        "total_findings": sum(row["evidence"]["findings"] for row in records),
        "total_evidence_refs": sum(evidence_refs) if evidence_refs else None,
        "total_proposals": sum(row["activity"]["proposal"] for row in records),
        "total_critiques": sum(row["activity"]["critique"] for row in records),
        "completed_run_contribution_units": completed_units,
        "average_contribution_percentage": (sum(percents) / len(percents)) if percents else None,
        "decision_influence_count": sum(1 for item in influences if item) if influences else None,
    }


def build_agent_history(
    db: Session,
    project: Project,
    agent_id: str,
    *,
    sort_by: str = "started_at",
    order: str = "desc",
    limit: int = DEFAULT_LIMIT,
    offset: int = 0,
) -> dict[str, Any] | None:
    pairs = _runs_for_agent(db, project.id, agent_id)
    if not pairs:
        return None
    records: list[dict[str, Any]] = []
    for run, payload in pairs:
        item = _record(db, run, agent_id, payload)
        if item:
            records.append(item)
    if not records:
        return None
    field = sort_by if sort_by in SORT_FIELDS else "started_at"
    reverse = str(order).lower() != "asc"
    records.sort(key=lambda row: _sort_tuple(row, field), reverse=reverse)
    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), MAX_LIMIT)
    page = records[safe_offset : safe_offset + safe_limit]
    return {
        "project_id": project.id,
        "agent_id": agent_id,
        "note": HISTORY_NOTE,
        "summary": _summary(project.id, agent_id, records),
        "runs": page,
        "filtered_count": len(records),
        "sort_by": field,
        "order": "desc" if reverse else "asc",
        "limit": safe_limit,
        "offset": safe_offset,
    }


def build_project_agent_history(
    db: Session,
    project: Project,
    *,
    agent_id: str | None = None,
    limit: int = DEFAULT_LIMIT,
    offset: int = 0,
) -> dict[str, Any] | None:
    ids = _agent_ids_in_project(db, project.id)
    if agent_id:
        if agent_id not in ids:
            return None
        ids = [agent_id]
    roster: list[dict[str, Any]] = []
    for aid in ids:
        pairs = _runs_for_agent(db, project.id, aid)
        pairs.sort(
            key=lambda item: (
                item[0].created_at.isoformat() if item[0].created_at else "",
                item[0].id,
            ),
            reverse=True,
        )
        latest_payload = pairs[0][1] if pairs else {}
        snapshot = _spec_snapshot(latest_payload, aid)
        roster.append(
            {
                "agent_id": aid,
                "role": snapshot["role"],
                "run_count": len(pairs),
                "last_started_at": _iso(pairs[0][0].created_at) if pairs else None,
                "last_run_id": pairs[0][0].id if pairs else None,
            }
        )
    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), MAX_LIMIT)
    return {
        "project_id": project.id,
        "note": HISTORY_NOTE,
        "agents": roster[safe_offset : safe_offset + safe_limit],
        "filtered_count": len(roster),
        "limit": safe_limit,
        "offset": safe_offset,
    }
