"""Decision engine: propose, critic gate, tournament, claim ledger."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentSpecRow, Candidate, Run
from app.schemas.contracts import AgentSpec, ProblemSpec
from app.services.decision.critic import run_critic_gate
from app.services.decision.propose import propose_candidates
from app.services.decision.tournament import run_tournament
from app.services.decision.verify import run_claim_ledger


def _agents(db: Session, run: Run) -> list[AgentSpec]:
    rows = db.query(AgentSpecRow).filter(AgentSpecRow.run_id == run.id).all()
    return [AgentSpec.model_validate(row.payload) for row in rows]


def run_exploring_decision(
    db: Session,
    run: Run,
    spec: ProblemSpec,
    *,
    extra_bodies: list[dict[str, Any]] | None = None,
) -> list[Candidate]:
    agents = _agents(db, run)
    proposers = [a for a in agents if a.role == "proposer"]
    critics = [a for a in agents if a.role == "critic"]
    proposed = propose_candidates(db, run, spec, proposers, extra_bodies=extra_bodies)
    surviving = run_critic_gate(db, run, proposed, critics)
    run_tournament(db, run, surviving, agents)
    return surviving


def run_verifying_decision(db: Session, run: Run) -> None:
    run_claim_ledger(db, run)
