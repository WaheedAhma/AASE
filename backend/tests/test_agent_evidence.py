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


def _evidence(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/evidence", params=params)


def test_valid_evidence_workspace_and_privacy(client: TestClient, session: Session) -> None:
    project = _project(session, "evidence-ws")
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
                {"source_id": "src-pdf", "text": "pdf-private-text"},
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
    session.add(
        AgentMemory(
            project_id=project.id,
            run_id=run.id,
            agent_id=LAUNCH_SALES.id,
            memory_scope="team",
            memory_type="finding",
            source_type="exploration",
            content="sales-memory-body",
        )
    )
    session.commit()
    session.refresh(explore)
    session.refresh(pack)
    listing = _evidence(client, project.id, run.id).json()
    assert listing["empty_state"] == "Select an agent to inspect collected evidence and data."
    cards = {row["agent_id"]: row for row in listing["agents"]}
    assert cards[LAUNCH_MARKETING.id]["research_activity_count"] == 2
    assert cards[LAUNCH_SALES.id]["research_activity_count"] == 1
    selected = _evidence(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert selected["summary"]["evidence_reference_count"] == 2
    assert selected["summary"]["memory_count"] == 1
    assert {row["evidence_id"] for row in selected["evidence_references"]} == {"ev-1", "ev-2"}
    assert "ev-sales" not in json.dumps(selected["evidence_references"])
    assert any(row["source_id"] == "src-web" for row in selected["sources"])
    assert all(row.get("memory_id") for row in selected["memory_records"])
    assert all(row.get("source_type") == "exploration" for row in selected["memory_records"])
    categories = {row["category"] for row in selected["timeline"]}
    assert "research" in categories
    assert "evidence" in categories
    stamps = [row["timestamp"] or "" for row in selected["timeline"]]
    assert stamps == sorted(stamps)
    dumped = json.dumps(selected)
    assert "secret-claim" not in dumped
    assert "hidden-prompt" not in dumped
    assert "private-cot" not in dumped
    assert "secret-rec" not in dumped
    assert "retrieved-document-body" not in dumped
    assert "pdf-private-text" not in dumped
    assert "private-search-query" not in dumped
    assert "private-body" not in dumped
    assert "secret-memory-body" not in dumped
    assert "sales-memory-body" not in dumped
    evented = _evidence(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id, event_id=explore.id).json()
    assert evented["selected_event"]["event_id"] == explore.id
    sourced = _evidence(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id, source_id="src-web").json()
    assert sourced["selected_source"]["source_id"] == "src-web"
    evidenced = _evidence(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id, evidence_id="ev-1").json()
    assert evidenced["selected_evidence"]["evidence_id"] == "ev-1"
    sales = _evidence(client, project.id, run.id, agent_id=LAUNCH_SALES.id).json()
    assert all(row["evidence_id"] != "ev-1" for row in sales["evidence_references"])
    marketing_mem = {row["memory_id"] for row in selected["memory_records"]}
    sales_mem = {row["memory_id"] for row in sales["memory_records"]}
    assert marketing_mem.isdisjoint(sales_mem)
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/research").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/memory").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/decision").status_code == 200


def test_evidence_isolation_null_zero_no_fabricated_rows(client: TestClient, session: Session) -> None:
    a = _project(session, "ea")
    b = _project(session, "eb")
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
    assert _evidence(client, str(uuid4()), run_a.id).json()["detail"] == "project not found"
    assert _evidence(client, a.id, str(uuid4())).json()["detail"] == "run not found"
    cross = _evidence(client, a.id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _evidence(client, a.id, run_a.id, agent_id="missing").json()["detail"] == "agent not found"
    assert _evidence(client, a.id, run_b.id, agent_id=LAUNCH_MARKETING.id).status_code == 404
    assert _evidence(client, a.id, run_a.id, event_id=explore.id).json()["detail"] == "event not found for this agent"
    assert _evidence(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=str(uuid4())).json()["detail"] == "event not found for this agent"
    assert _evidence(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=sales_ev.id).json()["detail"] == "event not found for this agent"
    assert _evidence(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, source_id="missing-src").json()["detail"] == "source not found"
    assert _evidence(client, a.id, run_a.id, evidence_id="ev-a").json()["detail"] == "evidence not found"
    assert _evidence(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, evidence_id="missing-ev").json()["detail"] == "evidence not found"
    assert _evidence(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, evidence_id="ev-sales").json()["detail"] == "evidence not found"
    empty = _run(session, a, query="empty")
    _add_spec(session, empty, LAUNCH_MARKETING)
    empty_body = _evidence(client, a.id, empty.id, agent_id=LAUNCH_MARKETING.id).json()
    assert empty_body["summary"]["research_activity_count"] == 0
    assert empty_body["summary"]["evidence_reference_count"] is None
    assert empty_body["summary"]["source_count"] is None
    assert empty_body["research_activities"] == []
    assert empty_body["evidence_references"] == []
    assert empty_body["timeline"] == []
    assert empty_body["empty_state"] == "No recorded research activity for this agent."
    sales_empty_findings = _evidence(client, a.id, run_a.id, agent_id=LAUNCH_SALES.id).json()
    assert sales_empty_findings["summary"]["research_activity_count"] == 1
    assert sales_empty_findings["summary"]["evidence_reference_count"] == 0
    assert all(row["category"] != "evidence" for row in sales_empty_findings["timeline"])
    dumped = json.dumps(_evidence(client, a.id, run_a.id).json())
    assert "beta-secret" not in dumped
    assert "payload" not in json.dumps(empty_body["research_activities"])
    assert "content" not in json.dumps(empty_body["memory_records"])
