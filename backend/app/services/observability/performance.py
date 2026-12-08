"""Read-only per-agent telemetry assembled from AgentEvent, AgentSpec, and ModelCall."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.models import AgentEvent, AgentSpecRow, ModelCall, Run
from app.schemas.contracts import AgentSpec
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.observability.execution import EXECUTION_EVENT
from app.services.observability.live import LIFECYCLE_EVENTS
from app.services.society.persistent_memory import MEMORY_RETRIEVAL_EVENT

ACTIVITY_EXCLUDED = {COMMUNICATION_EVENT, EXECUTION_EVENT}


def _spec_map(db: Session, run_id: str) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    rows = db.query(AgentSpecRow).filter(AgentSpecRow.run_id == run_id).all()
    for row in rows:
        payload = dict(row.payload or {})
        agent_id = str(payload.get("id") or "")
        if not agent_id:
            continue
        try:
            agent_id = AgentSpec.model_validate(payload).id
        except ValidationError:
            pass
        out[agent_id] = {
            "agent_id": agent_id,
            "role": payload.get("role"),
        }
    return out


def _evidence_from_pack(payload: dict[str, Any]) -> tuple[int, int]:
    chunks = payload.get("chunks")
    if not isinstance(chunks, list):
        return 0, 0
    sources: set[str] = set()
    count = 0
    for chunk in chunks:
        if not isinstance(chunk, dict):
            continue
        count += 1
        source_id = chunk.get("source_id")
        if source_id:
            sources.add(str(source_id))
    return count, len(sources)


def _model_block(calls: list[ModelCall]) -> dict[str, Any]:
    if not calls:
        return {
            "calls": 0,
            "input_tokens": None,
            "output_tokens": None,
            "total_tokens": None,
            "cost_usd": None,
            "latency_ms": None,
        }
    input_tokens = sum(int(row.prompt_tokens or 0) for row in calls)
    output_tokens = sum(int(row.completion_tokens or 0) for row in calls)
    return {
        "calls": len(calls),
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": input_tokens + output_tokens,
        "cost_usd": sum(float(row.cost_usd or 0) for row in calls),
        "latency_ms": sum(float(row.latency_ms or 0) for row in calls),
    }


def _execution_block(events: list[AgentEvent]) -> dict[str, Any]:
    if not events:
        return {
            "runs": None,
            "successes": None,
            "failures": None,
            "duration_ms": None,
        }
    successes = 0
    failures = 0
    duration = 0.0
    for row in events:
        payload = dict(row.payload or {})
        status = payload.get("status")
        if status == "success":
            successes += 1
        elif status == "failed":
            failures += 1
        raw = payload.get("duration_ms")
        if isinstance(raw, (int, float)):
            duration += float(raw)
    return {
        "runs": len(events),
        "successes": successes,
        "failures": failures,
        "duration_ms": duration,
    }


def build_run_agent_performance(db: Session, run: Run) -> dict[str, Any]:
    specs = _spec_map(db, run.id)
    events = (
        db.query(AgentEvent)
        .filter(AgentEvent.run_id == run.id)
        .order_by(AgentEvent.created_at.asc())
        .all()
    )
    calls = db.query(ModelCall).filter(ModelCall.run_id == run.id).all()
    by_agent_type: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    comm_sent: dict[str, int] = defaultdict(int)
    comm_recv: dict[str, int] = defaultdict(int)
    executions: dict[str, list[AgentEvent]] = defaultdict(list)
    packs: dict[str, list[dict[str, Any]]] = defaultdict(list)
    explorations: dict[str, list[dict[str, Any]]] = defaultdict(list)
    activity_total = 0

    for row in events:
        agent_id = row.agent_id
        if row.event_type == COMMUNICATION_EVENT:
            if agent_id:
                comm_sent[str(agent_id)] += 1
            receiver = (row.payload or {}).get("receiver")
            if receiver:
                comm_recv[str(receiver)] += 1
            continue
        if row.event_type == EXECUTION_EVENT:
            if agent_id:
                executions[str(agent_id)].append(row)
            continue
        if row.event_type == MEMORY_RETRIEVAL_EVENT or row.event_type in LIFECYCLE_EVENTS:
            continue
        activity_total += 1
        if agent_id:
            by_agent_type[str(agent_id)][row.event_type] += 1
            if row.event_type == "context_pack":
                packs[str(agent_id)].append(dict(row.payload or {}))
            if row.event_type == "exploration":
                explorations[str(agent_id)].append(dict(row.payload or {}))

    calls_by_agent: dict[str, list[ModelCall]] = defaultdict(list)
    attributed = 0
    for row in calls:
        if row.agent_id:
            attributed += 1
            calls_by_agent[str(row.agent_id)].append(row)

    agents_out: list[dict[str, Any]] = []
    for agent_id, info in specs.items():
        types = dict(by_agent_type.get(agent_id, {}))
        activity_count = sum(types.values())
        pack_rows = packs.get(agent_id, [])
        chunk_total = 0
        source_total = 0
        for payload in pack_rows:
            chunks, sources = _evidence_from_pack(payload)
            chunk_total += chunks
            source_total += sources
        evidence_refs: int | None
        if agent_id in explorations:
            refs: set[str] = set()
            for payload in explorations[agent_id]:
                findings = payload.get("findings")
                if not isinstance(findings, list):
                    continue
                for row in findings:
                    if not isinstance(row, dict):
                        continue
                    for ref in row.get("evidence_refs") or []:
                        refs.add(str(ref))
            evidence_refs = len(refs)
        else:
            evidence_refs = None
        execution = _execution_block(executions.get(agent_id, []))
        agents_out.append(
            {
                **info,
                "activity_count": activity_count,
                "activity_by_type": types,
                "communications_sent": comm_sent.get(agent_id, 0),
                "communications_received": comm_recv.get(agent_id, 0),
                "exploration_count": types.get("exploration", 0),
                "proposal_count": types.get("proposal", 0),
                "critique_count": types.get("critic", 0),
                "conversation_count": types.get("conversation", 0),
                "context_pack_count": types.get("context_pack", 0),
                "execution": execution,
                "evidence": {
                    "context_pack_count": types.get("context_pack", 0),
                    "context_chunk_count": chunk_total,
                    "context_source_count": source_total,
                    "evidence_ref_count": evidence_refs,
                },
                "model": _model_block(calls_by_agent.get(agent_id, [])),
            }
        )

    exec_durations = [
        item["execution"]["duration_ms"]
        for item in agents_out
        if item["execution"]["duration_ms"] is not None
    ]
    return {
        "run_id": run.id,
        "agents": agents_out,
        "summary": {
            "run_id": run.id,
            "total_agents": len(specs),
            "agents_with_activity": sum(1 for item in agents_out if item["activity_count"] > 0),
            "total_activity_events": activity_total,
            "total_communications": sum(1 for row in events if row.event_type == COMMUNICATION_EVENT),
            "total_model_calls": len(calls),
            "attributed_model_calls": attributed,
            "total_execution_time_ms": sum(exec_durations) if exec_durations else None,
        },
    }


def build_agent_performance(db: Session, run: Run, agent_id: str) -> dict[str, Any] | None:
    pack = build_run_agent_performance(db, run)
    match = next((row for row in pack["agents"] if row["agent_id"] == agent_id), None)
    if match is None:
        return None
    return {"run_id": run.id, "agent": match}
