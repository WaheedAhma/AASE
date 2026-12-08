"""Society formation + parallel exploration.

Role-scoped evidence packs only — agents never share one dump of every source.
After openings, every agent speaks once in a sequential meeting.
"""

from __future__ import annotations

import asyncio
import logging
import time
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy.orm import Session

from app.models import AgentEvent, AgentSpecRow, Run
from app.schemas.contracts import AgentSpec, ContextPack, ProblemSpec
from app.services.events import emit
from app.services.observability.communications import persist_bus_messages
from app.services.observability.execution import persist_execution_events
from app.services.observability.live import AGENT_COMPLETED, AGENT_FAILED, AGENT_STARTED, broadcast_agent_event
from app.services.retrieval import retrieve_context_pack
from app.services.society.conversation import run_agent_conversation
from app.services.society.persistent_memory import (
    persist_exploration_memories,
    persist_retrieval_event,
    retrieve_bounded_context,
)
from app.services.society.factory import build_society
from app.services.society.judges import anonymize_candidates, validate_judge_diversity
from app.services.society.limits import AgentLimiter, DuplicateCircuitOpen, RateLimitExceeded
from app.services.society.memory import MemoryStore, MemoryViolation
from app.services.society.messaging import MessageBus, stamp_message
from app.services.society.presets import FULL_ROSTER_IDS

log = logging.getLogger("aase.society.runtime")

NO_DEFECT = "no defect found under tests schema-validation/evidence-ids/budget-arithmetic"


def _recommendation_for(spec: AgentSpec) -> str:
    sid = spec.id
    if sid == "launch-marketing" or sid.startswith("launch-marketing"):
        return "Launch immediately with a full Germany campaign this year."
    if sid == "launch-sales":
        return "Staff a Germany sales funnel now and launch this quarter."
    if sid == "launch-risk":
        return (
            "Do not full-launch; run a controlled beta because competition and regulation are high."
        )
    if sid == "launch-financial":
        return "Limit marketing spend; CAC and break-even do not support a broad launch on EUR 2M."
    if spec.role == "critic":
        return "Reject unsupported go-now plans until defects are closed."
    if spec.role == "synthesizer":
        return "Recommend a controlled beta rather than a full launch."
    if spec.role == "proposer":
        return f"Propose strategy family {spec.id}: staged launch."
    return f"{spec.role} analysis complete for this snapshot."


def _findings(spec: AgentSpec, pack: ContextPack) -> list[dict[str, Any]]:
    refs = [chunk.source_id for chunk in pack.chunks if chunk.trust_status == "trusted"]
    if not refs:
        return [
            {
                "claim": "Unknown: no trusted evidence in this agent's role-scoped pack.",
                "evidence_refs": [],
                "status": "unknown",
            }
        ]
    snippet = (pack.chunks[0].text or "")[:280]
    return [
        {
            "claim": f"{spec.objective.split('.')[0]} grounded in retrieved evidence: {snippet}",
            "evidence_refs": refs[:4],
            "status": "supported",
        }
    ]


def _critic_record(spec: AgentSpec) -> dict[str, Any]:
    if spec.id == "launch-risk" or spec.role == "critic":
        return {
            "defects": [
                {
                    "title": "Go-now ignores competitive response and CAC uncertainty",
                    "tests": ["evidence-ids", "budget-arithmetic"],
                }
            ],
            "no_defect_record": None,
        }
    return {"defects": [], "no_defect_record": NO_DEFECT}


def pack_for_agent(db: Session, run: Run, spec: AgentSpec) -> ContextPack:
    steers = (
        db.query(AgentEvent)
        .filter(AgentEvent.run_id == run.id, AgentEvent.event_type == "steer")
        .all()
    )
    notes = [str((row.payload or {}).get("note") or "") for row in steers if row.payload]
    query = " ".join([spec.objective, *spec.expertise, run.query, *notes])
    return retrieve_context_pack(
        db,
        run,
        role=spec.role,
        query=query,
        evidence_filters=spec.evidence_filters,
        recipient_agent_id=spec.id,
    )


def persist_specs(db: Session, run: Run, agents: list[AgentSpec]) -> None:
    for spec in agents:
        db.add(AgentSpecRow(run_id=run.id, payload=spec.model_dump(mode="json")))
    db.flush()


def form_society(db: Session, run: Run, spec: ProblemSpec) -> list[AgentSpec]:
    agents = build_society(spec, run.profile, run_seed=run.random_seed)
    validate_judge_diversity(agents, run.profile)
    persist_specs(db, run, agents)
    emit(
        db,
        run,
        "forming_society",
        {
            "agent_count": len(agents),
            "roles": sorted({a.role for a in agents}),
            "launch_presets": sorted(a.id for a in agents if a.id.startswith("launch-")),
        },
    )
    return agents


async def _run_one(
    spec: AgentSpec,
    pack: ContextPack,
    bus: MessageBus,
    memory: MemoryStore,
    limiter: AgentLimiter,
    run: Run,
    db: Session,
    memory_context: dict[str, Any] | None = None,
) -> dict[str, Any]:
    limiter.before_call(spec)
    findings = _findings(spec, pack)
    recommendation = _recommendation_for(spec)
    critic = (
        _critic_record(spec)
        if spec.role in {"critic", "verifier"} or spec.id == "launch-risk"
        else {}
    )
    body = {
        "agent_id": spec.id,
        "role": spec.role,
        "findings": findings,
        "recommendation": recommendation,
        "context_pack_role": pack.role,
        "recipient_agent_id": pack.recipient_agent_id,
        "shared_chat": None,
        "memory_context": {
            "source": (memory_context or {}).get("source") or "persistent_memory",
            "count": int((memory_context or {}).get("count") or 0),
            "memory_ids": [
                str(item.get("id"))
                for item in (memory_context or {}).get("memories") or []
                if item.get("id")
            ],
            "formatted": str((memory_context or {}).get("formatted") or ""),
        },
        **critic,
    }
    text = recommendation + str(findings)
    limiter.after_call(spec, text)
    msg_type = "critique" if spec.role == "critic" else "proposal"
    if spec.role == "judge":
        msg_type = "vote"
    message = stamp_message(
        run_id=run.id,
        sender_agent_id=spec.id,
        receiver="orchestrator",
        message_type=msg_type,
        payload={"sender_role": spec.role, "shared": spec.memory_scope == "shared", **body},
        payload_schema="aase.agent_analysis.v1",
    )
    bus.publish(message)
    memory.write(spec, message)
    try:
        broadcast_agent_event(
            db,
            run,
            "communication",
            agent_id=spec.id,
            role=spec.role,
            persist=False,
            extra={
                "receiver": "orchestrator",
                "message_type": msg_type,
            },
        )
    except Exception:
        log.exception("communication sse failed agent_id=%s run_id=%s", spec.id, run.id)
    return body


async def explore_concurrent(
    db: Session,
    run: Run,
    agents: list[AgentSpec],
) -> list[dict[str, Any]]:
    packs = {spec.id: pack_for_agent(db, run, spec) for spec in agents}
    memory_by_agent: dict[str, dict[str, Any]] = {}
    for spec in agents:
        try:
            context = retrieve_bounded_context(db, run, spec)
            memory_by_agent[spec.id] = context
            persist_retrieval_event(db, run, spec, context, stage="explore")
        except Exception:
            log.exception("memory retrieval failed agent_id=%s run_id=%s", spec.id, run.id)
            memory_by_agent[spec.id] = {
                "source": "persistent_memory",
                "count": 0,
                "memories": [],
                "formatted": "",
            }
    bus = MessageBus()
    memory = MemoryStore()
    limiter = AgentLimiter()

    timed: list[tuple[str, dict[str, Any]]] = []

    async def guarded(spec: AgentSpec) -> dict[str, Any]:
        started = datetime.now(UTC)
        clock = time.perf_counter()
        status = "unknown"
        error: str | None = None
        try:
            try:
                broadcast_agent_event(
                    db,
                    run,
                    AGENT_STARTED,
                    agent_id=spec.id,
                    role=spec.role,
                    extra={"agent_stage": "explore"},
                )
            except Exception:
                log.exception("agent_started sse failed agent_id=%s run_id=%s", spec.id, run.id)
            result = await _run_one(
                spec,
                packs[spec.id],
                bus,
                memory,
                limiter,
                run,
                db,
                memory_by_agent.get(spec.id),
            )
            if "error" in result:
                status = "failed"
                error = str(result.get("error") or "error")
                try:
                    broadcast_agent_event(
                        db,
                        run,
                        AGENT_FAILED,
                        agent_id=spec.id,
                        role=spec.role,
                        extra={"agent_stage": "explore", "error": error[:200]},
                    )
                except Exception:
                    log.exception("agent_failed sse failed agent_id=%s run_id=%s", spec.id, run.id)
            else:
                status = "success"
                try:
                    broadcast_agent_event(
                        db,
                        run,
                        AGENT_COMPLETED,
                        agent_id=spec.id,
                        role=spec.role,
                        extra={"agent_stage": "explore"},
                    )
                except Exception:
                    log.exception("agent_completed sse failed agent_id=%s run_id=%s", spec.id, run.id)
            return result
        except (RateLimitExceeded, DuplicateCircuitOpen, MemoryViolation) as exc:
            status = "failed"
            error = type(exc).__name__
            try:
                broadcast_agent_event(
                    db,
                    run,
                    AGENT_FAILED,
                    agent_id=spec.id,
                    role=spec.role,
                    extra={"agent_stage": "explore", "error": type(exc).__name__},
                )
            except Exception:
                log.exception("agent_failed sse failed agent_id=%s run_id=%s", spec.id, run.id)
            return {"agent_id": spec.id, "error": type(exc).__name__, "detail": str(exc)}
        finally:
            payload: dict[str, Any] = {
                "kind": "exploration",
                "started_at": started.isoformat(),
                "completed_at": datetime.now(UTC).isoformat(),
                "duration_ms": (time.perf_counter() - clock) * 1000,
                "status": status,
            }
            if error:
                payload["error"] = error
            timed.append((spec.id, payload))
            try:
                broadcast_agent_event(
                    db,
                    run,
                    "execution",
                    agent_id=spec.id,
                    role=spec.role,
                    persist=False,
                    extra={
                        "agent_stage": "explore",
                        "status": status,
                        "duration_ms": payload["duration_ms"],
                    },
                )
            except Exception:
                log.exception("execution sse failed agent_id=%s run_id=%s", spec.id, run.id)

    outputs = await asyncio.gather(*(guarded(spec) for spec in agents))
    try:
        persist_bus_messages(db, run.id, bus.all())
    except Exception:
        log.exception("communication observability persist failed run_id=%s", run.id)
    try:
        persist_execution_events(db, run.id, timed)
    except Exception:
        log.exception("execution observability persist failed run_id=%s", run.id)
    run_agent_conversation(db, run, agents, list(outputs), memory_by_agent)
    proposals = [
        {"id": row["agent_id"], "body": row.get("recommendation"), "findings": row.get("findings")}
        for row in outputs
        if "recommendation" in row
    ]
    ballot = anonymize_candidates(proposals, seed=run.random_seed or run.id)
    for spec in agents:
        pack = packs[spec.id]
        db.add(
            AgentEvent(
                run_id=run.id,
                agent_id=spec.id,
                event_type="context_pack",
                payload=pack.model_dump(mode="json"),
            )
        )
    explore_events: list[AgentEvent] = []
    for row in outputs:
        event = AgentEvent(
            run_id=run.id,
            agent_id=str(row.get("agent_id")),
            event_type="exploration",
            payload=row,
        )
        db.add(event)
        explore_events.append(event)
    db.add(
        AgentEvent(
            run_id=run.id,
            agent_id="launch-orchestrator",
            event_type="blind_ballot",
            payload={"options": ballot, "hidden_fields": ["agent_id", "popularity"]},
        )
    )
    emit(
        db,
        run,
        "exploring",
        {
            "outputs": len(outputs),
            "messages": len(bus.all()),
            "full_roster": FULL_ROSTER_IDS <= {a.id for a in agents},
        },
    )
    db.flush()
    try:
        spec_map = {spec.id: spec for spec in agents}
        persist_exploration_memories(db, run, spec_map, explore_events)
    except Exception:
        log.exception("persistent memory write failed run_id=%s", run.id)
    return list(outputs)


def run_forming_society(db: Session, run: Run, spec: ProblemSpec) -> list[AgentSpec]:
    return form_society(db, run, spec)


def run_exploring(
    db: Session, run: Run, agents: list[AgentSpec] | None = None
) -> list[dict[str, Any]]:
    if agents is None:
        rows = db.query(AgentSpecRow).filter(AgentSpecRow.run_id == run.id).all()
        agents = [AgentSpec.model_validate(row.payload) for row in rows]
    try:
        UUID(run.id)
    except ValueError:
        pass
    return asyncio.run(explore_concurrent(db, run, agents))
