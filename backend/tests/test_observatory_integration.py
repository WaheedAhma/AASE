from __future__ import annotations

import json

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Project, Run
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.society.presets import LAUNCH_MARKETING, LAUNCH_RISK
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _project(session: Session) -> Project:
    project = Project(name="e2e")
    session.add(project)
    session.commit()
    session.refresh(project)
    return project


def _run(session: Session, project: Project) -> Run:
    run = Run(project_id=project.id, query="Analyze the uploaded market research.", mode="combined", profile="fast", state="SYNTHESIZING")
    session.add(run)
    session.commit()
    session.refresh(run)
    return run


def test_memory_and_communication_isolation(client: TestClient, session: Session) -> None:
    project = _project(session)
    run = _run(session, project)
    session.add(AgentSpecRow(run_id=run.id, payload=LAUNCH_MARKETING.model_dump(mode="json")))
    session.add(AgentSpecRow(run_id=run.id, payload=LAUNCH_RISK.model_dump(mode="json")))
    session.add(
        AgentMemory(
            project_id=project.id,
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            memory_scope="agent",
            memory_type="finding",
            source_type="exploration",
            content="marketing-secret-body",
        )
    )
    session.add(
        AgentMemory(
            project_id=project.id,
            run_id=run.id,
            agent_id=LAUNCH_RISK.id,
            memory_scope="agent",
            memory_type="finding",
            source_type="analysis",
            content="risk-secret-body",
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=COMMUNICATION_EVENT,
            payload={"message_id": "peer-1", "receiver": LAUNCH_RISK.id, "message_type": "request", "payload": {"text": "peer-private"}},
        )
    )
    session.commit()
    marketing = client.get(
        f"/v1/projects/{project.id}/runs/{run.id}/agents/activity",
        params={"agent_id": LAUNCH_MARKETING.id},
    ).json()
    risk = client.get(
        f"/v1/projects/{project.id}/runs/{run.id}/agents/activity",
        params={"agent_id": LAUNCH_RISK.id},
    ).json()
    marketing_ids = [row["memory_id"] for row in marketing["selected"]["memory"]["records"]]
    risk_ids = [row["memory_id"] for row in risk["selected"]["memory"]["records"]]
    assert marketing_ids
    assert risk_ids
    assert set(marketing_ids).isdisjoint(set(risk_ids))
    dumped_m = json.dumps(marketing)
    dumped_r = json.dumps(risk)
    assert "marketing-secret-body" not in dumped_m
    assert "risk-secret-body" not in dumped_r
    assert "peer-private" not in dumped_m
    senders = {(edge["sender_agent_id"], edge["receiver_agent_id"]) for edge in marketing["collaboration"]["edges"]}
    assert (LAUNCH_MARKETING.id, LAUNCH_RISK.id) in senders
    labels = [link["label"] for link in marketing["related_links"]]
    assert "Final Run Result" in labels
    assert marketing["empty_agents"] == "No participating agents recorded for this run."
    assert marketing["empty_memory"] == "No recorded memory activity for this agent."
    assert marketing["empty_research"] == "No recorded research activity for this agent."
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/transparency").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/profile").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-activity").status_code == 200
