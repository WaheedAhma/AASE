from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, status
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
    CancelRequest,
    FollowUpCreate,
    OutcomeCreate,
    RunCreate,
    RunRead,
    SteerRequest,
)
from app.schemas.contracts import ProblemSpec, SourcePolicy
from app.services.budget import dry_run_allowed
from app.services.estimator import estimate_run
from app.services.events import emit, subscribe, unsubscribe
from app.services.kill_switch import is_engaged
from app.services.lifecycle import apply_transition
from app.services.pipeline import start_pipeline
from app.services.progress import run_progress
from app.services.reconstruct import reconstruct_run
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
    return {
        "run_id": run.id,
        "agents": [row.payload for row in rows],
        "agent_count": len(rows),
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
                        "run_id": event.run_id,
                        "state": event.state,
                        "state_version": event.state_version,
                        "stage": event.stage,
                        "running_spend_usd": run.running_spend_usd,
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
