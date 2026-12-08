from __future__ import annotations

from uuid import uuid4

from app.models import AgentEvent, AgentSpecRow, Project, Run
from app.schemas.contracts import ProblemSpec
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.society.presets import LAUNCH_MARKETING, LAUNCH_RISK
from app.services.society.runtime import run_exploring, run_forming_society
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def test_messagebus_is_persisted_on_explore(session: Session) -> None:
    spec = ProblemSpec(
        objective="launch",
        mode="combined",
        domain="product_launch",
        source_policy="project_only",
        requested_profile="fast",
    )
    project = Project(name="bus")
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="q",
        mode="combined",
        profile="fast",
        state="EXPLORING",
        snapshot_version="snap",
    )
    session.add(run)
    session.commit()
    session.refresh(run)
    agents = run_forming_society(session, run, spec)
    run_exploring(session, run, agents)
    session.commit()
    rows = (
        session.query(AgentEvent)
        .filter_by(run_id=run.id, event_type=COMMUNICATION_EVENT)
        .all()
    )
    assert len(rows) == len(agents)
    assert all((row.payload or {}).get("receiver") == "orchestrator" for row in rows)
    types = {(row.payload or {}).get("message_type") for row in rows}
    assert types <= {"proposal", "critique", "vote"}


def test_communications_api_is_run_scoped(client: TestClient, session: Session) -> None:
    project = Project(name="scope")
    session.add(project)
    session.flush()
    run_a = Run(project_id=project.id, query="a", mode="combined", profile="fast", state="CREATED")
    run_b = Run(project_id=project.id, query="b", mode="combined", profile="fast", state="CREATED")
    session.add_all([run_a, run_b])
    session.flush()
    session.add(
        AgentEvent(
            run_id=run_a.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=COMMUNICATION_EVENT,
            payload={
                "message_id": "m-a",
                "receiver": "orchestrator",
                "message_type": "proposal",
                "trace_id": "t-a",
                "payload": {"recommendation": "only-a"},
            },
        )
    )
    session.add(
        AgentEvent(
            run_id=run_b.id,
            agent_id=LAUNCH_RISK.id,
            event_type=COMMUNICATION_EVENT,
            payload={
                "message_id": "m-b",
                "receiver": "orchestrator",
                "message_type": "critique",
                "trace_id": "t-b",
                "payload": {"recommendation": "only-b"},
            },
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run_a.id}/communications").json()
    assert body["run_id"] == run_a.id
    assert body["summary"]["total_messages"] == 1
    assert body["communications"][0]["message"] == "only-a"
    assert body["communications"][0]["receiver"] == "orchestrator"
    assert all(item["run_id"] == run_a.id for item in body["communications"])


def test_agent_communications_filter(client: TestClient, session: Session) -> None:
    project = Project(name="one")
    session.add(project)
    session.flush()
    run = Run(project_id=project.id, query="q", mode="combined", profile="fast", state="CREATED")
    session.add(run)
    session.flush()
    session.add(AgentSpecRow(run_id=run.id, payload=LAUNCH_MARKETING.model_dump(mode="json")))
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=COMMUNICATION_EVENT,
            payload={
                "message_id": "1",
                "receiver": "orchestrator",
                "message_type": "proposal",
                "payload": {"recommendation": "mine"},
            },
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_RISK.id,
            event_type=COMMUNICATION_EVENT,
            payload={
                "message_id": "2",
                "receiver": "orchestrator",
                "message_type": "critique",
                "payload": {"recommendation": "theirs"},
            },
        )
    )
    session.commit()
    mine = client.get(
        f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/communications"
    ).json()
    assert mine["summary"]["total_messages"] == 1
    assert mine["communications"][0]["sender_agent_id"] == LAUNCH_MARKETING.id
    orch = client.get(f"/v1/runs/{run.id}/agents/orchestrator/communications").json()
    assert orch["summary"]["total_messages"] == 2


def test_empty_communications(client: TestClient, session: Session) -> None:
    project = Project(name="empty")
    session.add(project)
    session.flush()
    run = Run(project_id=project.id, query="q", mode="combined", profile="fast", state="CREATED")
    session.add(run)
    session.commit()
    session.refresh(run)
    body = client.get(f"/v1/runs/{run.id}/communications").json()
    assert body["communications"] == []
    assert body["summary"]["total_messages"] == 0


def test_invalid_run_communications_404(client: TestClient) -> None:
    assert client.get(f"/v1/runs/{uuid4()}/communications").status_code == 404


def test_persist_failure_does_not_break_explore(session: Session, monkeypatch) -> None:
    from app.services.society import runtime as runtime_mod

    def boom(*_args, **_kwargs):
        raise RuntimeError("observability down")

    monkeypatch.setattr(runtime_mod, "persist_bus_messages", boom)
    spec = ProblemSpec(
        objective="launch",
        mode="combined",
        domain="product_launch",
        source_policy="project_only",
        requested_profile="fast",
    )
    project = Project(name="fail")
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="q",
        mode="combined",
        profile="fast",
        state="EXPLORING",
        snapshot_version="snap",
    )
    session.add(run)
    session.commit()
    session.refresh(run)
    agents = run_forming_society(session, run, spec)
    outputs = run_exploring(session, run, agents)
    session.commit()
    assert len(outputs) == len(agents)
    assert session.query(AgentEvent).filter_by(run_id=run.id, event_type="exploration").count()


def test_conversation_endpoint_unchanged(client: TestClient, session: Session) -> None:
    project = Project(name="conv")
    session.add(project)
    session.flush()
    run = Run(project_id=project.id, query="q", mode="combined", profile="fast", state="CREATED")
    session.add(run)
    session.flush()
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="conversation",
            payload={"text": "meeting", "round": 1},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=COMMUNICATION_EVENT,
            payload={
                "message_id": "x",
                "receiver": "orchestrator",
                "message_type": "proposal",
                "payload": {"recommendation": "bus"},
            },
        )
    )
    session.commit()
    convo = client.get(f"/v1/runs/{run.id}/conversation").json()
    assert set(convo.keys()) == {"run_id", "turns"}
    assert convo["turns"][0]["text"] == "meeting"
    comm = client.get(f"/v1/runs/{run.id}/communications").json()
    assert comm["communications"][0]["message"] == "bus"
    activity = client.get(f"/v1/runs/{run.id}/agent-activity").json()
    types = {row["event_type"] for row in activity["activities"]}
    assert "conversation" in types
    assert COMMUNICATION_EVENT not in types
