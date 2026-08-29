from __future__ import annotations

from app.models import BranchEvent, Candidate, ProblemSpecRow, Project, Run, SimulationBranch
from app.schemas.contracts import ProblemSpec
from app.services.simulation.replay import run_replay
from app.services.state_machine import RunState, can_transition
from sqlalchemy.orm import Session


def _spec() -> ProblemSpec:
    return ProblemSpec(
        objective="launch Product X in Germany",
        mode="combined",
        domain="product_launch",
        requested_profile="standard",
    )


def _run(session: Session) -> Run:
    spec = _spec()
    project = Project(name="sim-replay")
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="Should we launch?",
        mode="combined",
        profile="standard",
        state="REPLAYING",
        random_seed="seed-replay",
    )
    session.add(run)
    session.flush()
    session.add(ProblemSpecRow(run_id=run.id, payload=spec.model_dump()))
    session.commit()
    session.refresh(run)
    return run


def _add(session: Session, run: Run, family: str, **body: object) -> Candidate:
    payload = {
        "summary": f"{family} plan",
        "legal_constraint": "ok",
        "strength": 0.8,
        "claims": [{"kind": "other", "claim": family}],
        **body,
    }
    row = Candidate(run_id=run.id, family=family, status="replay", body=payload)
    session.add(row)
    session.flush()
    return row


def test_stable_winner_survives_all_three_branches(session: Session) -> None:
    run = _run(session)
    _add(session, run, "hybrid_controlled_beta", strength=0.9)
    _add(session, run, "staged_launch", strength=0.6)
    result = run_replay(session, run)
    session.commit()
    assert result["stable"] is True
    assert result["winner_family"] == "hybrid_controlled_beta"
    names = {row.name for row in session.query(SimulationBranch).filter_by(run_id=run.id)}
    assert names == {"Base", "Optimistic", "Adverse"}
    outcomes = (
        session.query(BranchEvent)
        .join(SimulationBranch)
        .filter(SimulationBranch.run_id == run.id, BranchEvent.event_type == "outcome")
        .all()
    )
    assert outcomes
    assert can_transition(RunState.REPLAYING, RunState.SYNTHESIZING)


def test_fragile_winner_promotes_second_best(session: Session) -> None:
    run = _run(session)
    _add(
        session,
        run,
        "launch_now",
        strength=0.99,
        fragile=True,
        unrepairable_fragile=True,
    )
    _add(session, run, "hybrid_controlled_beta", strength=0.7)
    result = run_replay(session, run)
    session.commit()
    assert result["promoted_second_best"] is True
    assert result["winner_family"] == "hybrid_controlled_beta"
    rejected = session.query(Candidate).filter_by(run_id=run.id, family="launch_now").one()
    assert rejected.status == "fragile"
    assert can_transition(RunState.REPLAYING, RunState.DEGRADED_COMPLETE)
