from app.models import AgentEvent, EvidenceSource, Project, Run
from app.schemas.contracts import ProblemSpec
from app.services.retrieval import index_trusted_chunks
from app.services.society.conversation import pick_panel, run_agent_conversation
from app.services.society.runtime import run_exploring, run_forming_society
from sqlalchemy.orm import Session


def _seed(session: Session) -> tuple[Run, ProblemSpec]:
    spec = ProblemSpec(
        objective="maximize 24-month risk-adjusted adoption of Product X in Germany",
        mode="combined",
        domain="product_launch",
        geography=["Germany"],
        constraints=["budget <= 2M EUR"],
        source_policy="project_only",
        requested_profile="fast",
    )
    project = Project(name="talk")
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="Should we launch Product X in Germany this year?",
        mode="combined",
        profile="fast",
        state="FORMING_SOCIETY",
        snapshot_version="snap-talk",
    )
    session.add(run)
    session.flush()
    session.add(
        EvidenceSource(
            run_id=run.id,
            uri="https://example.de/market",
            source_class="primary_official",
            trust_status="trusted",
            snapshot_version="snap-talk",
            title="Official market note",
            content="Germany AI support TAM is documented at 12B EUR.",
        )
    )
    session.commit()
    session.refresh(run)
    index_trusted_chunks(session, run)
    session.commit()
    return run, spec


def test_panel_hears_each_other(session: Session) -> None:
    run, spec = _seed(session)
    agents = run_forming_society(session, run, spec)
    panel = pick_panel(agents)
    assert len(panel) >= 3
    openings = [
        {"agent_id": item.id, "recommendation": f"{item.role} opening for {item.id}"}
        for item in panel
    ]
    turns = run_agent_conversation(session, run, agents, openings)
    session.commit()
    assert any(turn.get("kind") == "consensus" for turn in turns)
    spoken = [turn for turn in turns if turn.get("kind") != "consensus"]
    assert len(spoken) == len(agents)
    speakers = {turn.get("speaker_id") for turn in spoken}
    assert speakers == {item.id for item in agents}
    assert any(
        "heard" in (turn.get("text") or "").lower() or "round" in (turn.get("text") or "").lower()
        for turn in spoken
    )
    stored = session.query(AgentEvent).filter_by(run_id=run.id, event_type="conversation").all()
    assert len(stored) == len(turns)


def test_meeting_prompts_are_built_per_role(session: Session) -> None:
    from app.services.society.prompts import MEETING_SYSTEM, intake_for_spec

    run, spec = _seed(session)
    agents = run_forming_society(session, run, spec)
    card = intake_for_spec(agents[0])
    assert card["system_prompt"] == MEETING_SYSTEM
    assert agents[0].id in card["role_prompt"]
    assert card["memory_scope"] in {"private", "team", "shared"}
    assert "Founder question" in card["data_inputs"][0]


def test_exploring_records_conversation(session: Session) -> None:
    run, spec = _seed(session)
    agents = run_forming_society(session, run, spec)
    run_exploring(session, run, agents)
    session.commit()
    rows = session.query(AgentEvent).filter_by(run_id=run.id, event_type="conversation").all()
    assert rows
