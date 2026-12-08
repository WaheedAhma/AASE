from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Candidate, ModelCall, Project, Run
from app.services.observability.execution import EXECUTION_EVENT
from app.services.society.persistent_memory import MEMORY_RETRIEVAL_EVENT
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


def _event(session: Session, run: Run, *, agent_id: str, event_type: str, payload: dict | None = None) -> AgentEvent:
    row = AgentEvent(run_id=run.id, agent_id=agent_id, event_type=event_type, payload=payload or {})
    session.add(row)
    session.commit()
    session.refresh(row)
    return row


def _walk(obj, keys: set[str]) -> None:
    if isinstance(obj, dict):
        keys.update(str(k).lower() for k in obj)
        for value in obj.values():
            _walk(value, keys)
    elif isinstance(obj, list):
        for item in obj:
            _walk(item, keys)


def _inv(client: TestClient, project_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/observability/investigation", params=params)


def test_project_run_agent_event_investigation(client: TestClient, session: Session) -> None:
    project = _project(session, "invest")
    run = _run(session, project)
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    conversation = _event(session, run, agent_id=LAUNCH_MARKETING.id, event_type="conversation", payload={"round": 1})
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type="exploration",
        payload={"findings": [{"claim": "x", "evidence_refs": ["ev-1"]}]},
    )
    session.commit()
    project_body = _inv(client, project.id).json()
    assert project_body["level"] == "project"
    assert project_body["project"]["project_id"] == project.id
    assert project_body["project"]["run_count"] == 1
    assert project_body["project"]["selected_run_id"] is None
    assert any(row["run_id"] == run.id for row in project_body["runs"])
    assert project_body["timeline"] == []
    run_body = _inv(client, project.id, run_id=run.id).json()
    assert run_body["level"] == "run"
    assert run_body["run"]["run_id"] == run.id
    assert run_body["run"]["question"] == "Should we launch?"
    assert run_body["project"]["selected_run_id"] == run.id
    ids = [row["agent_id"] for row in run_body["agents"]]
    assert ids == sorted(ids)
    assert LAUNCH_MARKETING.id in ids
    assert any(link["label"] == "View Run Analytics" for link in run_body["related_links"])
    agent_body = _inv(client, project.id, run_id=run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert agent_body["level"] == "agent"
    assert agent_body["agent"]["agent_id"] == LAUNCH_MARKETING.id
    assert agent_body["agent"]["role"]
    assert "viewpoint" in agent_body["agent"]
    assert any(item["type"] == "conversation" for item in agent_body["timeline"])
    again = _inv(client, project.id, run_id=run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert agent_body["timeline"] == again["timeline"]
    event_body = _inv(
        client,
        project.id,
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_id=conversation.id,
    ).json()
    assert event_body["level"] == "event"
    assert event_body["event"]["event_id"] == conversation.id
    assert event_body["event"]["type"] == "conversation"
    assert event_body["related"]["discussion"] is True
    assert event_body["project"]["selected_event_id"] == conversation.id
    assert len(event_body["timeline"]) >= 2
    assert any(link["label"] == "View Discussion" for link in event_body["related_links"])
    assert any(link["label"] == "View Agent Replay" for link in event_body["related_links"])
    first = _inv(client, project.id, run_id=run.id).json()
    second = _inv(client, project.id, run_id=run.id).json()
    assert first == second


def test_unknown_and_isolation(client: TestClient, session: Session) -> None:
    a = _project(session, "pa")
    b = _project(session, "pb")
    run_a = _run(session, a, query="alpha-secret")
    run_b = _run(session, b, query="beta-secret")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_RISK)
    event_b = _event(session, run_b, agent_id=LAUNCH_RISK.id, event_type="conversation")
    session.commit()
    assert _inv(client, str(uuid4())).status_code == 404
    assert _inv(client, a.id, run_id=str(uuid4())).json()["detail"] == "run not found"
    cross = _inv(client, a.id, run_id=run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _inv(client, a.id, agent_id=LAUNCH_MARKETING.id).json()["detail"] == "run not found"
    assert _inv(client, a.id, run_id=run_a.id, agent_id=LAUNCH_RISK.id).json()["detail"] == "agent not found for this run"
    assert (
        _inv(client, a.id, run_id=run_a.id, event_id=event_b.id).json()["detail"] == "event not found for this agent"
    )
    assert (
        _inv(client, a.id, run_id=run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=str(uuid4())).json()["detail"]
        == "event not found for this agent"
    )
    assert (
        _inv(client, a.id, run_id=run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=event_b.id).json()["detail"]
        == "event not found for this agent"
    )
    dumped = json.dumps(_inv(client, a.id).json())
    assert "beta-secret" not in dumped
    assert run_b.id not in dumped


def test_null_zero_live_redaction_and_regression(client: TestClient, session: Session) -> None:
    secret = "sk-" + ("d" * 24)
    project = _project(session, "sec")
    live = _run(session, project, state="EXPLORING", query=f"token {secret}")
    _add_spec(session, live, LAUNCH_MARKETING)
    empty = _run(session, project, query="empty-run")
    _add_spec(session, empty, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=live.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "x", "evidence_refs": ["e1"]}], "prompt": "hidden-prompt"},
        )
    )
    session.add(
        AgentEvent(
            run_id=live.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=MEMORY_RETRIEVAL_EVENT,
            payload={"memory_count": 1, "memory_ids": ["m1"], "content": "secret-memory-body"},
        )
    )
    session.add(
        AgentEvent(
            run_id=live.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=EXECUTION_EVENT,
            payload={"duration_ms": 20, "status": "ok", "chain_of_thought": "private-cot"},
        )
    )
    session.add(
        AgentEvent(
            run_id=live.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="proposal",
            payload={"message_id": "msg-live"},
        )
    )
    session.add(Candidate(run_id=live.id, family="controlled_beta", body={"proposal_message_id": "msg-live"}))
    session.add(
        AgentMemory(
            project_id=project.id,
            run_id=live.id,
            agent_id=LAUNCH_MARKETING.id,
            memory_scope="team",
            memory_type="finding",
            content="secret-memory-body",
        )
    )
    session.add(
        ModelCall(
            run_id=live.id,
            tier="micro",
            model_alias="aase-micro",
            prompt_tokens=4,
            completion_tokens=2,
            latency_ms=9,
            cost_usd=0.1,
            agent_id=LAUNCH_MARKETING.id,
        )
    )
    session.commit()
    empty_body = _inv(client, project.id, run_id=empty.id).json()
    empty_row = empty_body["run"]
    assert empty_row["model_calls"] == 0
    assert empty_row["model_tokens"] is None
    assert empty_row["execution_count"] is None
    assert empty_row["evidence_refs"] is None
    live_agent = _inv(client, project.id, run_id=live.id, agent_id=LAUNCH_MARKETING.id).json()
    assert live_agent["live"] is True
    assert live_agent["run"]["live"] is True
    assert live_agent["agent"]["contribution_percentage"] is None
    assert live_agent["agent"]["decision_influence"] is None
    replay = client.get(f"/v1/runs/{live.id}/agents/{LAUNCH_MARKETING.id}/replay").json()
    memory_event = next(item for item in replay["timeline"] if item["type"] == "memory_retrieval")
    inspect = _inv(
        client,
        project.id,
        run_id=live.id,
        agent_id=LAUNCH_MARKETING.id,
        event_id=memory_event["event_id"],
    ).json()
    dumped = json.dumps(inspect)
    assert secret not in dumped
    assert "secret-memory-body" not in dumped
    assert "hidden-prompt" not in dumped
    assert "private-cot" not in dumped
    keys: set[str] = set()
    _walk(inspect, keys)
    assert "chain_of_thought" not in keys
    assert "system_prompt" not in keys
    assert inspect["event"]["metadata"].get("content") is None
    assert inspect["event"]["metadata"].get("prompt") is None
    assert inspect["related"]["memory"] == ["m1"]
    memory_link = next((link for link in inspect["related_links"] if link["label"] == "View Memory"), None)
    assert memory_link is not None
    fake_labels = {link["label"] for link in inspect["related_links"]}
    assert "View Discussion" not in fake_labels
    terminal = _inv(client, project.id, run_id=empty.id).json()
    assert terminal["live"] is False
    assert terminal["run"]["terminal"] is True
    assert client.get(f"/v1/projects/{project.id}/observability").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/observability/drilldown").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/analytics").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/history").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/agents/history").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/agents/observatory").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/agents/trends").status_code == 200
    other = _run(session, project, query="b")
    _add_spec(session, other, LAUNCH_MARKETING)
    session.commit()
    assert client.get(f"/v1/runs/{live.id}/compare/{other.id}").status_code == 200
    assert client.get(f"/v1/runs/{live.id}/analytics").status_code == 200
    assert client.get(f"/v1/runs/{live.id}/agent-comparison").status_code == 200
    assert client.get(f"/v1/runs/{live.id}/discussion").status_code == 200
    assert client.get(f"/v1/runs/{live.id}/agents/{LAUNCH_MARKETING.id}/replay").status_code == 200
    assert client.get(f"/v1/runs/{live.id}/agents/{LAUNCH_MARKETING.id}/trace").status_code == 200
    assert client.get(f"/v1/runs/{live.id}/agent-performance").status_code == 200
    assert client.get(f"/v1/runs/{live.id}/agent-contribution").status_code == 200
    assert client.get(f"/v1/runs/{live.id}/agent-impact").status_code == 200


def test_related_links_only_when_ids_exist(client: TestClient, session: Session) -> None:
    project = _project(session, "links")
    run = _run(session, project, state="COMPLETED")
    _add_spec(session, run, LAUNCH_MARKETING)
    conversation = _event(session, run, agent_id=LAUNCH_MARKETING.id, event_type="conversation")
    session.commit()
    body = _inv(
        client,
        project.id,
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_id=conversation.id,
    ).json()
    labels = [link["label"] for link in body["related_links"]]
    assert "View Evidence" not in labels
    assert "View Candidates" not in labels
    assert "View Communications" not in labels
    assert "View Discussion" in labels
