from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.models import (
    AgentEvent,
    AgentSpecRow,
    Candidate,
    Claim,
    FinalOutput,
    FollowUp,
    JudgeVote,
    OutcomeReportRow,
    ProblemSpecRow,
    Project,
    Run,
    RunEvent,
)
from app.schemas.api import (
    AgentCommunicationsResponse,
    AgentJourneyResponse,
    AgentMemoryContextResponse,
    AgentMemoryResponse,
    AgentReplayResponse,
    AgentTraceResponse,
    CancelRequest,
    DiscussionResponse,
    FollowUpCreate,
    OneAgentActivityResponse,
    OneAgentComparisonResponse,
    OneAgentContributionResponse,
    OneAgentImpactResponse,
    OneAgentPerformanceResponse,
    OutcomeCreate,
    RunAgentActivityResponse,
    RunAgentComparisonResponse,
    RunAgentContributionResponse,
    RunAgentImpactResponse,
    RunAgentPerformanceResponse,
    RunAnalyticsResponse,
    RunCommunicationsResponse,
    RunCompareResponse,
    RunCreate,
    RunRead,
    SteerRequest,
)
from app.schemas.contracts import AgentSpec, ProblemSpec, SourcePolicy
from app.services.budget import dry_run_allowed
from app.services.estimator import estimate_run
from app.services.events import emit, subscribe, unsubscribe
from app.services.kill_switch import is_engaged
from app.services.lifecycle import apply_transition
from app.services.observability.agent_activity import build_agent_activity, build_run_agent_activity
from app.services.observability.communications import (
    build_agent_communications,
    build_run_communications,
)
from app.services.observability.contribution import (
    build_agent_contribution,
    build_run_agent_contribution,
)
from app.services.observability.comparison import (
    DEFAULT_LIMIT as COMPARISON_LIMIT,
    MAX_LIMIT as COMPARISON_MAX,
    build_agent_comparison,
    build_run_agent_comparison,
)
from app.services.observability.run_analytics import (
    DEFAULT_LIMIT as ANALYTICS_LIMIT,
    MAX_LIMIT as ANALYTICS_MAX,
    build_run_analytics,
)
from app.services.observability.run_comparison import build_run_comparison
from app.services.observability.impact import build_agent_impact, build_run_agent_impact
from app.services.observability.performance import (
    build_agent_performance,
    build_run_agent_performance,
)
from app.services.observability.replay import (
    DEFAULT_LIMIT as REPLAY_LIMIT,
    MAX_LIMIT as REPLAY_MAX,
    build_agent_replay,
)
from app.services.observability.trace import build_agent_trace, build_run_agent_journey
from app.services.observability.discussion import DEFAULT_LIMIT, MAX_LIMIT, build_run_discussion
from app.services.pipeline import start_pipeline
from app.services.progress import run_progress
from app.services.reconstruct import reconstruct_run
from app.services.society.persistent_memory import list_for_agent, retrieve_bounded_context
from app.services.society.prompts import intake_for_spec
from app.services.state_machine import RunState, can_transition

router = APIRouter(prefix="/v1", tags=["runs"])


def _spec_from_request(body: RunCreate) -> ProblemSpec:
    source_policy: SourcePolicy = "project_only" if body.research.web is False else "web_allowed"
    return ProblemSpec(
        objective=body.objective or body.query,
        mode=body.mode,
        domain=body.domain,
        geography=body.geography,
        time_horizon=body.time_horizon,
        constraints=body.constraints,
        source_policy=source_policy,
        include_project_sources=body.research.project_sources,
        max_cost_usd=body.limits.max_cost_usd,
        max_latency_seconds=body.limits.max_latency_seconds,
        requested_profile=body.profile,
    )


def _to_read(run: Run) -> dict[str, Any]:
    spec = None
    if run.problem_spec is not None:
        spec = ProblemSpec.model_validate(run.problem_spec.payload)
    return {
        "id": run.id,
        "project_id": run.project_id,
        "state": run.state,
        "state_version": run.state_version,
        "query": run.query,
        "mode": run.mode,
        "profile": run.profile,
        "running_spend_usd": run.running_spend_usd,
        "estimated_cost_usd": run.estimated_cost_usd,
        "cancel_reason": run.cancel_reason,
        "lease_owner": run.lease_owner,
        "created_at": run.created_at,
        "updated_at": run.updated_at,
        "problem_spec": spec,
    }


@router.post("/runs", response_model=RunRead, status_code=status.HTTP_201_CREATED)
def create_run(body: RunCreate, db: Session = Depends(get_db)) -> dict[str, Any]:
    project = db.get(Project, str(body.project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    if is_engaged():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="kill switch engaged; new runs are blocked",
        )

    if body.idempotency_key:
        existing = db.query(Run).filter(Run.idempotency_key == body.idempotency_key).first()
        if existing is not None:
            return _to_read(existing)

    try:
        spec = _spec_from_request(body)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=json.loads(exc.json())) from exc

    estimate = estimate_run(body.profile)
    if not dry_run_allowed(estimate.estimated_usd, spec.max_cost_usd):
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail={
                "code": "dry_run_exceeds_budget",
                "estimated_usd": estimate.estimated_usd,
                "max_cost_usd": spec.max_cost_usd,
                "message": (
                    "Estimated run cost exceeds max_cost_usd. "
                    "No published latency/price promise is made when the limit is null."
                ),
            },
        )

    run = Run(
        id=str(uuid4()),
        project_id=str(body.project_id),
        state=RunState.CREATED.value,
        state_version=0,
        query=body.query,
        mode=body.mode,
        profile=body.profile,
        estimated_cost_usd=estimate.estimated_usd,
        idempotency_key=body.idempotency_key,
    )
    db.add(run)
    db.flush()
    db.add(ProblemSpecRow(run_id=run.id, payload=spec.model_dump()))
    emit(db, run, "queued")
    db.commit()
    db.refresh(run)
    start_pipeline(run.id)
    return _to_read(run)


@router.get("/runs/{run_id}", response_model=RunRead)
def get_run(run_id: UUID, db: Session = Depends(get_db)) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    return _to_read(run)


@router.get("/projects/{project_id}/runs", response_model=list[RunRead])
def list_project_runs(project_id: UUID, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    runs = (
        db.query(Run)
        .filter(Run.project_id == str(project_id))
        .order_by(Run.created_at.desc())
        .all()
    )
    return [_to_read(r) for r in runs]


@router.get("/runs/{run_id}/agents")
def list_run_agents(run_id: UUID, db: Session = Depends(get_db)) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    rows = db.query(AgentSpecRow).filter(AgentSpecRow.run_id == str(run_id)).all()
    agents: list[dict[str, Any]] = []
    for row in rows:
        payload = dict(row.payload or {})
        try:
            spec = AgentSpec.model_validate(payload)
            payload["intake"] = intake_for_spec(spec)
        except ValidationError:
            payload["intake"] = None
        agents.append(payload)
    return {
        "run_id": run.id,
        "agents": agents,
        "agent_count": len(agents),
    }


@router.get("/runs/{run_id}/conversation")
def get_run_conversation(run_id: UUID, db: Session = Depends(get_db)) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    rows = (
        db.query(AgentEvent)
        .filter(AgentEvent.run_id == str(run_id), AgentEvent.event_type == "conversation")
        .order_by(AgentEvent.created_at.asc())
        .all()
    )
    turns = []
    for row in rows:
        payload = dict(row.payload or {})
        payload.setdefault("speaker_id", row.agent_id)
        turns.append(payload)
    return {"run_id": run.id, "turns": turns}


@router.get(
    "/runs/{run_id}/agent-activity",
    response_model=RunAgentActivityResponse,
    summary="Run-scoped agent activity (read-only)",
    description=(
        "Assembles persisted AgentEvent rows for this run only, joined to AgentSpec "
        "payloads (role, viewpoint, memory_scope, intake prompts). "
        "Event types include persisted activity (conversation, context_pack, "
        "exploration, blind_ballot, proposal, critic, steer, degradation). "
        "MessageBus envelopes are on GET /communications, not this list. "
        "Counts are event tallies, not performance scores. "
        "Empty run: agents/activities lists are empty and summary counts are zero."
    ),
)
def get_run_agent_activity(
    run_id: UUID, db: Session = Depends(get_db)
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    return build_run_agent_activity(db, run)


@router.get(
    "/runs/{run_id}/agents/{agent_id}/activity",
    response_model=OneAgentActivityResponse,
    summary="One agent's persisted activity on a run",
    description=(
        "Same sources as GET /v1/runs/{run_id}/agent-activity, filtered to one "
        "AgentSpec id on that run. 404 if the run or agent spec is missing."
    ),
)
def get_one_agent_activity(
    run_id: UUID, agent_id: str, db: Session = Depends(get_db)
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    pack = build_agent_activity(db, run, agent_id)
    if pack is None:
        raise HTTPException(status_code=404, detail="agent not found")
    return pack


@router.get(
    "/runs/{run_id}/communications",
    response_model=RunCommunicationsResponse,
    summary="Persisted MessageBus communication (read-only)",
    description=(
        "Returns AgentEvent rows with event_type=communication copied from the in-process "
        "MessageBus after exploration. Receiver is stored as actually stamped (often "
        "'orchestrator'). This is not GET /conversation (meeting turns). "
        "Empty list when no MessageBus messages were persisted."
    ),
)
def get_run_communications(
    run_id: UUID, db: Session = Depends(get_db)
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    return build_run_communications(db, run)


@router.get(
    "/runs/{run_id}/agents/{agent_id}/communications",
    response_model=AgentCommunicationsResponse,
    summary="MessageBus messages involving one agent",
    description="Messages where the agent is sender or receiver on this run only.",
)
def get_one_agent_communications(
    run_id: UUID, agent_id: str, db: Session = Depends(get_db)
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    return build_agent_communications(db, run, agent_id)


@router.get(
    "/runs/{run_id}/agent-performance",
    response_model=RunAgentPerformanceResponse,
    summary="Run-scoped agent telemetry (read-only)",
    description=(
        "Factual counts from AgentEvent, MessageBus communication rows, context_pack "
        "payloads, execution windows, and ModelCall rows attributed with agent_id. "
        "Not a quality or contribution score. Execution duration is null when no "
        "execution events were recorded. Model tokens are null when this agent has "
        "no attributed ModelCall rows."
    ),
)
def get_run_agent_performance(
    run_id: UUID, db: Session = Depends(get_db)
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    return build_run_agent_performance(db, run)


@router.get(
    "/runs/{run_id}/agents/{agent_id}/performance",
    response_model=OneAgentPerformanceResponse,
    summary="One agent's telemetry on a run",
)
def get_one_agent_performance(
    run_id: UUID, agent_id: str, db: Session = Depends(get_db)
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    pack = build_agent_performance(db, run, agent_id)
    if pack is None:
        raise HTTPException(status_code=404, detail="agent not found")
    return pack


@router.get(
    "/runs/{run_id}/agent-contribution",
    response_model=RunAgentContributionResponse,
    summary="Run-scoped factual agent contribution (read-only)",
    description=(
        "Counts from persisted AgentEvent, Candidate, Claim, JudgeVote, FinalOutput, "
        "and ModelCall rows. Not intelligence. Percentages and observed quality are "
        "null until the run is terminal and the documented denominators are non-zero."
    ),
)
def get_run_agent_contribution(
    run_id: UUID, db: Session = Depends(get_db)
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    return build_run_agent_contribution(db, run)


@router.get(
    "/runs/{run_id}/agents/{agent_id}/contribution",
    response_model=OneAgentContributionResponse,
    summary="One agent's factual contribution on a run",
)
def get_one_agent_contribution(
    run_id: UUID, agent_id: str, db: Session = Depends(get_db)
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    pack = build_agent_contribution(db, run, agent_id)
    if pack is None:
        raise HTTPException(status_code=404, detail="agent not found")
    return pack


@router.get(
    "/runs/{run_id}/agent-impact",
    response_model=RunAgentImpactResponse,
    summary="Run-scoped factual evidence and decision relationships (read-only)",
    description=(
        "Links exploration findings, evidence_refs, proposals, candidates, and FinalOutput "
        "using persisted identifiers only. Decision influence is proven only when a proposal "
        "message matches a candidate whose family equals the recorded recommendation. "
        "Not a ranking or intelligence score."
    ),
)
def get_run_agent_impact(run_id: UUID, db: Session = Depends(get_db)) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    return build_run_agent_impact(db, run)


@router.get(
    "/runs/{run_id}/agents/{agent_id}/impact",
    response_model=OneAgentImpactResponse,
    summary="One agent's factual evidence and decision relationships",
)
def get_one_agent_impact(
    run_id: UUID, agent_id: str, db: Session = Depends(get_db)
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    pack = build_agent_impact(db, run, agent_id)
    if pack is None:
        raise HTTPException(status_code=404, detail="agent not found")
    return pack


@router.get(
    "/runs/{run_id}/agent-comparison",
    response_model=RunAgentComparisonResponse,
    summary="Run-scoped factual agent comparison (read-only)",
    description=(
        "Agent comparison is an observational aggregation of persisted run data. "
        "It is not a ranking or intelligence evaluation. Sort fields are factual counts only."
    ),
)
def get_run_agent_comparison(
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    sort_by: str = Query(default="agent_id"),
    order: str = Query(default="asc"),
    limit: int = Query(default=COMPARISON_LIMIT, ge=1, le=COMPARISON_MAX),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    return build_run_agent_comparison(
        db,
        run,
        agent_id=agent_id,
        sort_by=sort_by,
        order=order,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/runs/{run_id}/agents/{agent_id}/comparison",
    response_model=OneAgentComparisonResponse,
    summary="One agent's factual comparison row plus run totals",
    description=(
        "Agent comparison is an observational aggregation of persisted run data. "
        "It is not a ranking or intelligence evaluation."
    ),
)
def get_one_agent_comparison(
    run_id: UUID, agent_id: str, db: Session = Depends(get_db)
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    pack = build_agent_comparison(db, run, agent_id)
    if pack is None:
        raise HTTPException(status_code=404, detail="agent not found")
    return pack


@router.get(
    "/runs/{run_id}/analytics",
    response_model=RunAnalyticsResponse,
    summary="Run-level analytics and unified timeline (read-only)",
    description=(
        "Run Analytics is a deterministic aggregation of persisted observability data. "
        "It is not an evaluation or ranking system."
    ),
)
def get_run_analytics(
    run_id: UUID,
    limit: int = Query(default=ANALYTICS_LIMIT, ge=1, le=ANALYTICS_MAX),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    return build_run_analytics(db, run, limit=limit, offset=offset)


@router.get(
    "/runs/{run_id}/compare/{other_run_id}",
    response_model=RunCompareResponse,
    summary="Compare recorded observability metrics between two runs (read-only)",
    description=(
        "Descriptive comparison of persisted values for two runs in the same project. "
        "It is not an evaluation of quality or intelligence."
    ),
)
def get_run_comparison(
    run_id: UUID, other_run_id: UUID, db: Session = Depends(get_db)
) -> dict[str, Any]:
    run_a = db.get(Run, str(run_id))
    run_b = db.get(Run, str(other_run_id))
    if run_a is None or run_b is None:
        raise HTTPException(status_code=404, detail="run not found")
    pack = build_run_comparison(db, run_a, run_b)
    if pack is None:
        raise HTTPException(status_code=404, detail="run not found")
    return pack


@router.get(
    "/runs/{run_id}/agent-journey",
    response_model=AgentJourneyResponse,
    summary="Run-level agent journey stages that actually occurred",
)
def get_run_agent_journey(run_id: UUID, db: Session = Depends(get_db)) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    return build_run_agent_journey(db, run)


@router.get(
    "/runs/{run_id}/agents/{agent_id}/trace",
    response_model=AgentTraceResponse,
    summary="Chronological full trace for one agent (read-only)",
    description=(
        "Assembles persisted AgentEvent, ModelCall, and linked Candidate rows for one "
        "agent on this run. Descriptions are deterministic. Memory content is not included."
    ),
)
def get_one_agent_trace(
    run_id: UUID, agent_id: str, db: Session = Depends(get_db)
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    pack = build_agent_trace(db, run, agent_id)
    if pack is None:
        raise HTTPException(status_code=404, detail="agent not found")
    return pack


@router.get(
    "/runs/{run_id}/agents/{agent_id}/replay",
    response_model=AgentReplayResponse,
    summary="Chronological replay timeline for one agent (read-only)",
    description=(
        "This timeline shows recorded activity for this agent. "
        "It does not represent hidden reasoning or unrecorded internal steps."
    ),
)
def get_one_agent_replay(
    run_id: UUID,
    agent_id: str,
    limit: int = Query(default=REPLAY_LIMIT, ge=1, le=REPLAY_MAX),
    offset: int = Query(default=0, ge=0),
    event_type: str | None = Query(default=None),
    stage: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    pack = build_agent_replay(
        db,
        run,
        agent_id,
        limit=limit,
        offset=offset,
        event_type=event_type,
        stage=stage,
        from_ts=from_ts,
        to_ts=to_ts,
    )
    if pack is None:
        raise HTTPException(status_code=404, detail="agent not found")
    return pack


@router.get(
    "/runs/{run_id}/discussion",
    response_model=DiscussionResponse,
    summary="Chronological agent discussion stream (read-only)",
    description=(
        "Assembles persisted conversation, MessageBus communication, proposal, and "
        "critique events. Consensus turns are conversation rows with kind=consensus. "
        "Does not include memory bodies, evidence chunks, or chain-of-thought."
    ),
)
def get_run_discussion(
    run_id: UUID,
    db: Session = Depends(get_db),
    agent_id: str | None = Query(default=None),
    type: str | None = Query(default=None, alias="type"),
    stage: str | None = Query(default=None),
    limit: int = Query(default=DEFAULT_LIMIT, ge=1, le=MAX_LIMIT),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    return build_run_discussion(
        db,
        run,
        agent_id=agent_id,
        type_name=type,
        stage=stage,
        limit=limit,
        offset=offset,
    )


def _spec_on_run(db: Session, run: Run, agent_id: str) -> AgentSpec | None:
    rows = db.query(AgentSpecRow).filter(AgentSpecRow.run_id == run.id).all()
    for row in rows:
        payload = dict(row.payload or {})
        if str(payload.get("id") or "") == agent_id:
            try:
                return AgentSpec.model_validate(payload)
            except ValidationError:
                return None
    return None


@router.get(
    "/runs/{run_id}/agents/{agent_id}/memory",
    response_model=AgentMemoryResponse,
    summary="Persistent memory visible to one agent (read-only)",
)
def get_one_agent_memory(
    run_id: UUID,
    agent_id: str,
    db: Session = Depends(get_db),
    memory_type: str | None = Query(default=None),
    q: str | None = Query(default=None),
    project_wide: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    spec = _spec_on_run(db, run, agent_id)
    if spec is None:
        raise HTTPException(status_code=404, detail="agent not found")
    return list_for_agent(
        db,
        project_id=run.project_id,
        agent_id=agent_id,
        reader_role=spec.role,
        reader_scope=spec.memory_scope,
        run_id=None if project_wide else run.id,
        memory_type=memory_type,
        q=q,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/runs/{run_id}/agents/{agent_id}/memory/context",
    response_model=AgentMemoryContextResponse,
    summary="Bounded memory context that would be injected for this agent",
)
def get_one_agent_memory_context(
    run_id: UUID, agent_id: str, db: Session = Depends(get_db)
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    spec = _spec_on_run(db, run, agent_id)
    if spec is None:
        raise HTTPException(status_code=404, detail="agent not found")
    pack = retrieve_bounded_context(db, run, spec)
    return {
        "agent_id": spec.id,
        "run_id": run.id,
        "project_id": run.project_id,
        **pack,
    }


@router.get("/runs/{run_id}/progress")
def get_run_progress(run_id: UUID, db: Session = Depends(get_db)) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    return {"run_id": run.id, "state": run.state, **run_progress(db, run)}


STEER_OK = {
    RunState.RESEARCHING,
    RunState.FORMING_SOCIETY,
    RunState.EXPLORING,
    RunState.VERIFYING,
}


@router.post("/runs/{run_id}/steer")
def steer_run(run_id: UUID, body: SteerRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    current = RunState(run.state)
    if current not in STEER_OK:
        raise HTTPException(
            status_code=409,
            detail=f"cannot steer from state {current.value}",
        )
    db.add(
        AgentEvent(
            run_id=run.id,
            agent_id="user",
            event_type="steer",
            payload={"note": body.note.strip(), "state": current.value},
        )
    )
    emit(db, run, "steer", {"note": body.note.strip()})
    db.flush()
    return {"run_id": run.id, "accepted": True, "state": run.state}


@router.get("/runs/{run_id}/candidates")
def list_run_candidates(run_id: UUID, db: Session = Depends(get_db)) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    rows = db.query(Candidate).filter(Candidate.run_id == str(run_id)).all()
    critics = (
        db.query(AgentEvent)
        .filter(AgentEvent.run_id == str(run_id), AgentEvent.event_type == "critic")
        .all()
    )
    votes = db.query(JudgeVote).filter(JudgeVote.run_id == str(run_id)).all()
    claims = db.query(Claim).filter(Claim.run_id == str(run_id)).all()
    out: list[dict[str, Any]] = []
    for row in rows:
        defects = [ev.payload for ev in critics if (ev.payload or {}).get("candidate_id") == row.id]
        wins = sum(1 for v in votes if v.winner_candidate_id == row.id)
        losses = sum(1 for v in votes if v.loser_candidate_id == row.id)
        body_claims = (row.body or {}).get("claims") or []
        verification = []
        for raw in body_claims:
            text = str(raw.get("claim") or raw)
            match = next(
                (c.payload for c in claims if (c.payload or {}).get("claim") == text),
                None,
            )
            verification.append(
                {
                    "claim": text,
                    "status": (match or {}).get("status") or "unknown",
                }
            )
        out.append(
            {
                "id": row.id,
                "family": row.family,
                "status": row.status,
                "summary": (row.body or {}).get("summary"),
                "critic": defects,
                "pairwise": {"wins": wins, "losses": losses},
                "disagreement": any((d.get("defects") or []) for d in defects)
                or (wins > 0 and losses > 0),
                "verification": verification or [{"claim": row.family, "status": "unknown"}],
                "scores": {s.metric: s.value for s in row.scores} if row.scores else {},
            }
        )
    return {"run_id": run.id, "candidates": out}


@router.get("/runs/{run_id}/result")
def get_run_result(run_id: UUID, db: Session = Depends(get_db)) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    pack = (
        db.query(FinalOutput)
        .filter(FinalOutput.run_id == str(run_id))
        .order_by(FinalOutput.created_at.desc())
        .first()
    )
    if pack is None:
        raise HTTPException(status_code=404, detail="decision pack not ready")
    return pack.payload


@router.get("/runs/{run_id}/reconstruction")
def get_run_reconstruction(run_id: UUID, db: Session = Depends(get_db)) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    return reconstruct_run(db, run)


@router.post("/runs/{run_id}/cancel", response_model=RunRead)
def cancel_run(
    run_id: UUID, body: CancelRequest | None = None, db: Session = Depends(get_db)
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    current = RunState(run.state)
    reason = (body.reason if body else None) or "user_cancelled"
    target = (
        RunState.CANCELLED
        if can_transition(current, RunState.CANCELLED)
        else RunState.CANCEL_REQUESTED
    )
    if current in {
        RunState.CANCELLED,
        RunState.FAILED,
        RunState.SYNTHESIZING,
        RunState.DEGRADED_COMPLETE,
    }:
        run.cancel_reason = reason
        return _to_read(run)
    if not can_transition(current, target) and current != RunState.CANCEL_REQUESTED:
        raise HTTPException(status_code=409, detail=f"cannot cancel from state {current.value}")
    run.cancel_reason = reason
    db.flush()
    stage = "cancel_requested" if target == RunState.CANCEL_REQUESTED else "cancelled"
    apply_transition(db, run, target, stage=stage)
    db.flush()
    return _to_read(run)


@router.post("/runs/{run_id}/outcome", status_code=status.HTTP_201_CREATED)
def submit_outcome(
    run_id: UUID, body: OutcomeCreate, db: Session = Depends(get_db)
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    if body.source not in {"user_reported", "historical_backtest"}:
        raise HTTPException(status_code=422, detail="invalid outcome source")
    row = OutcomeReportRow(
        run_id=str(run_id),
        predicted_summary=body.predicted_summary,
        actual_outcome=body.actual_outcome,
        outcome_matches_prediction=body.outcome_matches_prediction,
        source=body.source,
        user_id=body.user_id,
        reported_at=datetime.now(UTC),
    )
    db.add(row)
    db.flush()
    return {
        "id": row.id,
        "run_id": row.run_id,
        "predicted_summary": row.predicted_summary,
        "actual_outcome": row.actual_outcome,
        "outcome_matches_prediction": row.outcome_matches_prediction,
        "source": row.source,
        "user_id": row.user_id,
        "reported_at": row.reported_at,
    }


@router.post("/runs/{run_id}/follow-up", status_code=status.HTTP_201_CREATED)
def submit_follow_up(
    run_id: UUID, body: FollowUpCreate, db: Session = Depends(get_db)
) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    row = FollowUp(run_id=str(run_id), note=body.note, author=body.author)
    db.add(row)
    db.flush()
    return {"id": row.id, "run_id": row.run_id, "note": row.note, "author": row.author}


@router.get("/runs/{run_id}/events")
async def stream_run_events(
    run_id: UUID, request: Request, db: Session = Depends(get_db)
) -> StreamingResponse:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")

    history = (
        db.query(RunEvent)
        .filter(RunEvent.run_id == str(run_id))
        .order_by(RunEvent.created_at.asc())
        .all()
    )
    mailbox = subscribe(str(run_id))

    async def gen() -> AsyncIterator[str]:
        try:
            for event in history:
                data = json.dumps(
                    {
                        "event_id": event.id,
                        "run_id": event.run_id,
                        "state": event.state,
                        "state_version": event.state_version,
                        "stage": event.stage,
                        "running_spend_usd": run.running_spend_usd,
                        "emitted_at": event.created_at.isoformat() if event.created_at else None,
                        **(event.payload or {}),
                    }
                )
                yield f"event: run\ndata: {data}\n\n"
            if request.query_params.get("once") == "1":
                return
            cursor = 0
            started = asyncio.get_event_loop().time()
            while True:
                if await request.is_disconnected():
                    break
                if asyncio.get_event_loop().time() - started > settings.aase_sse_max_seconds:
                    return
                while cursor < len(mailbox):
                    data = json.dumps(mailbox[cursor])
                    yield f"event: run\ndata: {data}\n\n"
                    cursor += 1
                    if mailbox[cursor - 1].get("state") in {
                        "SYNTHESIZING",
                        "CANCELLED",
                        "FAILED",
                        "DEGRADED_COMPLETE",
                    }:
                        return
                await asyncio.sleep(0.1)
                if cursor == 0:
                    # Keep the stream alive but do not spin forever if the
                    # pipeline is not running (tests close after first event).
                    continue
        finally:
            unsubscribe(str(run_id), mailbox)

    return StreamingResponse(gen(), media_type="text/event-stream")
