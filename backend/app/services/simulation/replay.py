"""Counterfactual replay. Master doc §12.2."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import BranchEvent, Candidate, CandidateScore, Run, SimulationBranch
from app.schemas.contracts import WorldState
from app.services.decision.critic import repair_candidate
from app.services.events import emit

FRAGILITY_STABILITY = 0.42
MAX_LOOPS = 3


def _clip(value: float) -> float:
    return max(0.0, min(1.0, value))


def _strength(candidate: Candidate) -> float:
    try:
        return float((candidate.body or {}).get("strength") or 0.5)
    except (TypeError, ValueError):
        return 0.5


def measure(candidate: Candidate, world: WorldState, *, branch_name: str) -> dict[str, Any]:
    body = candidate.body or {}
    strength = _strength(candidate)
    demand = world.demand_index
    cost = world.cost_index
    adoption = world.adoption_rate
    delay = world.regulator_delay_days / 365.0
    impact = _clip(strength * demand * adoption * (2.0 - cost) / 1.2)
    feasibility = _clip(
        1.0
        - (0.15 if world.critical_dependency_failed else 0.0)
        - (0.10 if world.supply_constrained else 0.0)
        - 0.08 * delay
        - (0.10 if world.competitor_enters_early else 0.0)
    )
    risk = _clip(
        0.12
        + (0.15 if world.critical_dependency_failed else 0.0)
        + (0.10 if world.competitor_enters_early else 0.0)
        + 0.15 * max(0.0, cost - 1.0)
        + 0.12 * max(0.0, 1.0 - demand)
        + 0.08 * delay
    )
    if body.get("fragile") is True and branch_name == "Adverse":
        feasibility = 0.12
        risk = 0.92
        impact = min(impact, 0.25)
    stability = _clip((impact + feasibility + (1.0 - risk)) / 3.0)
    return {
        "candidate_id": candidate.id,
        "family": candidate.family,
        "branch": branch_name,
        "impact": round(impact, 4),
        "feasibility": round(feasibility, 4),
        "risk": round(risk, 4),
        "stability": round(stability, 4),
    }


def _replay_pool(db: Session, run: Run) -> list[Candidate]:
    rows = (
        db.query(Candidate)
        .filter(Candidate.run_id == run.id, Candidate.status.in_(("replay", "verify", "repaired")))
        .all()
    )
    wins: dict[str, float] = {}
    for row in rows:
        score = (
            db.query(CandidateScore)
            .filter(CandidateScore.candidate_id == row.id, CandidateScore.metric == "wins")
            .first()
        )
        wins[row.id] = float(score.value) if score is not None else _strength(row)
    ranked = sorted(rows, key=lambda c: (wins[c.id], _strength(c)), reverse=True)
    if not ranked:
        ranked = db.query(Candidate).filter(Candidate.run_id == run.id).all()
        ranked = sorted(ranked, key=_strength, reverse=True)
    return ranked[:3]


def _fragile(outcomes: list[dict[str, Any]]) -> bool:
    return any(float(row["stability"]) < FRAGILITY_STABILITY for row in outcomes)


def apply_candidate_to_branches(
    db: Session,
    candidate: Candidate,
    branches: list[SimulationBranch],
) -> list[dict[str, Any]]:
    measured: list[dict[str, Any]] = []
    for branch in branches:
        world = WorldState.model_validate(branch.world_state)
        db.add(
            BranchEvent(
                branch_id=branch.id,
                event_type="apply_action",
                payload={
                    "candidate_id": candidate.id,
                    "family": candidate.family,
                    "summary": (candidate.body or {}).get("summary"),
                },
            )
        )
        db.add(
            BranchEvent(
                branch_id=branch.id,
                event_type="stress",
                payload={"shocks": world.model_dump(mode="json")["shocks"], "agent": "stress"},
            )
        )
        outcome = measure(candidate, world, branch_name=branch.name)
        db.add(BranchEvent(branch_id=branch.id, event_type="outcome", payload=outcome))
        measured.append(outcome)
        snapshot = dict(branch.world_state or {})
        results = dict(snapshot.get("replay_outcomes") or {})
        results[candidate.id] = outcome
        snapshot["replay_outcomes"] = results
        branch.world_state = snapshot
    db.flush()
    return measured


def run_replay(db: Session, run: Run) -> dict[str, Any]:
    from app.config import settings
    from app.schemas.contracts import ProblemSpec
    from app.services.simulation.branches import construct_branches

    if not settings.aase_oasis_enabled:
        emit(db, run, "oasis_skipped", {"reason": "generic_simulation_kernel"})

    if run.problem_spec is None:
        spec = ProblemSpec(objective=run.query, mode="combined", domain="product_launch")
    else:
        spec = ProblemSpec.model_validate(run.problem_spec.payload)
    branches = construct_branches(db, run, spec)
    pool = _replay_pool(db, run)
    residual: list[str] = []
    winner: Candidate | None = None
    promoted = False
    loops = 0
    queue = list(pool)
    while queue and loops < MAX_LOOPS:
        loops += 1
        current = queue[0]
        outcomes = apply_candidate_to_branches(db, current, branches)
        if not _fragile(outcomes):
            winner = current
            residual = [
                f"{row['branch']}: residual risk {row['risk']}"
                for row in outcomes
                if float(row["risk"]) >= 0.35
            ]
            current.status = "winner"
            break
        repair_candidate(current)
        body = dict(current.body or {})
        if body.get("unrepairable_fragile") is not True:
            body["fragile"] = False
            body["strength"] = min(1.0, _strength(current) + 0.15)
        current.body = body
        repaired = apply_candidate_to_branches(db, current, branches)
        if not _fragile(repaired):
            winner = current
            residual = [f"{row['branch']}: residual risk {row['risk']}" for row in repaired]
            current.status = "winner"
            emit(db, run, "replay_repaired", {"family": current.family})
            break
        current.status = "fragile"
        queue.pop(0)
        promoted = True
        emit(db, run, "replay_promote", {"rejected": current.family})
    stable = winner is not None
    if winner is None and pool:
        residual.append("No stable candidate within bounded repair loops.")
    emit(
        db,
        run,
        "replay",
        {
            "stable": stable,
            "winner": None if winner is None else winner.family,
            "promoted_second_best": promoted,
            "loops": loops,
            "residual_risks": residual,
        },
    )
    return {
        "stable": stable,
        "winner_id": None if winner is None else winner.id,
        "winner_family": None if winner is None else winner.family,
        "second_best": None if len(pool) < 2 else pool[1].family,
        "promoted_second_best": promoted,
        "residual_risks": residual,
        "loops": loops,
    }
