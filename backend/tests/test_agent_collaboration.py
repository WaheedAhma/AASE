from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Project, Run
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.society.presets import LAUNCH_MARKETING, LAUNCH_RISK
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _project(session: Session, name: str) -> Project:
    project = Project(name=name)
    session.add(project)
    session.commit()
    session.refresh(project)
    return project


def _run(session: Session, project: Project, *, state: str = "SYNTHESIZING", query: str = "Should we launch?") -> Run:
    run = Run(project_id=project.id, query=query, mode="combined", profile="fast", state=state)
    session.add(run)
    session.commit()
    session.refresh(run)
    return run


def _add_spec(session: Session, run: Run, spec) -> None:
    session.add(AgentSpecRow(run_id=run.id, payload=spec.model_dump(mode="json")))
    session.commit()


def _walk(obj, keys: set[str]) -> None:
    if isinstance(obj, dict):
        keys.update(str(k).lower() for k in obj)
        for value in obj.values():
            _walk(value, keys)
    elif isinstance(obj, list):
        for item in obj:
            _walk(item, keys)


def _collab(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/collaboration", params=params)


def test_valid_run_collaboration(client: TestClient, session: Session) -> None:
    project = _project(session, "collab")
    run = _run(session, project)
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    peer = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type=COMMUNICATION_EVENT,
        payload={
            "message_id": "msg-123",
            "receiver": LAUNCH_RISK.id,
            "message_type": "proposal",
            "payload": {"text": "private-body", "prompt": "hidden-prompt", "chain_of_thought": "private-cot"},
        },
    )
    orch = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_RISK.id,
        event_type=COMMUNICATION_EVENT,
        payload={
            "message_id": "msg-orch",
            "receiver": "orchestrator",
            "message_type": "note",
            "payload": {"text": "orch-body"},
        },
    )
    session.add_all([peer, orch])
    session.add(
        AgentMemory(
            project_id=project.id,
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            memory_scope="team",
            memory_type="finding",
            source_type="exploration",
            content="secret-memory-body",
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "secret-claim", "evidence_refs": ["ev-1"]}]},
        )
    )
    session.commit()
    session.refresh(peer)
    listing = _collab(client, project.id, run.id).json()
    assert listing["project_id"] == project.id
    assert listing["run"]["run_id"] == run.id
    assert listing["run"]["question"]
    ids = [row["agent_id"] for row in listing["agents"]]
    assert ids == sorted(ids)
    marketing = next(row for row in listing["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    risk = next(row for row in listing["agents"] if row["agent_id"] == LAUNCH_RISK.id)
    assert marketing["communication_sent"] == 1
    assert marketing["communication_received"] == 0
    assert marketing["communication_total"] == 1
    assert marketing["peer_count"] == 1
    assert risk["communication_sent"] == 1
    assert risk["communication_received"] == 1
    assert risk["peer_count"] == 1
    edges = {(edge["sender_agent_id"], edge["receiver_agent_id"]) for edge in listing["collaboration"]["edges"]}
    assert (LAUNCH_MARKETING.id, LAUNCH_RISK.id) in edges
    assert not any(edge["receiver_agent_id"] == "orchestrator" for edge in listing["collaboration"]["edges"])
    dumped = json.dumps(listing)
    assert "private-body" not in dumped
    assert "orch-body" not in dumped
    assert "hidden-prompt" not in dumped
    assert "private-cot" not in dumped
    assert "secret-memory-body" not in dumped
    assert "secret-claim" not in dumped
    selected_agent = _collab(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert selected_agent["selected_agent"]["agent_id"] == LAUNCH_MARKETING.id
    selected_comm = _collab(
        client,
        project.id,
        run.id,
        agent_id=LAUNCH_MARKETING.id,
        communication_id="msg-123",
        event_id=peer.id,
    ).json()
    comm = selected_comm["selected_communication"]
    assert comm["communication_id"] == "msg-123"
    assert comm["sender_agent_id"] == LAUNCH_MARKETING.id
    assert comm["receiver_agent_id"] == LAUNCH_RISK.id
    assert comm["communication_type"] == "proposal"
    assert comm["related_event_id"] == peer.id
    assert comm["source_kind"] == "messagebus"
    assert "message" not in comm
    assert "payload" not in comm
    first = _collab(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    second = _collab(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert first == second
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/activity").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/transparency").status_code == 200
    assert client.get(
        f"/v1/projects/{project.id}/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/profile"
    ).status_code == 200


def test_unknown_and_isolation(client: TestClient, session: Session) -> None:
    a = _project(session, "pa")
    b = _project(session, "pb")
    run_a = _run(session, a, query="alpha-secret")
    run_b = _run(session, b, query="beta-secret")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run_b.id,
            agent_id=LAUNCH_RISK.id,
            event_type=COMMUNICATION_EVENT,
            payload={"message_id": "foreign-msg", "receiver": "orchestrator", "message_type": "note", "payload": {"text": "other-run"}},
        )
    )
    session.commit()
    missing_project = _collab(client, str(uuid4()), run_a.id)
    assert missing_project.status_code == 404
    assert missing_project.json()["detail"] == "project not found"
    missing_run = _collab(client, a.id, str(uuid4()))
    assert missing_run.json()["detail"] == "run not found"
    cross = _collab(client, a.id, run_b.id)
    assert cross.status_code == 404
    assert cross.json()["detail"] == "run not found"
    assert "beta-secret" not in json.dumps(cross.json())
    unknown_agent = _collab(client, a.id, run_a.id, agent_id="not-an-agent")
    assert unknown_agent.json()["detail"] == "agent not found"
    other_agent = _collab(client, a.id, run_a.id, agent_id=LAUNCH_RISK.id)
    assert other_agent.json()["detail"] == "agent not found"
    unknown_comm = _collab(client, a.id, run_a.id, communication_id="missing-msg")
    assert unknown_comm.json()["detail"] == "communication not found"
    foreign_comm = _collab(client, a.id, run_a.id, communication_id="foreign-msg")
    assert foreign_comm.json()["detail"] == "communication not found"
    other_run_comm = _collab(client, b.id, run_b.id, communication_id="missing-msg")
    assert other_run_comm.json()["detail"] == "communication not found"
    dumped = json.dumps(_collab(client, a.id, run_a.id).json())
    assert "beta-secret" not in dumped
    assert "other-run" not in dumped
    run_c = _run(session, a, query="gamma-secret")
    _add_spec(session, run_c, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run_c.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=COMMUNICATION_EVENT,
            payload={"message_id": "other-run-msg", "receiver": "orchestrator", "message_type": "note", "payload": {"text": "c-body"}},
        )
    )
    session.commit()
    other_run = _collab(client, a.id, run_a.id, communication_id="other-run-msg")
    assert other_run.json()["detail"] == "communication not found"
    missing_event = _collab(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=str(uuid4()))
    assert missing_event.json()["detail"] == "event not found for this agent"


def test_orchestrator_only_and_nulls(client: TestClient, session: Session) -> None:
    project = _project(session, "orch")
    empty = _run(session, project, query="empty-run")
    _add_spec(session, empty, LAUNCH_MARKETING)
    live = _run(session, project, state="EXPLORING", query="live-secret")
    _add_spec(session, live, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=live.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=COMMUNICATION_EVENT,
            payload={"message_id": "to-orch", "receiver": "orchestrator", "message_type": "proposal", "payload": {"text": "private"}},
        )
    )
    session.commit()
    empty_body = _collab(client, project.id, empty.id).json()
    assert empty_body["live"] is False
    assert empty_body["run"]["terminal"] is True
    agent = empty_body["agents"][0]
    assert agent["communication_sent"] == 0
    assert agent["communication_received"] == 0
    assert agent["peer_count"] == 0
    assert agent["execution_count"] is None
    assert agent["contribution_percentage"] is None
    assert agent["decision_influence"] is None
    assert empty_body["collaboration"]["edges"] == []
    assert "No recorded agent-to-agent communication" in (empty_body["empty_graph"] or empty_body["collaboration"]["note"])
    live_body = _collab(client, project.id, live.id).json()
    assert live_body["live"] is True
    assert live_body["run"]["completed_at"] is None
    assert live_body["collaboration"]["edges"] == []
    marketing = live_body["agents"][0]
    assert marketing["communication_sent"] == 1
    assert marketing["peer_count"] == 0
    dumped = json.dumps(live_body)
    assert "private" not in json.dumps(live_body["communications"])
    keys: set[str] = set()
    _walk(live_body, keys)
    assert "payload" not in keys
    assert "envelope" not in keys
    assert "message" not in keys
    assert "prompt" not in keys
    assert "chain_of_thought" not in keys
    wrong_owner = _collab(client, project.id, live.id, agent_id=LAUNCH_MARKETING.id, communication_id="to-orch")
    assert wrong_owner.status_code == 200
    assert wrong_owner.json()["selected_communication"]["receiver_agent_id"] == "orchestrator"
