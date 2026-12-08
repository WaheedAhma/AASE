from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, FinalOutput, Project, Run
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.society.presets import LAUNCH_MARKETING, LAUNCH_SALES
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


def _perf(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/performance", params=params)


def test_valid_performance_request_and_selection(client: TestClient, session: Session) -> None:
    project = _project(session, "perf")
    run = _run(session, project)
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_SALES)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="proposal",
            payload={"message_id": "p1", "text": "secret-proposal", "chain_of_thought": "private-cot", "prompt": "hidden-prompt"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_SALES.id,
            event_type="exploration",
            payload={"findings": [{"claim": "evidence-chunk-text", "evidence_refs": ["src-1"]}]},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=COMMUNICATION_EVENT,
            payload={
                "message_id": "msg-1",
                "receiver": "orchestrator",
                "payload": {"text": "private-body", "chain_of_thought": "bus-cot"},
            },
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
    session.add(FinalOutput(run_id=run.id, payload={"recommendation": "beta"}))
    session.commit()
    listing = _perf(client, project.id, run.id)
    assert listing.status_code == 200
    body = listing.json()
    assert body["empty_state"] == "Select an agent to inspect performance."
    assert body["performance_score"] is None
    assert body["overview"] is None
    assert body["final_result"]["available"] is True
    ids = [row["agent_id"] for row in body["agents"]]
    assert ids == sorted(ids)
    selected = _perf(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert selected["selected_agent"]["agent_id"] == LAUNCH_MARKETING.id
    assert selected["performance"]["agent_id"] == LAUNCH_MARKETING.id
    assert selected["contribution"]["contribution_units"] is not None
    assert selected["performance_score"] is None
    assert selected["overview"]["performance_score"] is None
    dumped = json.dumps(selected)
    assert "secret-proposal" not in dumped
    assert "private-cot" not in dumped
    assert "hidden-prompt" not in dumped
    assert "evidence-chunk-text" not in dumped
    assert "private-body" not in dumped
    assert "bus-cot" not in dumped
    assert "secret-memory-body" not in dumped
    assert "payload" not in json.dumps(selected.get("selected_event"))
    assert selected["contribution"]["contribution_percentage"] is None or isinstance(
        selected["contribution"]["contribution_percentage"], (int, float)
    )
    assert any(row["agent_id"] == LAUNCH_SALES.id for row in selected["comparison"])
    assert client.get(f"/v1/runs/{run.id}/agent-performance").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/memory").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/activity").status_code == 200


def test_isolation_null_live_and_events(client: TestClient, session: Session) -> None:
    a = _project(session, "pa")
    b = _project(session, "pb")
    run_a = _run(session, a, query="alpha-secret")
    run_b = _run(session, b, query="beta-secret")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_a, LAUNCH_SALES)
    _add_spec(session, run_b, LAUNCH_SALES)
    own = AgentEvent(run_id=run_a.id, agent_id=LAUNCH_MARKETING.id, event_type="conversation", payload={"text": "ok"})
    other = AgentEvent(run_id=run_a.id, agent_id=LAUNCH_SALES.id, event_type="conversation", payload={"text": "other"})
    session.add_all([own, other])
    session.commit()
    session.refresh(own)
    session.refresh(other)
    assert _perf(client, str(uuid4()), run_a.id).json()["detail"] == "project not found"
    assert _perf(client, a.id, str(uuid4())).json()["detail"] == "run not found"
    cross = _perf(client, a.id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _perf(client, a.id, run_a.id, agent_id="missing").json()["detail"] == "agent not found"
    sales_only = _run(session, a, query="sales-only")
    _add_spec(session, sales_only, LAUNCH_SALES)
    assert _perf(client, a.id, sales_only.id, agent_id=LAUNCH_MARKETING.id).json()["detail"] == "agent not found"
    assert _perf(client, a.id, run_a.id, event_id=own.id).json()["detail"] == "event not found"
    assert _perf(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=str(uuid4())).json()[
        "detail"
    ] == "event not found for this agent"
    assert _perf(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=other.id).json()[
        "detail"
    ] == "event not found for this agent"
    evented = _perf(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=own.id).json()
    assert evented["selected_event"]["event_id"] == own.id
    live = _run(session, a, state="EXPLORING", query="live")
    _add_spec(session, live, LAUNCH_MARKETING)
    live_body = _perf(client, a.id, live.id, agent_id=LAUNCH_MARKETING.id).json()
    assert live_body["live"] is True
    assert live_body["contribution"]["contribution_percentage"] is None
    assert live_body["percentage_note"] == (
        "Contribution percentage is not available until the run has a terminal denominator."
    )
    assert live_body["performance_score"] is None
    assert live_body["configuration"]["provider"] is None
    assert live_body["configuration"]["temperature"] is None
    done = _run(session, a, state="FAILED", query="done")
    _add_spec(session, done, LAUNCH_MARKETING)
    terminal = _perf(client, a.id, done.id).json()
    assert terminal["live"] is False
    assert terminal["run"]["terminal"] is True
    dumped = json.dumps(_perf(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id).json())
    assert "beta-secret" not in dumped
