"""Persist Base / Optimistic / Adverse simulation branches."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import BranchEvent, Run, SimulationBranch
from app.schemas.contracts import ProblemSpec
from app.services.events import emit
from app.services.simulation.worldstate import construct_world_states


def construct_branches(db: Session, run: Run, spec: ProblemSpec) -> list[SimulationBranch]:
    existing = db.query(SimulationBranch).filter(SimulationBranch.run_id == run.id).all()
    if existing:
        return existing
    states = construct_world_states(spec, run.profile, seed=run.random_seed or run.id)
    rows: list[SimulationBranch] = []
    for name, world in states.items():
        row = SimulationBranch(
            run_id=run.id,
            name=name,
            world_state=world.model_dump(mode="json"),
        )
        db.add(row)
        db.flush()
        db.add(
            BranchEvent(
                branch_id=row.id,
                event_type="constructed",
                payload={
                    "shocks": [s.model_dump(mode="json") for s in world.shocks],
                    "variables": {k: v for k, v in world.model_dump().items() if k != "shocks"},
                },
            )
        )
        rows.append(row)
    db.flush()
    emit(db, run, "branches", {"names": [r.name for r in rows]})
    return rows
