from __future__ import annotations

from uuid import uuid4

from app.models import AgentEvent, AgentSpecRow, Project, Run
from app.services.society.presets import LAUNCH_MARKETING, LAUNCH_RISK
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _bare_run(session: Session, *, name: str = "obs") -> Run:
    project = Project(name=name)
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="Should we launch?",
        mode="combined",
        profile="fast",
        state="CREATED",
    )
    session.add(run)
    session.commit()
    session.refresh(run)
    return run


def _add_spec(session: Session, run: Run, spec) -> None:
    session.add(AgentSpecRow(run_id=run.id, payload=spec.model_dump(mode="json")))
    session.commit()


def test_valid_run_returns_agent_activity(client: TestClient, session: Session) -> None:
    run = _bare_run(session)
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"recommendation": "Launch campaign", "role": "domain_expert"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="conversation",
            payload={"text": "I heard risk.", "speaker_role": "domain_expert"},
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/agent-activity").json()
    assert body["run_id"] == run.id
    assert body["summary"]["exploration_event_count"] == 1
    assert body["summary"]["conversation_event_count"] == 1
    assert body["summary"]["total_activity_events"] == 2
    assert body["summary"]["active_agents"] == 1
    card = next(row for row in body["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    assert card["role"] == "domain_expert"
    assert card["memory_scope"] == "team"
    assert card["intake"]["system_prompt"]
    assert card["activity_count"] == 2
    assert "exploration" in card["event_types"]
    assert card["activities"]["exploration"][0]["message"] == "Launch campaign"
    assert card["activities"]["conversation"][0]["message"] == "I heard risk."
    assert card["activities"]["exploration"][0]["agent_name"] is None


def test_activity_is_scoped_to_requested_run(client: TestClient, session: Session) -> None:
    run_a = _bare_run(session, name="a")
    run_b = _bare_run(session, name="b")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run_a.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"recommendation": "only-a"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run_b.id,
            agent_id=LAUNCH_RISK.id,
            event_type="exploration",
            payload={"recommendation": "only-b"},
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run_a.id}/agent-activity").json()
    messages = [row["message"] for row in body["activities"]]
    assert messages == ["only-a"]
    assert all(row["run_id"] == run_a.id for row in body["activities"])
    assert body["summary"]["total_activity_events"] == 1


def test_one_agent_activity_is_filtered(client: TestClient, session: Session) -> None:
    run = _bare_run(session)
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="conversation",
            payload={"text": "marketing-only"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_RISK.id,
            event_type="conversation",
            payload={"text": "risk-only"},
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/activity").json()
    assert body["agent"]["agent_id"] == LAUNCH_MARKETING.id
    assert body["activity_count"] == 1
    assert body["events"][0]["message"] == "marketing-only"
    missing = client.get(f"/v1/runs/{run.id}/agents/not-a-real-agent/activity")
    assert missing.status_code == 404
    assert missing.json()["detail"] == "agent not found"


def test_empty_run_returns_empty_activity(client: TestClient, session: Session) -> None:
    run = _bare_run(session)
    body = client.get(f"/v1/runs/{run.id}/agent-activity").json()
    assert body["run_id"] == run.id
    assert body["agents"] == []
    assert body["activities"] == []
    assert body["ungrouped_activities"] == []
    assert body["summary"]["agent_count"] == 0
    assert body["summary"]["total_activity_events"] == 0
    assert body["summary"]["conversation_event_count"] == 0


def test_invalid_run_returns_not_found(client: TestClient) -> None:
    missing = client.get(f"/v1/runs/{uuid4()}/agent-activity")
    assert missing.status_code == 404
    assert missing.json()["detail"] == "run not found"


def test_existing_agents_and_conversation_contracts(
    client: TestClient, session: Session
) -> None:
    run = _bare_run(session)
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="conversation",
            payload={"text": "hello", "round": 1, "speaker_role": "domain_expert"},
        )
    )
    session.commit()
    agents = client.get(f"/v1/runs/{run.id}/agents").json()
    assert agents["run_id"] == run.id
    assert "agents" in agents
    assert agents["agent_count"] == 1
    assert agents["agents"][0]["id"] == LAUNCH_MARKETING.id
    assert "intake" in agents["agents"][0]
    convo = client.get(f"/v1/runs/{run.id}/conversation").json()
    assert set(convo.keys()) == {"run_id", "turns"}
    assert convo["turns"][0]["text"] == "hello"
    evidence = client.get(f"/v1/runs/{run.id}/evidence").json()
    assert evidence["run_id"] == run.id
    assert "sources" in evidence
    result = client.get(f"/v1/runs/{run.id}/result")
    assert result.status_code == 404
    assert result.json()["detail"] == "decision pack not ready"
