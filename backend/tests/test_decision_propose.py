from __future__ import annotations

from app.models import AgentEvent, Candidate, ProblemSpecRow, Project, Run
from app.schemas.contracts import ProblemSpec
from app.services.decision.families import LAUNCH_FAMILIES
from app.services.decision.propose import propose_candidates
from sqlalchemy.orm import Session


def _germany() -> ProblemSpec:
    return ProblemSpec(
        objective="maximize 24-month risk-adjusted adoption of Product X in Germany",
        mode="combined",
        domain="product_launch",
        geography=["Germany"],
        constraints=["budget <= 2M EUR"],
        requested_profile="standard",
    )


def _run(session: Session, spec: ProblemSpec, profile: str = "standard") -> Run:
    project = Project(name="decision-propose")
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="Should we launch Product X in Germany this year?",
        mode="combined",
        profile=profile,
        state="EXPLORING",
        random_seed="seed-propose",
    )
    session.add(run)
    session.flush()
    session.add(ProblemSpecRow(run_id=run.id, payload=spec.model_dump()))
    session.commit()
    session.refresh(run)
    return run


def test_standard_product_launch_emits_10_to_20_required_families(session: Session) -> None:
    spec = _germany()
    run = _run(session, spec, "standard")
    rows = propose_candidates(session, run, spec, proposers=[])
    session.commit()
    assert 10 <= len(rows) <= 20
    families = {row.family for row in rows}
    assert set(LAUNCH_FAMILIES) <= families
    assert len(families) == len(rows)
    stored = session.query(Candidate).filter_by(run_id=run.id).all()
    assert all(row.status == "proposed" for row in stored)
    assert all(row.body.get("proposal_message_id") for row in stored)
    events = session.query(AgentEvent).filter_by(run_id=run.id, event_type="proposal").all()
    assert len(events) == len(rows)


def test_near_duplicate_family_is_regenerated_not_stored_as_rewrite(session: Session) -> None:
    spec = _germany()
    run = _run(session, spec, "standard")
    from app.services.decision.propose import _body_for, _is_near_dup
    from app.services.trust_gate.canonical import simhash64

    template = _body_for("launch_now", spec)
    text = f"launch_now {template.get('summary', '')} {template.get('actions', '')}"
    assert _is_near_dup(text, [simhash64(text)])
    rows = propose_candidates(
        session,
        run,
        spec,
        proposers=[],
        extra_bodies=[{**template, "family": "launch_now"}],
    )
    session.commit()
    summaries = [row.body.get("summary") for row in rows if row.family == "launch_now"]
    assert summaries
    if len(summaries) > 1:
        assert len(set(summaries)) == len(summaries)
        assert any("Distinct path" in str(item) for item in summaries)
