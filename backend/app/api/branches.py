"""GET /v1/runs/{id}/branches and Internal Consistency Score."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import BranchEvent, FinalOutput, Run, SimulationBranch
from app.schemas.contracts import ICS_EXPLAINER, ConsistencyBreakdown
from app.services.simulation.scoring import compute_ics

router = APIRouter(prefix="/v1/runs", tags=["branches"])


def _ics_payload(breakdown: ConsistencyBreakdown) -> dict[str, Any]:
    return {
        "evidence_coverage": breakdown.evidence_coverage,
        "judge_agreement": breakdown.judge_agreement,
        "branch_stability": breakdown.branch_stability,
        "verification_pass_rate": breakdown.verification_pass_rate,
        "composite": breakdown.composite,
        "explainer": breakdown.explainer or ICS_EXPLAINER,
    }


@router.get("/{run_id}/branches")
def get_run_branches(run_id: UUID, db: Session = Depends(get_db)) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    rows = (
        db.query(SimulationBranch)
        .filter(SimulationBranch.run_id == str(run_id))
        .order_by(SimulationBranch.name.asc())
        .all()
    )
    ics = compute_ics(db, run)
    branches: list[dict[str, Any]] = []
    for row in rows:
        events = (
            db.query(BranchEvent)
            .filter(BranchEvent.branch_id == row.id)
            .order_by(BranchEvent.created_at.asc())
            .all()
        )
        outcomes = [e.payload for e in events if e.event_type == "outcome"]
        latest = outcomes[-1] if outcomes else {}
        branches.append(
            {
                "id": row.id,
                "name": row.name,
                "world_state": row.world_state,
                "shocks": (row.world_state or {}).get("shocks") or [],
                "events": [
                    {
                        "id": event.id,
                        "event_type": event.event_type,
                        "payload": event.payload,
                        "created_at": event.created_at.isoformat() if event.created_at else None,
                    }
                    for event in events
                ],
                "outcome": {
                    "impact": latest.get("impact"),
                    "feasibility": latest.get("feasibility"),
                    "risk": latest.get("risk"),
                    "stability": latest.get("stability"),
                },
            }
        )
    return {
        "run_id": run.id,
        "branches": branches,
        "internal_consistency": _ics_payload(ics),
    }


@router.get("/{run_id}/consistency")
def get_run_consistency(run_id: UUID, db: Session = Depends(get_db)) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    ics = compute_ics(db, run)
    pack = (
        db.query(FinalOutput)
        .filter(FinalOutput.run_id == run.id)
        .order_by(FinalOutput.created_at.desc())
        .first()
    )
    return {
        "run_id": run.id,
        "internal_consistency": _ics_payload(ics),
        "decision_pack": None if pack is None else pack.payload,
    }
