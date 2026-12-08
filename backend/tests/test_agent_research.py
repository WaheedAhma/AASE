from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Project, Run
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


def _research(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/research", params=params)


def test_valid_research_selection_and_privacy(client: TestClient, session: Session) -> None:
    project = _project(session, "research")
    run = _run(session, project)
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_SALES)
    explore = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="exploration",
        payload={
            "findings": [{"claim": "secret-claim", "evidence_refs": ["ev-1", "ev-2"]}],
            "prompt": "hidden-prompt",
            "chain_of_thought": "private-cot",
            "recommendation": "secret-rec",
        },
    )
    pack = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="context_pack",
        payload={
            "chunks": [
                {"source_id": "src-web", "text": "retrieved-document-body"},
                {"source_id": "src-web", "text": "another-chunk"},
            ],
            "query": "private-search-query",
        },
    )
    comm = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type=COMMUNICATION_EVENT,
        payload={
            "message_id": "msg-1",
            "receiver": "orchestrator",
            "message_type": "proposal",
            "payload": {"text": "private-body"},
        },
    )
    sales_explore = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_SALES.id,
        event_type="exploration",
        payload={"findings": [{"claim": "sales-secret", "evidence_refs": ["ev-sales"]}]},
    )
    session.add_all([explore, pack, comm, sales_explore])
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
    session.commit()
    session.refresh(explore)
    session.refresh(pack)
    listing = _research(client, project.id, run.id).json()
    assert listing["empty_state"] == "Select an agent to inspect research activity."
    cards = {row["agent_id"]: row for row in listing["agents"]}
    assert cards[LAUNCH_MARKETING.id]["research_activity_count"] == 2
    assert cards[LAUNCH_SALES.id]["research_activity_count"] == 1
    selected = _research(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    stamps = [row["timestamp"] or "" for row in selected["research_activities"]]
    assert stamps == sorted(stamps)
    types = {row["event_type"] for row in selected["research_activities"]}
    assert types == {"exploration", "context_pack"}
    assert selected["summary"]["evidence_reference_count"] == 2
    assert {row["evidence_id"] for row in selected["evidence_references"]} == {"ev-1", "ev-2"}
    assert "ev-sales" not in json.dumps(selected["evidence_references"])
    assert any(row["source_id"] == "src-web" for row in selected["sources"])
    assert selected["communication_relationships"] == []
    assert selected["memory_relationships"]
    assert all(row.get("source_type") == "exploration" for row in selected["memory_relationships"])
    dumped = json.dumps(selected)
    assert "secret-claim" not in dumped
    assert "hidden-prompt" not in dumped
    assert "private-cot" not in dumped
    assert "secret-rec" not in dumped
    assert "retrieved-document-body" not in dumped
    assert "private-search-query" not in dumped
    assert "private-body" not in dumped
    assert "secret-memory-body" not in dumped
    evented = _research(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id, event_id=explore.id).json()
    assert evented["selected_event"]["event_id"] == explore.id
    sourced = _research(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id, source_id="src-web").json()
    assert sourced["selected_source"]["source_id"] == "src-web"
    empty_agent = _research(client, project.id, run.id, agent_id=LAUNCH_SALES.id).json()
    assert all(row["evidence_id"] != "ev-1" for row in empty_agent["evidence_references"])
    first = _research(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    second = _research(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert first == second
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/activity").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/conversation-timeline").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/transparency").status_code == 200


def test_unknown_isolation_null_zero_no_fabricated_research(client: TestClient, session: Session) -> None:
    a = _project(session, "ra")
    b = _project(session, "rb")
    run_a = _run(session, a, query="alpha-secret")
    run_b = _run(session, b, query="beta-secret")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_a, LAUNCH_SALES)
    _add_spec(session, run_b, LAUNCH_SALES)
    explore = AgentEvent(
        run_id=run_a.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="exploration",
        payload={"findings": [{"evidence_refs": ["ev-a"]}]},
    )
    sales_ev = AgentEvent(run_id=run_a.id, agent_id=LAUNCH_SALES.id, event_type="exploration", payload={"findings": []})
    session.add_all([explore, sales_ev])
    session.commit()
    session.refresh(explore)
    session.refresh(sales_ev)
    assert _research(client, str(uuid4()), run_a.id).json()["detail"] == "project not found"
    assert _research(client, a.id, str(uuid4())).json()["detail"] == "run not found"
    cross = _research(client, a.id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _research(client, a.id, run_a.id, agent_id="missing").json()["detail"] == "agent not found"
    assert _research(client, a.id, run_b.id, agent_id=LAUNCH_MARKETING.id).status_code == 404
    assert _research(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=str(uuid4())).json()["detail"] == "event not found for this agent"
    assert _research(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=sales_ev.id).json()["detail"] == "event not found for this agent"
    assert _research(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, source_id="missing-src").json()["detail"] == "source not found"
    empty = _run(session, a, query="empty")
    _add_spec(session, empty, LAUNCH_MARKETING)
    empty_body = _research(client, a.id, empty.id, agent_id=LAUNCH_MARKETING.id).json()
    assert empty_body["summary"]["research_activity_count"] == 0
    assert empty_body["summary"]["evidence_reference_count"] is None
    assert empty_body["research_activities"] == []
    assert empty_body["evidence_references"] == []
    assert empty_body["empty_state"] == "No recorded research activity for this agent."
    assert empty_body["agents"][0]["memory_stored"] == 0
    sales_empty_findings = _research(client, a.id, run_a.id, agent_id=LAUNCH_SALES.id).json()
    assert sales_empty_findings["summary"]["research_activity_count"] == 1
    assert sales_empty_findings["summary"]["evidence_reference_count"] == 0
    dumped = json.dumps(_research(client, a.id, run_a.id).json())
    assert "beta-secret" not in dumped
    assert "payload" not in json.dumps(empty_body["research_activities"])
