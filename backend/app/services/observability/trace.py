"""Chronological agent trace from persisted rows. No LLM, no fabricated events."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models import AgentEvent, AgentSpecRow, Candidate, FinalOutput, ModelCall, Run
from app.schemas.contracts import AgentSpec
from app.services.observability.communications import COMMUNICATION_EVENT, _message_text
from app.services.observability.execution import EXECUTION_EVENT
from app.services.observability.live import AGENT_COMPLETED, AGENT_FAILED, AGENT_STARTED
from app.services.observability.performance import _evidence_from_pack, _spec_map
from app.services.society.persistent_memory import MEMORY_RETRIEVAL_EVENT
from app.services.trust_gate.patterns import redact_secrets

TRACE_TYPE_ORDER = (
    AGENT_STARTED,
    MEMORY_RETRIEVAL_EVENT,
    "context_pack",
    "exploration",
    "communication_sent",
    "communication_received",
    "conversation",
    "proposal",
    "critique",
    EXECUTION_EVENT,
    "model_call",
    AGENT_COMPLETED,
    AGENT_FAILED,
)
_TYPE_RANK = {name: index for index, name in enumerate(TRACE_TYPE_ORDER)}

CATEGORY = {
    AGENT_STARTED: "agent",
    AGENT_COMPLETED: "agent",
    AGENT_FAILED: "agent",
    MEMORY_RETRIEVAL_EVENT: "memory",
    "context_pack": "evidence",
    "exploration": "evidence",
    "communication_sent": "communication",
    "communication_received": "communication",
    "conversation": "conversation",
    "proposal": "decision",
    "critique": "decision",
    EXECUTION_EVENT: "execution",
    "model_call": "model",
}

BLOCKED_META = frozenset(
    {
        "prompt",
        "system_prompt",
        "messages",
        "formatted",
        "findings",
        "chunks",
        "content",
        "chain_of_thought",
        "reasoning",
        "cot",
        "hidden",
        "api_key",
        "authorization",
        "secret",
        "password",
        "token",
    }
)


def _clean(value: Any) -> Any:
    if isinstance(value, str):
        return redact_secrets(value)
    if isinstance(value, dict):
        return {str(key): _clean(item) for key, item in value.items() if str(key).lower() not in BLOCKED_META}
    if isinstance(value, list):
        return [_clean(item) for item in value[:40]]
    return value


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _stage(payload: dict[str, Any], fallback: str | None = None) -> str | None:
    stage = payload.get("agent_stage") or payload.get("kind") or payload.get("stage") or fallback
    return str(stage) if stage not in (None, "") else fallback


def _item(
    *,
    timestamp: str | None,
    type_name: str,
    title: str,
    description: str,
    source_event_id: str,
    source_kind: str,
    stage: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    return {
        "timestamp": timestamp,
        "type": type_name,
        "category": CATEGORY.get(type_name, "agent"),
        "stage": stage,
        "title": title,
        "description": _clean(description),
        "source_event_id": source_event_id,
        "source_kind": source_kind,
        "metadata": _clean(metadata or {}),
    }


def _spec_info(db: Session, run: Run, agent_id: str) -> dict[str, Any] | None:
    specs = _spec_map(db, run.id)
    info = specs.get(agent_id)
    if info is None:
        return None
    viewpoint = None
    memory_scope = None
    rows = db.query(AgentSpecRow).filter(AgentSpecRow.run_id == run.id).all()
    for row in rows:
        payload = dict(row.payload or {})
        if str(payload.get("id") or "") == agent_id:
            viewpoint = payload.get("viewpoint")
            memory_scope = payload.get("memory_scope")
            try:
                spec = AgentSpec.model_validate(payload)
                viewpoint = spec.viewpoint
                memory_scope = spec.memory_scope
            except Exception:
                pass
            break
    return {
        "agent_id": agent_id,
        "role": info.get("role"),
        "viewpoint": viewpoint,
        "memory_scope": memory_scope,
    }


def _from_lifecycle(row: AgentEvent) -> dict[str, Any]:
    payload = dict(row.payload or {})
    stage = _stage(payload)
    if row.event_type == AGENT_STARTED:
        title = "Agent started"
        if stage == "meeting":
            description = "Meeting turn started."
        elif stage == "explore":
            description = "Explore stage started."
        else:
            description = "Agent execution started."
    elif row.event_type == AGENT_COMPLETED:
        title = "Agent completed"
        if stage == "meeting":
            description = "Meeting turn completed."
        elif stage == "explore":
            description = "Explore stage completed successfully."
        else:
            description = "Agent execution completed."
    else:
        title = "Agent failed"
        err = payload.get("error")
        description = f"Agent execution failed ({err})." if err else "Agent execution failed."
    return _item(
        timestamp=_iso(row.created_at),
        type_name=row.event_type,
        title=title,
        description=description,
        source_event_id=row.id,
        source_kind="agent_event",
        stage=stage,
        metadata={"role": payload.get("role"), "error": payload.get("error")},
    )


def _from_memory(row: AgentEvent) -> dict[str, Any]:
    payload = dict(row.payload or {})
    count = int(payload.get("memory_count") or 0)
    return _item(
        timestamp=_iso(row.created_at),
        type_name=MEMORY_RETRIEVAL_EVENT,
        title="Memory retrieved",
        description=f"{count} relevant memories loaded from prior runs." if count else "Memory retrieval recorded.",
        source_event_id=row.id,
        source_kind="agent_event",
        stage=_stage(payload, "explore"),
        metadata={
            "memory_count": count,
            "memory_ids": payload.get("memory_ids") or [],
            "memory_types": payload.get("memory_types") or [],
            "memory_scopes": payload.get("memory_scopes") or [],
            "source_types": payload.get("source_types") or [],
            "note": "Memory is prior agent context, not trusted evidence.",
        },
    )


def _from_context_pack(row: AgentEvent) -> dict[str, Any]:
    payload = dict(row.payload or {})
    chunks, sources = _evidence_from_pack(payload)
    source_ids: list[str] = []
    raw_chunks = payload.get("chunks")
    if isinstance(raw_chunks, list):
        for chunk in raw_chunks:
            if isinstance(chunk, dict) and chunk.get("source_id"):
                sid = str(chunk["source_id"])
                if sid not in source_ids:
                    source_ids.append(sid)
            if len(source_ids) >= 20:
                break
    return _item(
        timestamp=_iso(row.created_at),
        type_name="context_pack",
        title="Evidence context",
        description=f"{chunks} trusted context chunks / {sources} sources were available.",
        source_event_id=row.id,
        source_kind="agent_event",
        stage="explore",
        metadata={
            "context_chunk_count": chunks,
            "context_source_count": sources,
            "source_ids": source_ids,
            "note": "Trusted evidence from the context pack, not agent memory.",
        },
    )


def _from_exploration(row: AgentEvent) -> dict[str, Any]:
    payload = dict(row.payload or {})
    findings = payload.get("findings")
    finding_count = len(findings) if isinstance(findings, list) else 0
    refs: set[str] = set()
    if isinstance(findings, list):
        for item in findings:
            if not isinstance(item, dict):
                continue
            for ref in item.get("evidence_refs") or []:
                refs.add(str(ref))
    rec = payload.get("recommendation")
    extra = f" Recommendation recorded." if rec not in (None, "") else ""
    return _item(
        timestamp=_iso(row.created_at),
        type_name="exploration",
        title="Exploration",
        description=f"Agent produced {finding_count} findings and {len(refs)} evidence references.{extra}",
        source_event_id=row.id,
        source_kind="agent_event",
        stage="explore",
        metadata={
            "finding_count": finding_count,
            "evidence_ref_count": len(refs),
            "evidence_refs": sorted(refs)[:20],
            "has_recommendation": rec not in (None, ""),
        },
    )


def _from_communication(row: AgentEvent, *, direction: str, agent_id: str) -> dict[str, Any]:
    payload = dict(row.payload or {})
    inner = payload.get("payload") if isinstance(payload.get("payload"), dict) else {}
    sender = row.agent_id
    receiver = payload.get("receiver")
    text = _message_text(inner if isinstance(inner, dict) else {})
    msg_type = payload.get("message_type")
    if direction == "sent":
        title = "Communication sent"
        description = f"Sent {msg_type or 'message'} to {receiver or 'unknown'}."
    else:
        title = "Communication received"
        description = f"Received {msg_type or 'message'} from {sender or 'unknown'}."
    return _item(
        timestamp=_iso(row.created_at),
        type_name="communication_sent" if direction == "sent" else "communication_received",
        title=title,
        description=description,
        source_event_id=row.id,
        source_kind="agent_event",
        stage="explore",
        metadata={
            "direction": direction,
            "sender_agent_id": sender,
            "receiver": receiver,
            "message_type": msg_type,
            "message_id": payload.get("message_id"),
            "trace_id": payload.get("trace_id"),
            "message": text,
            "this_agent_id": agent_id,
        },
    )


def _from_conversation(row: AgentEvent) -> dict[str, Any]:
    payload = dict(row.payload or {})
    round_no = payload.get("round")
    text = payload.get("text")
    excerpt = redact_secrets(str(text)[:400]) if text not in (None, "") else None
    desc = f"Agent participated in meeting round {round_no}." if round_no not in (None, "") else "Agent spoke in the meeting."
    return _item(
        timestamp=_iso(row.created_at),
        type_name="conversation",
        title="Conversation",
        description=desc,
        source_event_id=row.id,
        source_kind="agent_event",
        stage="meeting",
        metadata={
            "round": round_no,
            "speaker_id": payload.get("speaker_id") or row.agent_id,
            "addressed_to": payload.get("addressed_to"),
            "text": excerpt,
        },
    )


def _from_proposal(row: AgentEvent, candidates: list[Candidate], selected_family: str | None) -> dict[str, Any]:
    payload = dict(row.payload or {})
    message_id = str(payload.get("message_id") or "")
    nested = payload.get("payload")
    if not message_id and isinstance(nested, dict):
        message_id = str(nested.get("message_id") or "")
    linked = [
        cand
        for cand in candidates
        if str((cand.body or {}).get("proposal_message_id") or "") == message_id and message_id
    ]
    family = linked[0].family if linked else (payload.get("payload") or {}).get("family") if isinstance(payload.get("payload"), dict) else None
    proven = bool(linked and selected_family and linked[0].family == selected_family)
    desc = "Agent submitted a proposal."
    if linked:
        desc = f"Agent submitted a proposal linked to candidate family {linked[0].family}."
        if proven:
            desc += " This family matches the recorded DecisionPack recommendation."
    return _item(
        timestamp=_iso(row.created_at),
        type_name="proposal",
        title="Proposal",
        description=desc,
        source_event_id=row.id,
        source_kind="agent_event",
        stage="decision",
        metadata={
            "message_id": message_id or None,
            "candidate_ids": [cand.id for cand in linked],
            "family": family,
            "decision_influence_proven": proven,
        },
    )


def _from_critique(row: AgentEvent) -> dict[str, Any]:
    payload = dict(row.payload or {})
    candidate_id = payload.get("candidate_id")
    defects = payload.get("defects")
    n = len(defects) if isinstance(defects, list) else 0
    desc = "Agent produced a critique."
    if candidate_id:
        desc = f"Agent produced a critique of candidate {candidate_id}."
        if n:
            desc += f" {n} defect record(s)."
    return _item(
        timestamp=_iso(row.created_at),
        type_name="critique",
        title="Critique",
        description=desc,
        source_event_id=row.id,
        source_kind="agent_event",
        stage="decision",
        metadata={"candidate_id": candidate_id, "defect_count": n, "critic_id": payload.get("critic_id")},
    )


def _from_execution(row: AgentEvent) -> dict[str, Any]:
    payload = dict(row.payload or {})
    status = payload.get("status") or "unknown"
    kind = payload.get("kind")
    duration = payload.get("duration_ms")
    desc = f"Execution {status}."
    if kind:
        desc = f"{kind} execution {status}."
    if isinstance(duration, (int, float)):
        desc += f" Duration {round(float(duration))} ms."
    return _item(
        timestamp=_iso(row.created_at),
        type_name=EXECUTION_EVENT,
        title="Execution",
        description=desc,
        source_event_id=row.id,
        source_kind="agent_event",
        stage=_stage(payload),
        metadata={
            "status": status,
            "kind": kind,
            "duration_ms": duration,
            "error": payload.get("error"),
        },
    )


def _from_model_call(row: ModelCall) -> dict[str, Any]:
    return _item(
        timestamp=_iso(row.created_at),
        type_name="model_call",
        title="Model call",
        description=f"Attributed model call ({row.tier}). Latency {round(float(row.latency_ms or 0))} ms.",
        source_event_id=row.id,
        source_kind="model_call",
        stage=None,
        metadata={
            "tier": row.tier,
            "model_alias": row.model_alias,
            "input_tokens": row.prompt_tokens,
            "output_tokens": row.completion_tokens,
            "latency_ms": row.latency_ms,
            "cost_usd": row.cost_usd,
            "fallback_from": row.fallback_from,
        },
    )


def _sort_key(item: dict[str, Any]) -> tuple[str, int, str]:
    return (
        str(item.get("timestamp") or ""),
        _TYPE_RANK.get(str(item.get("type")), 99),
        str(item.get("source_event_id") or ""),
    )


def build_run_agent_journey(db: Session, run: Run) -> dict[str, Any]:
    """Lightweight run-level stages that actually occurred. No guessed future steps."""
    events = (
        db.query(AgentEvent.event_type, AgentEvent.created_at)
        .filter(AgentEvent.run_id == run.id)
        .order_by(AgentEvent.created_at.asc())
        .all()
    )
    first: dict[str, str | None] = {}
    for event_type, created_at in events:
        key = str(event_type)
        if key not in first:
            first[key] = _iso(created_at)
    output = (
        db.query(FinalOutput)
        .filter(FinalOutput.run_id == run.id)
        .order_by(FinalOutput.created_at.desc())
        .first()
    )
    stages: list[dict[str, Any]] = [
        {
            "id": "question",
            "title": "Question",
            "description": redact_secrets(run.query),
            "occurred": True,
            "timestamp": _iso(run.created_at),
        }
    ]
    mapping = [
        ("agents_started", "Agents started", AGENT_STARTED),
        ("messages", "Agents exchanged messages", COMMUNICATION_EVENT),
        ("findings", "Agents produced findings", "exploration"),
        ("meeting", "Meeting", "conversation"),
        ("proposals_critiques", "Proposals / critiques", "proposal"),
        ("decision", "Decision", None),
    ]
    for stage_id, title, event_type in mapping:
        if stage_id == "decision":
            occurred = output is not None
            ts = _iso(output.created_at) if output is not None else None
            rec = str((output.payload or {}).get("recommendation") or "") if output is not None else ""
            desc = rec or "Decision pack recorded." if occurred else "Not available for this run."
        elif stage_id == "proposals_critiques":
            occurred = "proposal" in first or "critic" in first
            ts = first.get("proposal") or first.get("critic")
            desc = "Proposal and/or critique events were recorded." if occurred else "Not available for this run."
        else:
            occurred = event_type in first
            ts = first.get(event_type or "")
            desc = f"{title} occurred." if occurred else "Not available for this run."
        if occurred:
            stages.append(
                {
                    "id": stage_id,
                    "title": title,
                    "description": desc,
                    "occurred": True,
                    "timestamp": ts,
                }
            )
    return {"run_id": run.id, "query": redact_secrets(run.query), "stages": stages}


def build_agent_trace(db: Session, run: Run, agent_id: str) -> dict[str, Any] | None:
    info = _spec_info(db, run, agent_id)
    if info is None:
        return None
    events = (
        db.query(AgentEvent)
        .filter(
            AgentEvent.run_id == run.id,
            or_(
                AgentEvent.agent_id == agent_id,
                AgentEvent.event_type == COMMUNICATION_EVENT,
            ),
        )
        .order_by(AgentEvent.created_at.asc(), AgentEvent.id.asc())
        .all()
    )
    calls = (
        db.query(ModelCall)
        .filter(ModelCall.run_id == run.id, ModelCall.agent_id == agent_id)
        .order_by(ModelCall.created_at.asc(), ModelCall.id.asc())
        .all()
    )
    candidates = db.query(Candidate).filter(Candidate.run_id == run.id).all()
    output = (
        db.query(FinalOutput)
        .filter(FinalOutput.run_id == run.id)
        .order_by(FinalOutput.created_at.desc())
        .first()
    )
    selected_family = None
    if output is not None:
        rec = str((output.payload or {}).get("recommendation") or "").strip()
        if rec and rec != "No stable recommendation":
            selected_family = rec

    timeline: list[dict[str, Any]] = []
    sent = 0
    received = 0
    conversation_turns = 0
    proposals = 0
    critiques = 0
    memory_count = 0
    evidence_count = 0

    for row in events:
        payload = dict(row.payload or {})
        if row.event_type == COMMUNICATION_EVENT:
            receiver = payload.get("receiver")
            if row.agent_id == agent_id:
                timeline.append(_from_communication(row, direction="sent", agent_id=agent_id))
                sent += 1
            elif receiver == agent_id:
                timeline.append(_from_communication(row, direction="received", agent_id=agent_id))
                received += 1
            continue
        if row.agent_id != agent_id:
            continue
        if row.event_type in {AGENT_STARTED, AGENT_COMPLETED, AGENT_FAILED}:
            timeline.append(_from_lifecycle(row))
        elif row.event_type == MEMORY_RETRIEVAL_EVENT:
            timeline.append(_from_memory(row))
            memory_count += int(payload.get("memory_count") or 0)
        elif row.event_type == "context_pack":
            item = _from_context_pack(row)
            timeline.append(item)
            evidence_count += int((item["metadata"] or {}).get("context_chunk_count") or 0)
        elif row.event_type == "exploration":
            timeline.append(_from_exploration(row))
        elif row.event_type == "conversation":
            timeline.append(_from_conversation(row))
            conversation_turns += 1
        elif row.event_type == "proposal":
            timeline.append(_from_proposal(row, candidates, selected_family))
            proposals += 1
        elif row.event_type == "critic":
            timeline.append(_from_critique(row))
            critiques += 1
        elif row.event_type == EXECUTION_EVENT:
            timeline.append(_from_execution(row))

    for call in calls:
        timeline.append(_from_model_call(call))

    timeline.sort(key=_sort_key)
    model_note = None
    if not calls:
        model_note = "Model telemetry not available for this agent in this run."

    return {
        "run_id": run.id,
        "agent_id": agent_id,
        "agent": info,
        "summary": {
            "event_count": len(timeline),
            "memory_count": memory_count,
            "evidence_count": evidence_count,
            "communications_sent": sent,
            "communications_received": received,
            "conversation_turns": conversation_turns,
            "proposals": proposals,
            "critiques": critiques,
            "model_calls": len(calls),
        },
        "model_note": model_note,
        "timeline": timeline,
        "journey": build_run_agent_journey(db, run),
    }
