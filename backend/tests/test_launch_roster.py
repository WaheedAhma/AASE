from __future__ import annotations

from app.models import AgentEvent, AgentSpecRow, EvidenceSource, Project, Run
from app.schemas.contracts import ProblemSpec
from app.services.retrieval import index_trusted_chunks
from app.services.society.maf import SocietyGraphWorkflow
from app.services.society.presets import FIRST_SLICE_IDS, FULL_ROSTER_IDS
from app.services.society.runtime import pack_for_agent, run_exploring, run_forming_society
from sqlalchemy.orm import Session


def _germany() -> ProblemSpec:
    return ProblemSpec(
        objective="maximize 24-month risk-adjusted adoption of Product X in Germany",
        mode="combined",
        domain="product_launch",
        geography=["Germany"],
        constraints=["budget <= 2M EUR"],
        source_policy="project_only",
        requested_profile="fast",
    )


def _seed_run(session: Session, *, profile: str, spec: ProblemSpec) -> Run:
    project = Project(name="germany-launch")
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query=(
            "Our company is launching a new AI customer-support product. "
            "Should we launch Product X in Germany this year with a EUR 2M budget?"
        ),
        mode="combined",
        profile=profile,
        state="FORMING_SOCIETY",
        snapshot_version="snap-test",
    )
    session.add(run)
    session.flush()
    session.add(
        EvidenceSource(
            run_id=run.id,
            uri="https://example.de/market",
            source_class="primary_official",
            trust_status="trusted",
            snapshot_version="snap-test",
            title="Official market note",
            content=(
                "Germany AI support TAM is documented at 12B EUR. Public list price "
                "benchmarks sit near 19 EUR per seat. Regulatory filing notes apply."
            ),
        )
    )
    session.commit()
    session.refresh(run)
    index_trusted_chunks(session, run)
    session.commit()
    return run


def test_fast_run_forms_society_with_distinct_context_packs(session: Session) -> None:
    spec = ProblemSpec(
        objective="Pick a market", mode="combined", domain="ops", requested_profile="fast"
    )
    run = _seed_run(session, profile="fast", spec=spec)
    # Non-launch domain: overwrite problem via factory using spec argument.
    agents = run_forming_society(session, run, spec)
    session.commit()
    assert len(agents) >= 20
    packs = [pack_for_agent(session, run, agent) for agent in agents]
    recipients = [pack.recipient_agent_id for pack in packs]
    assert None not in recipients
    assert len(set(recipients)) == len(agents)
    assert all(pack.chunks for pack in packs)
    assert all(chunk.trust_status == "trusted" for pack in packs for chunk in pack.chunks)


def test_fast_product_launch_activates_first_slice(session: Session) -> None:
    spec = _germany()
    run = _seed_run(session, profile="fast", spec=spec)
    workflow = SocietyGraphWorkflow(session, run, spec)
    workflow.form()
    outputs = workflow.explore()
    session.commit()
    ids = {row.payload["id"] for row in session.query(AgentSpecRow).filter_by(run_id=run.id)}
    assert FIRST_SLICE_IDS <= ids
    by_id = {row["agent_id"]: row for row in outputs if "agent_id" in row}
    for preset_id in FIRST_SLICE_IDS:
        body = by_id[preset_id]
        findings = body.get("findings") or []
        assert findings
        if findings[0].get("status") != "unknown":
            assert findings[0].get("evidence_refs")
        assert body.get("shared_chat") is None


def test_standard_product_launch_full_roster_conflicts(session: Session) -> None:
    spec = _germany()
    spec.requested_profile = "standard"
    run = _seed_run(session, profile="standard", spec=spec)
    agents = run_forming_society(session, run, spec)
    outputs = run_exploring(session, run, agents)
    session.commit()
    ids = {agent.id for agent in agents}
    assert FULL_ROSTER_IDS <= ids
    recs = {
        row["agent_id"]: row.get("recommendation", "") for row in outputs if "recommendation" in row
    }
    assert "Launch immediately" in recs["launch-marketing"]
    assert (
        "controlled beta" in recs["launch-risk"].lower()
        or "Do not full-launch" in recs["launch-risk"]
    )
    assert "Limit marketing" in recs["launch-financial"] or "CAC" in recs["launch-financial"]
    events = session.query(AgentEvent).filter_by(run_id=run.id, event_type="blind_ballot").all()
    assert events
    hidden = events[0].payload.get("hidden_fields") or []
    assert "agent_id" in hidden
    assert "popularity" in hidden
