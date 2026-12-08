"""Run Analytics is a deterministic aggregation of persisted observability data. It is not an evaluation or ranking system."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentEvent, AgentMemory, Candidate, FinalOutput, ModelCall, Run
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.observability.comparison import MAX_LIMIT as COMPARISON_MAX, build_run_agent_comparison
from app.services.observability.execution import EXECUTION_EVENT
from app.services.observability.live import AGENT_COMPLETED, AGENT_FAILED, AGENT_STARTED, LIFECYCLE_EVENTS
from app.services.observability.trace import _clean
from app.services.society.persistent_memory import MEMORY_RETRIEVAL_EVENT
from app.services.state_machine import TERMINAL, RunState
from app.services.trust_gate.patterns import redact_secrets

ANALYTICS_NOTE = (
    "Run Analytics is a deterministic aggregation of persisted observability data. "
    "It is not an evaluation or ranking system."
)
DEFAULT_LIMIT = 200
MAX_LIMIT = 500
STAGE_ORDER = ("explore", "meeting", "decision", "synthesis")

EVENT_STAGE: dict[str, str] = {
    "exploration": "explore",
    "context_pack": "explore",
    COMMUNICATION_EVENT: "explore",
    MEMORY_RETRIEVAL_EVENT: "explore",
    "conversation": "meeting",
    "proposal": "decision",
    "critic": "decision",
    "critique": "decision",
    "candidate": "decision",
    "final_output": "synthesis",
}

FILTER_TYPE: dict[str, str] = {
    AGENT_STARTED: "agent",
    AGENT_COMPLETED: "agent",
    AGENT_FAILED: "agent",
    "exploration": "agent",
    MEMORY_RETRIEVAL_EVENT: "memory",
    COMMUNICATION_EVENT: "communication",
    "conversation": "conversation",
    "proposal": "proposal",
    "critic": "critique",
    "critique": "critique",
    EXECUTION_EVENT: "execution",
    "model_call": "model",
    "context_pack": "system",
    "candidate": "system",
    "final_output": "system",
}

TITLES: dict[str, str] = {
    AGENT_STARTED: "Agent started",
    AGENT_COMPLETED: "Agent completed",
    AGENT_FAILED: "Agent failed",
    MEMORY_RETRIEVAL_EVENT: "Memory retrieved",
    "context_pack": "Context pack",
    "exploration": "Exploration",
    COMMUNICATION_EVENT: "MessageBus",
    "conversation": "Conversation",
    "proposal": "Proposal",
    "critic": "Critique",
    "critique": "Critique",
    EXECUTION_EVENT: "Execution",
    "model_call": "Model call",
    "candidate": "Candidate recorded",
    "final_output": "Decision recorded",
}


def _is_terminal(state: str | None) -> bool:
    try:
        return RunState(state or "") in TERMINAL
    except ValueError:
        return False


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _ms(start: datetime | None, end: datetime | None) -> int | None:
    if start is None or end is None:
        return None
    delta = (end - start).total_seconds() * 1000
    return int(delta)


def _normalize_stage(raw: Any) -> str | None:
    if raw in (None, ""):
        return None
    text = str(raw).strip().lower()
    if text in {"explore", "exploring", "exploration"}:
        return "explore"
    if text in {"meeting", "conversation", "consensus"}:
        return "meeting"
    if text in {"decision", "proposal", "critic", "critique"}:
        return "decision"
    if text in {"synthesis", "synthesizing"}:
        return "synthesis"
    return None


def _stage_for(event_type: str, payload: dict[str, Any]) -> str | None:
    mapped = _normalize_stage(
        payload.get("agent_stage") or payload.get("stage") or payload.get("kind")
    )
    if mapped in STAGE_ORDER:
        return mapped
    return EVENT_STAGE.get(event_type)


def _item(
    *,
    event_id: str,
    timestamp: str | None,
    event_type: str,
    agent_id: str | None,
    role: str | None,
    status: str | None,
    source: str,
    payload: dict[str, Any],
    title: str | None = None,
    receiver_agent_id: str | None = None,
    extra_meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    stage = _stage_for(event_type, payload)
    meta = {
        "role": role,
        "receiver_agent_id": receiver_agent_id,
        **(extra_meta or {}),
    }
    return {
        "event_id": event_id,
        "timestamp": timestamp,
        "stage": stage,
        "type": event_type,
        "filter_type": FILTER_TYPE.get(event_type, "system"),
        "agent_id": agent_id,
        "role": role,
        "status": status,
        "title": title or TITLES.get(event_type, event_type.replace("_", " ").title()),
        "source": source,
        "receiver_agent_id": receiver_agent_id,
        "metadata": _clean({key: value for key, value in meta.items() if value not in (None, "", [])}),
    }


def _empty_stage(name: str) -> dict[str, Any]:
    return {
        "stage": name,
        "occurred": False,
        "event_count": 0,
        "agent_count": 0,
        "first_timestamp": None,
        "last_timestamp": None,
    }


def _stage_summaries(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    buckets: dict[str, list[dict[str, Any]]] = {name: [] for name in STAGE_ORDER}
    for item in items:
        stage = item.get("stage")
        if stage in buckets:
            buckets[stage].append(item)
    out: list[dict[str, Any]] = []
    for name in STAGE_ORDER:
        rows = buckets[name]
        if not rows:
            out.append(_empty_stage(name))
            continue
        stamps = [row["timestamp"] for row in rows if row.get("timestamp")]
        agents = {row["agent_id"] for row in rows if row.get("agent_id")}
        out.append(
            {
                "stage": name,
                "occurred": True,
                "event_count": len(rows),
                "agent_count": len(agents),
                "first_timestamp": min(stamps) if stamps else None,
                "last_timestamp": max(stamps) if stamps else None,
            }
        )
    return out


def _sort_key(item: dict[str, Any]) -> tuple[str, str, str]:
    return (item.get("timestamp") or "", item.get("type") or "", item.get("event_id") or "")


def build_run_analytics(
    db: Session,
    run: Run,
    *,
    limit: int = DEFAULT_LIMIT,
    offset: int = 0,
) -> dict[str, Any]:
    terminal = _is_terminal(run.state)
    comparison = build_run_agent_comparison(db, run, limit=COMPARISON_MAX, offset=0)
    events = db.query(AgentEvent).filter(AgentEvent.run_id == run.id).all()
    calls = db.query(ModelCall).filter(ModelCall.run_id == run.id).all()
    memories = db.query(AgentMemory.id).filter(AgentMemory.run_id == run.id).all()
    candidates = db.query(Candidate).filter(Candidate.run_id == run.id).all()
    output = (
        db.query(FinalOutput)
        .filter(FinalOutput.run_id == run.id)
        .order_by(FinalOutput.created_at.desc())
        .first()
    )

    role_by_agent = {row["agent_id"]: row.get("role") for row in comparison["agents"]}
    timeline: list[dict[str, Any]] = []

    for row in events:
        payload = dict(row.payload or {})
        event_type = str(row.event_type or "")
        if event_type not in FILTER_TYPE and event_type not in TITLES:
            continue
        agent_id = str(row.agent_id) if row.agent_id else None
        role = payload.get("role") or role_by_agent.get(agent_id or "")
        status = payload.get("status")
        receiver = None
        extra: dict[str, Any] = {}
        if event_type == COMMUNICATION_EVENT:
            receiver = str(payload.get("receiver") or "") or None
            extra = {"message_type": payload.get("message_type")}
        elif event_type == MEMORY_RETRIEVAL_EVENT:
            extra = {
                "memory_count": payload.get("memory_count"),
                "memory_ids": payload.get("memory_ids") or [],
            }
        elif event_type == EXECUTION_EVENT:
            extra = {"duration_ms": payload.get("duration_ms"), "kind": payload.get("kind")}
            status = payload.get("status")
        elif event_type == "context_pack":
            extra = {"chunk_count": len(payload.get("chunks") or []) if isinstance(payload.get("chunks"), list) else 0}
        elif event_type in LIFECYCLE_EVENTS:
            extra = {"error": payload.get("error")} if payload.get("error") else {}
            status = "failed" if event_type == AGENT_FAILED else "completed" if event_type == AGENT_COMPLETED else "started"
        timeline.append(
            _item(
                event_id=row.id,
                timestamp=_iso(row.created_at),
                event_type="critique" if event_type == "critic" else event_type,
                agent_id=agent_id,
                role=str(role) if role not in (None, "") else None,
                status=str(status) if status not in (None, "") else None,
                source="agent_event",
                payload=payload,
                receiver_agent_id=receiver,
                extra_meta=extra,
            )
        )

    for row in calls:
        timeline.append(
            _item(
                event_id=row.id,
                timestamp=_iso(row.created_at),
                event_type="model_call",
                agent_id=str(row.agent_id) if row.agent_id else None,
                role=role_by_agent.get(str(row.agent_id) if row.agent_id else ""),
                status=None,
                source="model_call",
                payload={},
                extra_meta={
                    "model_alias": row.model_alias,
                    "tier": row.tier,
                    "prompt_tokens": row.prompt_tokens,
                    "completion_tokens": row.completion_tokens,
                    "latency_ms": row.latency_ms,
                },
            )
        )

    for row in candidates:
        timeline.append(
            _item(
                event_id=row.id,
                timestamp=_iso(getattr(row, "created_at", None)),
                event_type="candidate",
                agent_id=None,
                role=None,
                status=row.status,
                source="candidate",
                payload={"stage": "decision"},
                extra_meta={"family": row.family},
            )
        )

    if output is not None:
        rec = (output.payload or {}).get("recommendation")
        rec_text = redact_secrets(str(rec)) if rec not in (None, "") else None
        timeline.append(
            _item(
                event_id=output.id,
                timestamp=_iso(output.created_at),
                event_type="final_output",
                agent_id=None,
                role=None,
                status="recorded",
                source="final_output",
                payload={"stage": "synthesis"},
                extra_meta={"recommendation": rec_text} if rec_text else {},
            )
        )

    timeline.sort(key=_sort_key)
    stages = _stage_summaries(timeline)

    started = {str(row.agent_id) for row in events if row.event_type == AGENT_STARTED and row.agent_id}
    completed = {str(row.agent_id) for row in events if row.event_type == AGENT_COMPLETED and row.agent_id}
    failed = {str(row.agent_id) for row in events if row.event_type == AGENT_FAILED and row.agent_id}
    active = started - completed - failed

    exec_count = 0
    exec_duration = 0.0
    has_execution = False
    model_latency = 0.0
    has_model_latency = False
    conversation_events = 0
    proposal_events = 0
    critique_events = 0
    evidence_total = 0
    linked_proposals = 0
    for row in comparison["agents"]:
        conversation_events += row["activity"]["conversation_count"]
        proposal_events += row["activity"]["proposal_count"]
        critique_events += row["activity"]["critique_count"]
        refs = row["impact"]["evidence_ref_count"]
        if refs is not None:
            evidence_total += refs
        linked_proposals += row["impact"]["linked_candidate_count"]
        execution = row["execution"]
        if execution is not None:
            has_execution = True
            exec_count += int(execution.get("count") or 0)
            if execution.get("duration_ms") is not None:
                exec_duration += float(execution["duration_ms"])
        if row["model"]["calls"] and row["model"]["latency_ms"] is not None:
            has_model_latency = True
            model_latency += float(row["model"]["latency_ms"])

    start_times = [row.created_at for row in events if row.event_type == AGENT_STARTED and row.created_at]
    end_times = [
        row.created_at
        for row in events
        if row.event_type in {AGENT_COMPLETED, AGENT_FAILED} and row.created_at
    ]
    if output is not None and output.created_at:
        end_times.append(output.created_at)
    run_duration_ms = _ms(min(start_times), max(end_times)) if start_times and end_times and terminal else None

    recommendation = None
    if output is not None:
        rec = (output.payload or {}).get("recommendation")
        recommendation = redact_secrets(str(rec)) if rec not in (None, "") else None
    selected_count: int | None
    if not terminal:
        selected_count = None
    elif recommendation:
        selected_count = sum(1 for cand in candidates if cand.family == recommendation)
    else:
        selected_count = 0

    agents_out = [
        {
            "agent_id": row["agent_id"],
            "role": row.get("role"),
            "activity_count": row["activity"]["activity_count"],
            "communications_sent": row["communications"]["sent"],
            "communications_received": row["communications"]["received"],
            "memory_used": row["memory"]["used_in_run"],
            "model_calls": row["model"]["calls"],
            "execution_duration_ms": (row["execution"] or {}).get("duration_ms") if row["execution"] else None,
            "contribution_units": row["contribution"]["units"],
            "contribution_percentage": row["contribution"]["percentage"],
            "evidence_ref_count": row["impact"]["evidence_ref_count"],
            "proposal_count": row["activity"]["proposal_count"],
            "critique_count": row["activity"]["critique_count"],
            "decision_influence": row["impact"]["decision_influence"],
        }
        for row in sorted(comparison["agents"], key=lambda item: item["agent_id"])
    ]

    summary = comparison["summary"]
    model_calls = summary["total_model_calls"]
    communications = summary["total_communications"]
    memory_used = summary["total_memory_used"]
    memory_stored = len(memories)

    overview = {
        "agent_count": summary["agent_count"],
        "active_agents": len(active),
        "completed_agents": len(completed),
        "failed_agents": len(failed),
        "activity_events": summary["total_activity_events"],
        "communications": communications,
        "conversation_events": conversation_events,
        "proposal_events": proposal_events,
        "critique_events": critique_events,
        "memory_stored": memory_stored,
        "memory_used": memory_used,
        "model_calls": model_calls,
        "model_tokens": None if model_calls == 0 else sum(
            int(row["model"]["total_tokens"] or 0) for row in comparison["agents"] if row["model"]["calls"]
        ),
        "execution_count": exec_count if has_execution else None,
        "execution_duration_ms": exec_duration if has_execution else None,
        "evidence_ref_count": evidence_total,
        "candidate_count": len(candidates),
    }

    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), MAX_LIMIT)
    page = timeline[safe_offset : safe_offset + safe_limit]

    return {
        "run_id": run.id,
        "project_id": run.project_id,
        "run_state": run.state,
        "terminal": terminal,
        "note": ANALYTICS_NOTE,
        "overview": overview,
        "durations": {
            "run_duration_ms": run_duration_ms,
            "execution_duration_ms": overview["execution_duration_ms"],
            "model_latency_ms": model_latency if has_model_latency else None,
        },
        "stages": stages,
        "timeline": page,
        "timeline_count": len(timeline),
        "agents": agents_out,
        "decision": {
            "terminal": terminal,
            "recommendation": recommendation,
            "candidate_count": len(candidates),
            "selected_candidate_count": selected_count,
            "linked_proposal_count": linked_proposals,
            "unavailable": recommendation is None,
        },
        "data_availability": {
            "execution": has_execution,
            "model_usage": model_calls > 0,
            "memory": memory_stored > 0 or memory_used > 0,
            "communications": communications > 0,
            "contribution": True,
            "impact": True,
        },
        "limit": safe_limit,
        "offset": safe_offset,
    }
