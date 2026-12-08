from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, ModelCall, Project, ProjectSource, Run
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


def _tr(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/transparency", params=params)


def test_valid_agent_transparency(client: TestClient, session: Session) -> None:
    project = _project(session, "t")
    run = _run(session, project)
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "secret-claim", "evidence_refs": ["ev-1"]}]},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=COMMUNICATION_EVENT,
            payload={"message_id": "c1", "receiver": LAUNCH_RISK.id, "message_type": "note", "payload": {"text": "private-body"}},
        )
    )
    session.add(
        AgentMemory(
            project_id=project.id,
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            memory_scope="team",
            memory_type="finding",
            content="secret-memory-body",
        )
    )
    session.commit()
    body = _tr(client, project.id, run.id).json()
    assert body["project_id"] == project.id
    assert body["run"]["run_id"] == run.id
    assert body["run"]["question"] == "Should we launch?"
    ids = [row["agent_id"] for row in body["agents"]]
    assert ids == sorted(ids)
    assert LAUNCH_MARKETING.id in ids
    assert body["selected"] is None
    edges = body["communication_graph"]["edges"]
    assert any(edge["from"] == LAUNCH_MARKETING.id and edge["to"] == LAUNCH_RISK.id for edge in edges)
    one = _tr(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    selected = one["selected"]
    assert selected["identity"]["agent_id"] == LAUNCH_MARKETING.id
    assert selected["identity"]["role"]
    assert selected["identity"]["viewpoint"]
    assert selected["configuration"]["prompt_status"] == "Configured"
    assert "private" in selected["configuration"]["prompt_note"].lower()
    assert selected["memory"]["stored"] == 1
    assert selected["collected"]
    assert selected["collected"][0]["evidence_references"] == ["ev-1"]
    assert "secret-claim" not in json.dumps(one)
    assert "secret-memory-body" not in json.dumps(one)
    assert "private-body" not in json.dumps(one)
    assert selected["communications"]["sent"] >= 1
    assert any(item["receiver"] == LAUNCH_RISK.id for item in selected["communications"]["items"])
    first = _tr(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    second = _tr(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert first == second


def test_unknown_and_isolation(client: TestClient, session: Session) -> None:
    a = _project(session, "pa")
    b = _project(session, "pb")
    run_a = _run(session, a, query="alpha-secret")
    run_b = _run(session, b, query="beta-secret")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_RISK)
    event_b = AgentEvent(run_id=run_b.id, agent_id=LAUNCH_RISK.id, event_type="conversation", payload={})
    session.add(event_b)
    session.commit()
    session.refresh(event_b)
    assert _tr(client, str(uuid4()), run_a.id).status_code == 404
    assert _tr(client, a.id, str(uuid4())).json()["detail"] == "run not found"
    cross = _tr(client, a.id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _tr(client, a.id, run_a.id, agent_id=LAUNCH_RISK.id).json()["detail"] == "agent not found"
    assert _tr(client, a.id, run_a.id, event_id=event_b.id).json()["detail"] == "event not found for this agent"
    dumped = json.dumps(_tr(client, a.id, run_a.id).json())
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
    session.add(
        ProjectSource(
            project_id=project.id,
            filename="brief.pdf",
            content_type="application/pdf",
            source_class="uploaded_document",
            size_bytes=12,
        )
    )
    session.commit()
    empty_body = _tr(client, project.id, empty.id).json()
    empty_row = next(row for row in empty_body["comparison"] if row["agent_id"] == LAUNCH_MARKETING.id)
    assert empty_row["model_calls"] == 0
    assert empty_row["execution_count"] is None
    assert empty_row["contribution_percentage"] is None
    assert empty_body["live"] is False
    assert empty_body["run"]["terminal"] is True
    live_body = _tr(client, project.id, live.id, agent_id=LAUNCH_MARKETING.id).json()
    assert live_body["live"] is True
    selected = live_body["selected"]
    assert selected["contribution"]["percentage"] is None
    assert selected["performance"]["model_calls"] == 1
    assert selected["memory"]["used"] == 1
    dumped = json.dumps(live_body)
    assert secret not in dumped
    assert "secret-memory-body" not in dumped
    assert "hidden-prompt" not in dumped
    assert "private-cot" not in dumped
    keys: set[str] = set()
    _walk(live_body, keys)
    assert "chain_of_thought" not in keys
    assert "system_prompt" not in keys
    assert live_body["user_input"]["documents"][0]["filename"] == "brief.pdf"
    replay = client.get(f"/v1/runs/{live.id}/agents/{LAUNCH_MARKETING.id}/replay").json()
    event_id = replay["timeline"][0]["event_id"]
    inspect = _tr(client, project.id, live.id, agent_id=LAUNCH_MARKETING.id, event_id=event_id).json()
    assert inspect["selected_event"]["event_id"] == event_id
    assert _tr(client, project.id, live.id, agent_id=LAUNCH_MARKETING.id, event_id=str(uuid4())).json()[
        "detail"
    ] == "event not found for this agent"
    assert client.get(f"/v1/projects/{project.id}/observability").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/observability/investigation").status_code == 200
    assert client.get(f"/v1/runs/{live.id}/agent-comparison").status_code == 200
    assert client.get(f"/v1/runs/{live.id}/agent-contribution").status_code == 200
    assert client.get(f"/v1/runs/{live.id}/agent-impact").status_code == 200
    assert client.get(f"/v1/runs/{live.id}/communications").status_code == 200
    assert client.get(f"/v1/runs/{live.id}/agents/{LAUNCH_MARKETING.id}/replay").status_code == 200


def test_no_agent_to_agent_communication(client: TestClient, session: Session) -> None:
    project = _project(session, "none")
    run = _run(session, project)
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=COMMUNICATION_EVENT,
            payload={"message_id": "c2", "receiver": "orchestrator", "message_type": "note"},
        )
    )
    session.commit()
    body = _tr(client, project.id, run.id).json()
    assert body["communication_graph"]["edges"] == []
