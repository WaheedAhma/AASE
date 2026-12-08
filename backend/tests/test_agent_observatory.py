from __future__ import annotations

from uuid import uuid4

from app.models import AgentEvent, AgentSpecRow, Project, Run
from app.schemas.contracts import ProblemSpec
from app.services.events import emit
from app.services.observability.live import AGENT_COMPLETED, AGENT_FAILED, AGENT_STARTED
from app.services.society.limits import RateLimitExceeded
from app.services.society.presets import LAUNCH_MARKETING
from app.services.society.runtime import run_exploring, run_forming_society
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _run(session: Session, *, name: str, state: str = "EXPLORING") -> Run:
    project = Project(name=name)
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="Should we launch a beverage campaign in Germany?",
        mode="combined",
        profile="fast",
        state=state,
        snapshot_version="snap",
    )
    session.add(run)
    session.commit()
    session.refresh(run)
    return run


def test_explore_emits_start_and_completion(session: Session) -> None:
    run = _run(session, name="life")
    spec = ProblemSpec(
        objective="launch",
        mode="combined",
        domain="product_launch",
        source_policy="project_only",
        requested_profile="fast",
    )
    agents = run_forming_society(session, run, spec)
    run_exploring(session, run, agents)
    session.commit()
    started = session.query(AgentEvent).filter_by(run_id=run.id, event_type=AGENT_STARTED).all()
    completed = session.query(AgentEvent).filter_by(run_id=run.id, event_type=AGENT_COMPLETED).all()
    assert started
    assert completed
    assert any(row.agent_id == LAUNCH_MARKETING.id for row in started)
    sample = next(row for row in started if row.agent_id == LAUNCH_MARKETING.id)
    assert sample.payload.get("role")
    assert sample.payload.get("agent_stage") == "explore"
    assert "prompt" not in (sample.payload or {})
    assert session.query(AgentEvent).filter_by(run_id=run.id, event_type="conversation").count() >= 1
    assert session.query(AgentEvent).filter_by(run_id=run.id, event_type="communication").count() >= 1


def test_explore_emits_failure(session: Session, monkeypatch) -> None:
    from app.services.society import runtime as runtime_mod

    async def boom(*_args, **_kwargs):
        raise RateLimitExceeded("stop")

    monkeypatch.setattr(runtime_mod, "_run_one", boom)
    run = _run(session, name="fail")
    spec = ProblemSpec(
        objective="launch",
        mode="combined",
        domain="product_launch",
        source_policy="project_only",
        requested_profile="fast",
    )
    agents = run_forming_society(session, run, spec)
    run_exploring(session, run, agents)
    session.commit()
    failed = session.query(AgentEvent).filter_by(run_id=run.id, event_type=AGENT_FAILED).all()
    assert failed
    assert failed[0].payload.get("error") == "RateLimitExceeded"


def test_meeting_speaker_lifecycle_observable(session: Session) -> None:
    run = _run(session, name="meet")
    spec = ProblemSpec(
        objective="launch",
        mode="combined",
        domain="product_launch",
        source_policy="project_only",
        requested_profile="fast",
    )
    agents = run_forming_society(session, run, spec)
    run_exploring(session, run, agents)
    session.commit()
    meeting = [
        row
        for row in session.query(AgentEvent).filter_by(run_id=run.id, event_type=AGENT_STARTED)
        if (row.payload or {}).get("agent_stage") == "meeting"
    ]
    assert meeting
    assert any(row.agent_id == LAUNCH_MARKETING.id for row in meeting)


def test_events_isolated_by_run_and_no_secrets(client: TestClient, session: Session) -> None:
    run_a = _run(session, name="sa")
    run_b = _run(session, name="sb")
    session.add(AgentSpecRow(run_id=run_a.id, payload=LAUNCH_MARKETING.model_dump(mode="json")))
    session.commit()
    emit(
        session,
        run_a,
        "exploring",
        {
            "agent_event": AGENT_STARTED,
            "agent_id": LAUNCH_MARKETING.id,
            "note": "sk-abcdefghijklmnopqrstuvwxyz123456",
        },
    )
    session.commit()
    collected_b = ""
    with client.stream("GET", f"/v1/runs/{run_b.id}/events?once=1") as stream:
        for chunk in stream.iter_text():
            collected_b += chunk
    assert LAUNCH_MARKETING.id not in collected_b
    collected_a = ""
    with client.stream("GET", f"/v1/runs/{run_a.id}/events?once=1") as stream:
        for chunk in stream.iter_text():
            collected_a += chunk
    assert "event: run" in collected_a
    assert AGENT_STARTED in collected_a
    assert "sk-abcdefghijklmnopqrstuvwxyz123456" not in collected_a
    assert "[REDACTED_SECRET]" in collected_a


def test_historical_activity_and_compat_apis(client: TestClient, session: Session) -> None:
    run = _run(session, name="hist", state="SYNTHESIZING")
    session.add(AgentSpecRow(run_id=run.id, payload=LAUNCH_MARKETING.model_dump(mode="json")))
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"recommendation": "historical"},
        )
    )
    session.commit()
    activity = client.get(f"/v1/runs/{run.id}/agent-activity").json()
    assert activity["run_id"] == run.id
    assert activity["summary"]["exploration_event_count"] == 1
    comm = client.get(f"/v1/runs/{run.id}/communications").json()
    assert comm["run_id"] == run.id
    memory = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/memory").json()
    assert memory["agent_id"] == LAUNCH_MARKETING.id
    perf = client.get(f"/v1/runs/{run.id}/agent-performance").json()
    assert perf["run_id"] == run.id
    assert client.get(f"/v1/runs/{uuid4()}/events?once=1").status_code == 404
