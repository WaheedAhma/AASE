"""Agent comparison is an observational aggregation of persisted run data. It is not a ranking or intelligence evaluation."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Run
from app.services.observability.contribution import build_run_agent_contribution
from app.services.observability.discussion import MAX_LIMIT as DISCUSSION_MAX, build_run_discussion
from app.services.observability.impact import build_run_agent_impact
from app.services.observability.performance import build_run_agent_performance
from app.services.society.persistent_memory import MEMORY_RETRIEVAL_EVENT
from app.services.state_machine import TERMINAL, RunState

COMPARISON_NOTE = (
    "Agent comparison is an observational aggregation of persisted run data. "
    "It is not a ranking or intelligence evaluation."
)
DEFAULT_LIMIT = 100
MAX_LIMIT = 200
SORT_FIELDS = frozenset(
    {
        "agent_id",
        "activity_count",
        "communications_sent",
        "communications_received",
        "execution_duration",
        "model_calls",
        "memory_used",
        "contribution_units",
        "evidence_ref_count",
        "proposal_count",
        "critique_count",
    }
)


def _is_terminal(state: str | None) -> bool:
    try:
        return RunState(state or "") in TERMINAL
    except ValueError:
        return False


def _memory_scopes(db: Session, run_id: str) -> dict[str, str | None]:
    out: dict[str, str | None] = {}
    for row in db.query(AgentSpecRow).filter(AgentSpecRow.run_id == run_id).all():
        payload = dict(row.payload or {})
        agent_id = str(payload.get("id") or "")
        if agent_id:
            scope = payload.get("memory_scope")
            out[agent_id] = str(scope) if scope not in (None, "") else None
    return out


def _sort_value(row: dict[str, Any], field: str) -> tuple[int, Any]:
    if field == "agent_id":
        return (0, row["agent_id"])
    if field == "activity_count":
        return (0, row["activity"]["activity_count"])
    if field == "communications_sent":
        return (0, row["communications"]["sent"])
    if field == "communications_received":
        return (0, row["communications"]["received"])
    if field == "execution_duration":
        duration = (row["execution"] or {}).get("duration_ms") if row["execution"] else None
        return (1, 0) if duration is None else (0, duration)
    if field == "model_calls":
        return (0, row["model"]["calls"])
    if field == "memory_used":
        return (0, row["memory"]["used_in_run"])
    if field == "contribution_units":
        return (0, row["contribution"]["units"])
    if field == "evidence_ref_count":
        refs = row["impact"]["evidence_ref_count"]
        return (1, 0) if refs is None else (0, refs)
    if field == "proposal_count":
        return (0, row["activity"]["proposal_count"])
    if field == "critique_count":
        return (0, row["activity"]["critique_count"])
    return (0, row["agent_id"])


def _execution(perf: dict[str, Any]) -> dict[str, Any] | None:
    block = perf.get("execution") or {}
    if block.get("runs") is None:
        return None
    successes = block.get("successes") or 0
    failures = block.get("failures") or 0
    status: str | None = None
    if failures and not successes:
        status = "failed"
    elif successes and not failures:
        status = "completed"
    return {
        "count": block.get("runs"),
        "duration_ms": block.get("duration_ms"),
        "successes": block.get("successes"),
        "failures": block.get("failures"),
        "status": status,
    }


def _discussion_counts(items: list[dict[str, Any]]) -> dict[str, dict[str, int]]:
    counts: dict[str, dict[str, int]] = defaultdict(
        lambda: {
            "conversation_count": 0,
            "communication_count": 0,
            "proposal_count": 0,
            "critique_count": 0,
            "consensus_count": 0,
        }
    )
    for item in items:
        kind = item.get("type")
        sender = item.get("sender_agent_id")
        receiver = item.get("receiver_agent_id")
        if kind == "communication":
            if sender:
                counts[str(sender)]["communication_count"] += 1
            if receiver and receiver != sender:
                counts[str(receiver)]["communication_count"] += 1
            continue
        agent_id = sender
        if not agent_id:
            continue
        bucket = counts[str(agent_id)]
        if kind == "conversation":
            bucket["conversation_count"] += 1
        elif kind == "proposal":
            bucket["proposal_count"] += 1
        elif kind == "critique":
            bucket["critique_count"] += 1
        elif kind == "consensus":
            bucket["consensus_count"] += 1
    return counts


def build_run_agent_comparison(
    db: Session,
    run: Run,
    *,
    agent_id: str | None = None,
    sort_by: str = "agent_id",
    order: str = "asc",
    limit: int = DEFAULT_LIMIT,
    offset: int = 0,
) -> dict[str, Any]:
    perf = build_run_agent_performance(db, run)
    contrib = build_run_agent_contribution(db, run)
    impact = build_run_agent_impact(db, run)
    discussion = build_run_discussion(db, run, limit=DISCUSSION_MAX)
    scopes = _memory_scopes(db, run.id)
    contrib_by = {row["agent_id"]: row for row in contrib["agents"]}
    impact_by = {row["agent_id"]: row for row in impact["agents"]}
    talk = _discussion_counts(discussion.get("items") or [])

    stored: dict[str, int] = defaultdict(int)
    for row in db.query(AgentMemory.agent_id).filter(AgentMemory.run_id == run.id).all():
        stored[str(row[0])] += 1
    used: dict[str, int] = defaultdict(int)
    retrievals = (
        db.query(AgentEvent)
        .filter(AgentEvent.run_id == run.id, AgentEvent.event_type == MEMORY_RETRIEVAL_EVENT)
        .all()
    )
    for row in retrievals:
        if not row.agent_id:
            continue
        payload = dict(row.payload or {})
        count = payload.get("memory_count")
        ids = payload.get("memory_ids")
        if isinstance(count, int):
            used[str(row.agent_id)] += count
        elif isinstance(ids, list):
            used[str(row.agent_id)] += len(ids)

    empty_talk = {
        "conversation_count": 0,
        "communication_count": 0,
        "proposal_count": 0,
        "critique_count": 0,
        "consensus_count": 0,
    }
    rows: list[dict[str, Any]] = []
    for perf_agent in perf["agents"]:
        aid = perf_agent["agent_id"]
        contrib_agent = contrib_by.get(aid, {})
        impact_agent = impact_by.get(aid, {})
        findings = impact_agent.get("findings") or {}
        evidence_refs = contrib_agent.get("contribution", {}).get("evidence", {}).get("evidence_ref_count")
        model = dict(perf_agent.get("model") or {})
        rows.append(
            {
                "agent_id": aid,
                "role": perf_agent.get("role"),
                "memory_scope": scopes.get(aid),
                "activity": {
                    "activity_count": perf_agent.get("activity_count", 0),
                    "exploration_count": perf_agent.get("exploration_count", 0),
                    "conversation_count": perf_agent.get("conversation_count", 0),
                    "proposal_count": perf_agent.get("proposal_count", 0),
                    "critique_count": perf_agent.get("critique_count", 0),
                },
                "communications": {
                    "sent": perf_agent.get("communications_sent", 0),
                    "received": perf_agent.get("communications_received", 0),
                },
                "execution": _execution(perf_agent),
                "model": {
                    "calls": model.get("calls", 0),
                    "prompt_tokens": model.get("input_tokens"),
                    "completion_tokens": model.get("output_tokens"),
                    "total_tokens": model.get("total_tokens"),
                    "cost_usd": model.get("cost_usd"),
                    "latency_ms": model.get("latency_ms"),
                },
                "memory": {
                    "stored_count": stored.get(aid, 0),
                    "used_in_run": used.get(aid, 0),
                },
                "contribution": {
                    "units": contrib_agent.get("contribution_units", 0),
                    "percentage": contrib_agent.get("contribution_percentage"),
                },
                "impact": {
                    "finding_count": findings.get("count", 0),
                    "evidence_ref_count": evidence_refs,
                    "proposal_count": (impact_agent.get("proposals") or {}).get("count", 0),
                    "linked_candidate_count": (impact_agent.get("proposals") or {}).get("linked_candidates", 0),
                    "decision_influence": (impact_agent.get("decision") or {}).get("decision_influence"),
                },
                "discussion": dict(talk.get(aid) or empty_talk),
            }
        )

    field = sort_by if sort_by in SORT_FIELDS else "agent_id"
    reverse = str(order).lower() == "desc"
    rows.sort(key=lambda row: (_sort_value(row, field), row["agent_id"]), reverse=reverse)

    full = list(rows)
    filtered = [row for row in full if row["agent_id"] == agent_id] if agent_id else full
    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), MAX_LIMIT)
    page = filtered[safe_offset : safe_offset + safe_limit]
    summary = {
        "agent_count": len(full),
        "total_activity_events": perf["summary"]["total_activity_events"],
        "total_communications": perf["summary"]["total_communications"],
        "total_model_calls": perf["summary"]["total_model_calls"],
        "total_memory_used": sum(row["memory"]["used_in_run"] for row in full),
        "total_contribution_units": contrib["summary"]["contribution_unit_total"],
    }
    return {
        "run_id": run.id,
        "run_state": run.state,
        "terminal": _is_terminal(run.state),
        "note": COMPARISON_NOTE,
        "agents": page,
        "summary": summary,
        "filtered_count": len(filtered),
        "sort_by": field,
        "order": "desc" if reverse else "asc",
        "limit": safe_limit,
        "offset": safe_offset,
    }


def build_agent_comparison(db: Session, run: Run, agent_id: str) -> dict[str, Any] | None:
    pack = build_run_agent_comparison(db, run, agent_id=agent_id, limit=1, offset=0)
    if not pack["agents"]:
        return None
    return {
        "run_id": run.id,
        "run_state": pack["run_state"],
        "terminal": pack["terminal"],
        "note": pack["note"],
        "agent": pack["agents"][0],
        "summary": pack["summary"],
    }
