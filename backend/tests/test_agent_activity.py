from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, ModelCall, Project, Run
from app.services.observability.communications import COMMUNICATION_EVENT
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


def _walk(obj, keys: set[str]) -> None:
    if isinstance(obj, dict):
        keys.update(str(k).lower() for k in obj)
        for value in obj.values():
            _walk(value, keys)
    elif isinstance(obj, list):
        for item in obj:
            _walk(item, keys)


def _act(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/activity", params=params)


def test_valid_activity_workspace(client: TestClient, session: Session) -> None:
    project = _project(session, "activity")
    run = _run(session, project)
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "secret-claim", "evidence_refs": ["ev-1"]}], "candidate_id": "candidate-123"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=COMMUNICATION_EVENT,
            payload={"message_id": "c1", "receiver": LAUNCH_RISK.id, "message_type": "request", "payload": {"text": "private-body"}},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_RISK.id,
            event_type=COMMUNICATION_EVENT,
            payload={"message_id": "c2", "receiver": "orchestrator", "message_type": "note", "payload": {"text": "orch-body"}},
        )
    )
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
        ModelCall(
            run_id=run.id,
            tier="standard",
            model_alias="aase-standard",
            prompt_tokens=4,
            completion_tokens=2,
            latency_ms=9,
            cost_usd=0.1,
            agent_id=LAUNCH_MARKETING.id,
        )
    )
    session.commit()
    listing = _act(client, project.id, run.id).json()
    assert listing["project_id"] == project.id
    assert listing["run"]["run_id"] == run.id
    ids = [row["agent_id"] for row in listing["agents"]]
    assert ids == sorted(ids)
    assert LAUNCH_MARKETING.id in ids
    selected = _act(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert selected["selected"]["identity"]["agent_id"] == LAUNCH_MARKETING.id
    assert selected["selected"]["identity"]["role"]
    assert selected["selected"]["identity"]["viewpoint"]
    assert selected["selected"]["identity"]["responsibilities"]
    assert selected["selected"]["configuration"]["prompt_status"] == "Configured"
    assert "private" in selected["prompt_note"].lower()
    assert selected["selected"]["memory"]["stored"] >= 1
    assert selected["selected"]["memory"]["records"][0]["memory_id"]
    assert selected["selected"]["research"]
    senders = {(edge["sender_agent_id"], edge["receiver_agent_id"]) for edge in selected["collaboration"]["edges"]}
    assert (LAUNCH_MARKETING.id, LAUNCH_RISK.id) in senders
    assert not any(edge["receiver_agent_id"] == "orchestrator" for edge in selected["collaboration"]["edges"])
    assert selected["selected"]["contribution"]["units"] >= 0
    assert selected["selected"]["impact"]["findings"] >= 0
    labels = [link["label"] for link in selected["related_links"]]
    assert "Agent Profile" in labels
    dumped = json.dumps(selected)
    assert "secret-claim" not in dumped
    assert "secret-memory-body" not in dumped
    assert "private-body" not in dumped
    assert "orch-body" not in dumped
    first = _act(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    second = _act(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert first == second


def test_unknown_and_isolation(client: TestClient, session: Session) -> None:
    a = _project(session, "pa")
    b = _project(session, "pb")
    run_a = _run(session, a, query="alpha-secret")
    run_b = _run(session, b, query="beta-secret")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_RISK)
    assert _act(client, str(uuid4()), run_a.id).status_code == 404
    assert _act(client, a.id, str(uuid4())).json()["detail"] == "run not found"
    cross = _act(client, a.id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _act(client, a.id, run_a.id, agent_id=LAUNCH_RISK.id).json()["detail"] == "agent not found"
    dumped = json.dumps(_act(client, a.id, run_a.id).json())
    assert "beta-secret" not in dumped


def test_null_zero_live_event_security_and_regression(client: TestClient, session: Session) -> None:
    secret = "sk-" + ("e" * 24)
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
            payload={"findings": [{"claim": "x", "evidence_refs": ["e1"]}], "prompt": "hidden-prompt", "chain_of_thought": "private-cot"},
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
            payload={"duration_ms": 20, "status": "ok"},
        )
    )
    session.commit()
    empty_body = _act(client, project.id, empty.id, agent_id=LAUNCH_MARKETING.id).json()
    assert empty_body["live"] is False
    assert empty_body["run"]["terminal"] is True
    agent = empty_body["agents"][0]
    assert agent["model_calls"] == 0
    assert agent["execution_count"] is None
    assert agent["contribution_percentage"] is None
    assert agent["decision_influence_count"] is None
    assert empty_body["selected"]["empty_activity"]
    live_body = _act(client, project.id, live.id, agent_id=LAUNCH_MARKETING.id).json()
    assert live_body["live"] is True
    assert live_body["run"]["completed_at"] is None
    assert live_body["agents"][0]["contribution_percentage"] is None
    dumped = json.dumps(live_body)
    assert secret not in dumped
    assert "secret-memory-body" not in dumped
    assert "hidden-prompt" not in dumped
    assert "private-cot" not in dumped
    keys: set[str] = set()
    _walk(live_body, keys)
    assert "chain_of_thought" not in keys
    assert "system_prompt" not in keys
    replay = client.get(f"/v1/runs/{live.id}/agents/{LAUNCH_MARKETING.id}/replay").json()
    event_id = replay["timeline"][0]["event_id"]
    inspect = _act(client, project.id, live.id, agent_id=LAUNCH_MARKETING.id, event_id=event_id).json()
    assert inspect["selected_event"]["event_id"] == event_id
    assert _act(client, project.id, live.id, agent_id=LAUNCH_MARKETING.id, event_id=str(uuid4())).json()["detail"] == "event not found for this agent"
    assert client.get(f"/v1/projects/{project.id}/runs/{live.id}/agents/transparency").status_code == 200
    assert client.get(f"/v1/runs/{live.id}/agents/{LAUNCH_MARKETING.id}/replay").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/{live.id}/agents/{LAUNCH_MARKETING.id}/profile").status_code == 200
    assert client.get(f"/v1/runs/{live.id}/agent-activity").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/observability").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/observability/investigation").status_code == 200
