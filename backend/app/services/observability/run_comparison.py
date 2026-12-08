"""Factual comparison of two runs in the same project. Not an evaluation or ranking."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentEvent, Run
from app.services.observability.comparison import MAX_LIMIT as COMPARISON_MAX, build_run_agent_comparison
from app.services.observability.run_analytics import build_run_analytics
from app.services.trust_gate.patterns import redact_secrets

COMPARISON_NOTE = (
    "Compare recorded observability metrics between two runs. "
    "This is a descriptive comparison of persisted values, not an evaluation of quality or intelligence."
)

NUMERIC_KEYS = (
    "activity_total",
    "exploration",
    "conversation",
    "proposals",
    "critiques",
    "steer",
    "communications_sent",
    "communications_received",
    "communications_total",
    "memory_stored",
    "memory_used",
    "model_calls",
    "model_tokens",
    "model_cost",
    "model_latency",
    "execution_count",
    "execution_duration",
    "evidence_refs",
    "unique_evidence_refs",
    "candidate_count",
    "linked_candidates",
    "contribution_units",
    "contribution_percentage",
    "findings",
    "impact_evidence_refs",
    "impact_proposals",
    "impact_linked_candidates",
)

AGENT_NUMERIC = (
    "activity",
    "communications",
    "memory_used",
    "model_calls",
    "execution_duration",
    "evidence_refs",
    "contribution_units",
    "contribution_percentage",
    "proposals",
    "linked_candidates",
)


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _numeric(a: float | int | None, b: float | int | None) -> dict[str, Any]:
    if a is None or b is None:
        return {
            "run_a_value": a,
            "run_b_value": b,
            "delta": None,
            "percentage_change": None,
            "comparable": False,
        }
    left = float(a)
    right = float(b)
    delta = right - left
    pct = None if left == 0 else 100.0 * delta / abs(left)
    return {
        "run_a_value": a,
        "run_b_value": b,
        "delta": delta,
        "percentage_change": pct,
        "comparable": True,
    }


def _boolean(a: bool | None, b: bool | None) -> dict[str, Any]:
    changed = None if a is None or b is None else a != b
    return {"run_a_value": a, "run_b_value": b, "changed": changed}


def _sum_optional(values: list[Any]) -> Any:
    present = [value for value in values if value is not None]
    if not present:
        return None
    return sum(present)


def _steer_counts(db: Session, run_id: str) -> dict[str, int]:
    rows = (
        db.query(AgentEvent)
        .filter(AgentEvent.run_id == run_id, AgentEvent.event_type == "steer")
        .all()
    )
    out: dict[str, int] = {}
    for row in rows:
        if not row.agent_id:
            continue
        key = str(row.agent_id)
        out[key] = out.get(key, 0) + 1
    return out


def _run_metrics(db: Session, run: Run) -> dict[str, Any]:
    analytics = build_run_analytics(db, run, limit=1, offset=0)
    comparison = build_run_agent_comparison(db, run, limit=COMPARISON_MAX, offset=0)
    overview = analytics["overview"]
    agents = comparison["agents"]
    steer = _steer_counts(db, run.id)
    terminal = analytics["terminal"]

    exploration = sum(row["activity"]["exploration_count"] for row in agents)
    conversation = sum(row["activity"]["conversation_count"] for row in agents)
    proposals = sum(row["activity"]["proposal_count"] for row in agents)
    critiques = sum(row["activity"]["critique_count"] for row in agents)
    sent = sum(row["communications"]["sent"] for row in agents)
    received = sum(row["communications"]["received"] for row in agents)
    evidence = _sum_optional([row["impact"]["evidence_ref_count"] for row in agents])
    findings = sum(row["impact"]["finding_count"] for row in agents)
    impact_proposals = sum(row["impact"]["proposal_count"] for row in agents)
    impact_linked = sum(row["impact"]["linked_candidate_count"] for row in agents)
    influences = [row["impact"]["decision_influence"] for row in agents]
    if not terminal:
        decision_influence: bool | None = None
    elif not influences or all(value is None for value in influences):
        decision_influence = None
    else:
        decision_influence = any(value is True for value in influences)

    model_calls = overview["model_calls"]
    costs = [row["model"]["cost_usd"] for row in agents if row["model"]["calls"]]
    tokens = [row["model"]["total_tokens"] for row in agents if row["model"]["calls"]]
    contribution_pcts = [row["contribution"]["percentage"] for row in agents]
    run_pct = None if not terminal else _sum_optional(contribution_pcts)

    by_id = {row["agent_id"]: row for row in agents}
    impact_evidence = evidence
    return {
        "meta": {
            "run_id": run.id,
            "project_id": run.project_id,
            "question": redact_secrets(run.query),
            "state": run.state,
            "started_at": _iso(run.created_at),
            "completed_at": _iso(run.updated_at) if terminal else None,
            "duration": analytics["durations"]["run_duration_ms"],
            "agent_count": overview["agent_count"],
            "live": not terminal,
            "terminal": terminal,
        },
        "values": {
            "activity_total": overview["activity_events"],
            "exploration": exploration,
            "conversation": conversation,
            "proposals": proposals,
            "critiques": critiques,
            "steer": sum(steer.values()),
            "communications_sent": sent,
            "communications_received": received,
            "communications_total": overview["communications"],
            "memory_stored": overview["memory_stored"],
            "memory_used": overview["memory_used"],
            "model_calls": model_calls,
            "model_tokens": None if model_calls == 0 else _sum_optional(tokens),
            "model_cost": None if model_calls == 0 else (_sum_optional(costs) if costs else None),
            "model_latency": analytics["durations"]["model_latency_ms"],
            "execution_count": overview["execution_count"],
            "execution_duration": overview["execution_duration_ms"],
            "evidence_refs": evidence,
            "unique_evidence_refs": evidence,
            "candidate_count": overview["candidate_count"],
            "linked_candidates": analytics["decision"]["linked_proposal_count"],
            "contribution_units": comparison["summary"]["total_contribution_units"],
            "contribution_percentage": run_pct,
            "findings": findings,
            "impact_evidence_refs": impact_evidence,
            "impact_proposals": impact_proposals,
            "impact_linked_candidates": impact_linked,
        },
        "decision_influence": decision_influence,
        "agents": by_id,
        "steer": steer,
    }


def _agent_values(row: dict[str, Any] | None) -> dict[str, Any]:
    if row is None:
        empty = {key: None for key in AGENT_NUMERIC}
        empty["decision_influence"] = None
        empty["role"] = None
        return empty
    execution = row["execution"]
    return {
        "role": row.get("role"),
        "activity": row["activity"]["activity_count"],
        "communications": row["communications"]["sent"] + row["communications"]["received"],
        "memory_used": row["memory"]["used_in_run"],
        "model_calls": row["model"]["calls"],
        "execution_duration": None if execution is None else execution.get("duration_ms"),
        "evidence_refs": row["impact"]["evidence_ref_count"],
        "contribution_units": row["contribution"]["units"],
        "contribution_percentage": row["contribution"]["percentage"],
        "proposals": row["activity"]["proposal_count"],
        "linked_candidates": row["impact"]["linked_candidate_count"],
        "decision_influence": row["impact"]["decision_influence"],
    }


def _change_summary(metrics: dict[str, Any], agents: list[dict[str, Any]]) -> dict[str, Any]:
    increased: list[str] = []
    decreased: list[str] = []
    unchanged: list[str] = []
    not_comparable: list[str] = []
    for key, item in metrics.items():
        if not item.get("comparable"):
            not_comparable.append(key)
            continue
        delta = item.get("delta")
        if delta is None:
            not_comparable.append(key)
        elif delta > 0:
            increased.append(key)
        elif delta < 0:
            decreased.append(key)
        else:
            unchanged.append(key)
    return {
        "metrics_increased": increased,
        "metrics_decreased": decreased,
        "metrics_unchanged": unchanged,
        "metrics_not_comparable": not_comparable,
        "agents_added": [row["agent_id"] for row in agents if row["status"] == "only_in_run_b"],
        "agents_removed": [row["agent_id"] for row in agents if row["status"] == "only_in_run_a"],
        "agents_present_in_both": [
            row["agent_id"] for row in agents if row["status"] == "present_in_both"
        ],
    }


def build_run_comparison(db: Session, run_a: Run, run_b: Run) -> dict[str, Any] | None:
    if run_a.project_id != run_b.project_id:
        return None
    left = _run_metrics(db, run_a)
    right = _run_metrics(db, run_b)
    metrics = {
        key: _numeric(left["values"].get(key), right["values"].get(key)) for key in NUMERIC_KEYS
    }
    ids = sorted(set(left["agents"]) | set(right["agents"]))
    agents: list[dict[str, Any]] = []
    for agent_id in ids:
        in_a = agent_id in left["agents"]
        in_b = agent_id in right["agents"]
        if in_a and in_b:
            status = "present_in_both"
        elif in_a:
            status = "only_in_run_a"
        else:
            status = "only_in_run_b"
        a_vals = _agent_values(left["agents"].get(agent_id))
        b_vals = _agent_values(right["agents"].get(agent_id))
        compares = {key: _numeric(a_vals.get(key), b_vals.get(key)) for key in AGENT_NUMERIC}
        agents.append(
            {
                "agent_id": agent_id,
                "role": a_vals.get("role") or b_vals.get("role"),
                "status": status,
                "metrics": compares,
                "decision_influence": _boolean(
                    a_vals.get("decision_influence"), b_vals.get("decision_influence")
                ),
            }
        )
    return {
        "note": COMPARISON_NOTE,
        "project_id": run_a.project_id,
        "run_a": left["meta"],
        "run_b": right["meta"],
        "metrics": metrics,
        "decision_influence": _boolean(left["decision_influence"], right["decision_influence"]),
        "agents": agents,
        "summary": _change_summary(metrics, agents),
    }
