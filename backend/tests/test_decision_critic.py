from __future__ import annotations

from app.models import AgentEvent, Candidate, ProblemSpecRow, Project, Run
from app.schemas.contracts import ProblemSpec
from app.services.decision.critic import run_critic_gate
from app.services.decision.families import CRITIC_RUBRIC, NO_DEFECT
from app.services.decision.propose import propose_candidates
from sqlalchemy.orm import Session


def _spec() -> ProblemSpec:
    return ProblemSpec(
        objective="launch Product X in Germany",
        mode="combined",
        domain="product_launch",
        requested_profile="standard",
    )


def _run(session: Session) -> tuple[Run, ProblemSpec]:
    spec = _spec()
    project = Project(name="decision-critic")
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="Should we launch?",
        mode="combined",
        profile="standard",
        state="EXPLORING",
        random_seed="seed-critic",
    )
    session.add(run)
    session.flush()
    session.add(ProblemSpecRow(run_id=run.id, payload=spec.model_dump()))
    session.commit()
    session.refresh(run)
    return run, spec


def test_missing_legal_constraint_is_flagged_and_repaired(session: Session) -> None:
    run, spec = _run(session)
    seeded = {
        "family": "missing_legal",
        "summary": "Launch without naming a legal constraint.",
        "actions": ["ship anyway"],
        "legal_constraint": "",
        "strength": 0.2,
        "claims": [
            {"kind": "pricing", "claim": "Public list price benchmarks sit near 19 EUR per seat."}
        ],
    }
    proposed = propose_candidates(session, run, spec, proposers=[], extra_bodies=[seeded])
    session.flush()
    surviving = run_critic_gate(session, run, proposed, critics=[])
    session.commit()
    flagged = next(row for row in proposed if row.family == "missing_legal")
    assert flagged.status == "repaired"
    assert "Repaired" in str(flagged.body.get("legal_constraint"))
    assert flagged in surviving
    events = session.query(AgentEvent).filter_by(run_id=run.id, event_type="critic").all()
    assert events
    legal_hits = [
        ev
        for ev in events
        if any(d.get("item") == "legal_regulatory" for d in (ev.payload.get("defects") or []))
    ]
    assert legal_hits


def test_unrepairable_fatal_candidate_is_removed(session: Session) -> None:
    run, spec = _run(session)
    seeded = {
        "family": "broken_legal",
        "summary": "Ignore the law.",
        "actions": ["skip counsel"],
        "legal_constraint": "",
        "unrepairable": True,
        "strength": 0.1,
        "claims": [{"kind": "other", "claim": "ignore constraints"}],
    }
    proposed = propose_candidates(session, run, spec, proposers=[], extra_bodies=[seeded])
    surviving = run_critic_gate(session, run, proposed, critics=[])
    session.commit()
    removed = session.query(Candidate).filter_by(run_id=run.id, family="broken_legal").one()
    assert removed.status == "removed"
    assert removed not in surviving


def test_every_critic_pass_has_defects_or_explicit_no_defect(session: Session) -> None:
    run, spec = _run(session)
    proposed = propose_candidates(session, run, spec, proposers=[])
    run_critic_gate(session, run, proposed, critics=[])
    session.commit()
    events = session.query(AgentEvent).filter_by(run_id=run.id, event_type="critic").all()
    assert events
    for event in events:
        payload = event.payload
        defects = payload.get("defects") or []
        record = payload.get("no_defect_record")
        assert payload.get("rubric") == list(CRITIC_RUBRIC)
        assert bool(defects) != bool(record)
        if record:
            assert record == NO_DEFECT
            assert "no defect found under tests" in record
    survivors = [row for row in proposed if row.status != "removed"]
    ids = {ev.payload.get("candidate_id") for ev in events}
    assert {row.id for row in survivors} <= ids
