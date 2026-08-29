from __future__ import annotations

from app.models import Candidate, CandidateScore, JudgeVote, ProblemSpecRow, Project, Run, RunEvent
from app.schemas.contracts import AgentSpec, ProblemSpec
from app.services.decision.tournament import run_tournament
from sqlalchemy.orm import Session


def _judge(index: int, family: str) -> AgentSpec:
    return AgentSpec(
        id=f"judge-{index}",
        role="judge",
        objective="Blind pairwise scoring",
        viewpoint="blind judge",
        expertise=["rubric"],
        allowed_tools=[],
        evidence_filters={},
        incentives=[],
        forbidden_behaviors=[],
        memory_scope="private",
        model_tier="standard",
        model_family=family,
        max_calls=50,
    )


def _run(session: Session, seed: str) -> Run:
    project = Project(name="decision-tourney")
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="Should we launch?",
        mode="combined",
        profile="standard",
        state="EXPLORING",
        random_seed=seed,
    )
    session.add(run)
    session.flush()
    session.add(
        ProblemSpecRow(
            run_id=run.id,
            payload=ProblemSpec(
                objective="launch", mode="combined", domain="product_launch"
            ).model_dump(),
        )
    )
    session.commit()
    session.refresh(run)
    return run


def _candidates(session: Session, run: Run) -> list[Candidate]:
    rows = []
    for family, strength in (
        ("weak_a", 0.1),
        ("weak_b", 0.2),
        ("mid_c", 0.4),
        ("mid_d", 0.45),
        ("mid_e", 0.5),
        ("strong_seed", 0.99),
        ("runner", 0.7),
        ("other", 0.55),
    ):
        row = Candidate(
            run_id=run.id,
            family=family,
            status="survived",
            body={"summary": f"{family} plan", "strength": strength, "legal_constraint": "ok"},
        )
        session.add(row)
        rows.append(row)
    session.flush()
    return rows


def test_seeded_stronger_candidate_wins_and_cutoffs_apply(session: Session) -> None:
    run = _run(session, "seed-strong")
    rows = _candidates(session, run)
    ranked = run_tournament(
        session, run, rows, [_judge(1, "family-a"), _judge(2, "family-b"), _judge(3, "family-c")]
    )
    session.commit()
    assert ranked[0].family == "strong_seed"
    replay = [row for row in ranked if row.status == "replay"]
    verify_only = [row for row in ranked if row.status == "verify"]
    eliminated = [row for row in ranked if row.status == "eliminated"]
    assert 2 <= len(replay) <= 3
    assert 3 <= len(replay) + len(verify_only) <= 5
    assert eliminated
    assert session.query(JudgeVote).filter_by(run_id=run.id).count() > 0
    assert session.query(CandidateScore).join(Candidate).filter(
        Candidate.run_id == run.id
    ).count() >= 2 * len(rows)


def test_left_right_order_varies_with_seed_and_is_recorded(session: Session) -> None:
    swaps: dict[str, set[bool]] = {}
    first_swap: dict[str, tuple[bool, ...]] = {}
    for seed in ("alpha-order", "beta-order"):
        run = _run(session, seed)
        rows = _candidates(session, run)
        run_tournament(
            session,
            run,
            rows,
            [_judge(1, "family-a"), _judge(2, "family-b"), _judge(3, "family-c")],
        )
        session.commit()
        flags = [
            bool(vote.payload.get("swapped"))
            for vote in session.query(JudgeVote).filter_by(run_id=run.id)
        ]
        swaps[seed] = set(flags)
        first_swap[seed] = tuple(flags[:12])
        ballots = [
            vote.payload.get("ballot") for vote in session.query(JudgeVote).filter_by(run_id=run.id)
        ]
        assert ballots[0]
        assert "option-1" in str(ballots[0])
        assert "agent_id" not in str(ballots[0]).lower()
    assert any(len(values) == 2 for values in swaps.values())
    assert first_swap["alpha-order"] != first_swap["beta-order"]


def test_correlated_judges_do_not_double_count(session: Session) -> None:
    run = _run(session, "seed-corr")
    rows = _candidates(session, run)
    agents = [_judge(1, "family-a"), _judge(2, "family-a"), _judge(3, "family-b")]
    run_tournament(session, run, rows, agents)
    session.commit()
    votes = session.query(JudgeVote).filter_by(run_id=run.id).all()
    counted = [vote for vote in votes if vote.payload.get("counted") is True]
    skipped = [vote for vote in votes if vote.payload.get("counted") is False]
    assert skipped
    assert len(counted) < len(votes)
    event = session.query(RunEvent).filter_by(run_id=run.id, stage="tournament").one()
    assert event.payload["dropped_correlated"] >= 1
