from __future__ import annotations

import json
from uuid import uuid4

from app.models import (
    AgentEvent,
    AgentMemory,
    AgentSpecRow,
    Claim,
    EvidenceSource,
    FinalOutput,
    Project,
    Run,
)
from app.services.events import emit
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.observability.execution import EXECUTION_EVENT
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


def _trust(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/trust", params=params)


def test_valid_trust_workspace_privacy_and_scope(client: TestClient, session: Session) -> None:
    project = _project(session, "trust-ws")
    run = _run(session, project)
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_SALES)
    own_source = EvidenceSource(
        id="src-mkt",
        run_id=run.id,
        uri="https://secret.example/doc",
        source_class="web",
        trust_status="trusted",
        content="private-chunk-text",
        title="hidden-title",
    )
    other_source = EvidenceSource(
        id="src-sales",
        run_id=run.id,
        uri="https://secret.example/sales",
        source_class="web",
        trust_status="quarantined",
        content="sales-chunk-text",
    )
    exec_row = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type=EXECUTION_EVENT,
        payload={"kind": "exploration", "duration_ms": 12, "status": "success", "prompt": "hidden-prompt"},
    )
    explore = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="exploration",
        payload={
            "findings": [{"claim": "secret-claim-text", "evidence_refs": ["ev-1"]}],
            "chain_of_thought": "private-cot",
        },
    )
    proposal = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="proposal",
        payload={"message_id": "m1", "text": "private-proposal"},
    )
    pack = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="context_pack",
        payload={"chunks": [{"source_id": "src-mkt", "text": "retrieved-chunk-text"}]},
    )
    sales_pack = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_SALES.id,
        event_type="context_pack",
        payload={"chunks": [{"source_id": "src-sales", "text": "sales-retrieved-text"}]},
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
    session.add_all([own_source, other_source, exec_row, explore, proposal, pack, sales_pack, comm])
    session.add(Claim(run_id=run.id, payload={"claim": "secret-claim-text", "status": "supported"}))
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
    session.add(FinalOutput(run_id=run.id, payload={"recommendation": "secret-result"}))
    emit(
        session,
        run,
        "trust_gate",
        {"trusted": 0, "quarantined": 1, "rejected": 0, "deduplicated": 0, "snapshot_version": "snap-1"},
    )
    session.commit()
    session.refresh(exec_row)
    listing = _trust(client, project.id, run.id)
    assert listing.status_code == 200
    body = listing.json()
    assert body["empty_state"] == "Select an agent to inspect trust and reliability activity."
    assert body["summary"] is None
    selected = _trust(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert selected["summary"]["trust_score"] is None
    assert selected["summary"]["trust_status"] is None
    assert selected["summary"]["reliability_status"] is None
    assert selected["summary"]["validation_count"] is None
    assert selected["summary"]["verification_count"] == 1
    assert selected["summary"]["supported"] == 1
    assert selected["summary"]["contradicted"] == 0
    assert selected["summary"]["referenced_source_count"] == 1
    assert selected["run_trust_gate"]["scope"] == "run"
    assert selected["run_trust_gate"]["available"] is True
    assert selected["run_trust_gate"]["trusted"] == 0
    assert selected["run_trust_gate"]["rejected"] == 0
    assert selected["run_trust_gate"]["quarantined"] == 1
    assert {row["source_id"] for row in selected["referenced_sources"]} == {"src-mkt"}
    assert selected["referenced_sources"][0]["trust_status"] == "trusted"
    assert all(row["source_id"] != "src-sales" for row in selected["referenced_sources"])
    stamps = [row["timestamp"] or "" for row in selected["timeline"]]
    assert stamps == sorted(stamps)
    categories = {row["category"] for row in selected["timeline"]}
    assert "execution" in categories
    assert "decision" in categories
    assert "trust" in categories
    assert "research" not in categories
    trust_rows = [row for row in selected["timeline"] if row["event_type"] == "trust_gate"]
    assert trust_rows and trust_rows[0]["scope"] == "run"
    assert trust_rows[0]["agent_id"] is None
    assert selected["final_result"]["available"] is True
    assert selected["final_result"]["status"] == "Final result available"
    assert "secret-result" not in json.dumps(selected["final_result"])
    dumped = json.dumps(selected)
    assert "hidden-prompt" not in dumped
    assert "private-cot" not in dumped
    assert "secret-claim-text" not in dumped
    assert "retrieved-chunk-text" not in dumped
    assert "private-body" not in dumped
    assert "secret-memory-body" not in dumped
    assert "private-chunk-text" not in dumped
    assert "https://secret.example/doc" not in dumped
    assert "hidden-title" not in dumped
    assert "private-proposal" not in dumped
    assert "secret-result" not in dumped
    evented = _trust(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id, event_id=exec_row.id).json()
    assert evented["selected_event"]["event_id"] == exec_row.id
    sales = _trust(client, project.id, run.id, agent_id=LAUNCH_SALES.id).json()
    assert {row["source_id"] for row in sales["referenced_sources"]} == {"src-sales"}
    assert all(row["source_id"] != "src-mkt" for row in sales["referenced_sources"])
    assert sales["summary"]["trust_score"] is None
    assert sales["verification"]["ledger_matched"] is None
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/performance").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/execution").status_code == 200


def test_trust_isolation_null_zero_no_fabricated_score(client: TestClient, session: Session) -> None:
    a = _project(session, "ta")
    b = _project(session, "tb")
    run_a = _run(session, a, query="alpha-secret")
    run_b = _run(session, b, query="beta-secret")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_a, LAUNCH_SALES)
    _add_spec(session, run_b, LAUNCH_SALES)
    foreign = EvidenceSource(
        id="src-foreign",
        run_id=run_b.id,
        content="foreign-chunk",
        trust_status="trusted",
        uri="https://other.example/x",
    )
    session.add(foreign)
    exec_row = AgentEvent(
        run_id=run_a.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type=EXECUTION_EVENT,
        payload={"duration_ms": 4, "status": "success"},
    )
    sales_ev = AgentEvent(run_id=run_a.id, agent_id=LAUNCH_SALES.id, event_type="exploration", payload={"findings": []})
    session.add_all([exec_row, sales_ev])
    emit(
        session,
        run_b,
        "trust_gate",
        {"trusted": 9, "quarantined": 9, "rejected": 9, "deduplicated": 9},
    )
    session.commit()
    session.refresh(exec_row)
    session.refresh(sales_ev)
    assert _trust(client, str(uuid4()), run_a.id).json()["detail"] == "project not found"
    assert _trust(client, a.id, str(uuid4())).json()["detail"] == "run not found"
    cross = _trust(client, a.id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _trust(client, a.id, run_a.id, agent_id="missing").json()["detail"] == "agent not found"
    assert _trust(client, a.id, run_b.id, agent_id=LAUNCH_MARKETING.id).status_code == 404
    assert _trust(client, a.id, run_a.id, event_id=exec_row.id).json()["detail"] == "event not found for this agent"
    assert _trust(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=str(uuid4())).json()["detail"] == "event not found for this agent"
    assert _trust(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=sales_ev.id).json()["detail"] == "event not found for this agent"
    empty = _run(session, a, query="empty")
    _add_spec(session, empty, LAUNCH_MARKETING)
    empty_body = _trust(client, a.id, empty.id, agent_id=LAUNCH_MARKETING.id).json()
    assert empty_body["summary"]["trust_score"] is None
    assert empty_body["summary"]["trust_status"] is None
    assert empty_body["summary"]["reliability_status"] is None
    assert empty_body["summary"]["verification_count"] is None
    assert empty_body["summary"]["validation_count"] is None
    assert empty_body["summary"]["referenced_source_count"] is None
    assert empty_body["run_trust_gate"]["available"] is False
    assert empty_body["run_trust_gate"]["trusted"] is None
    assert empty_body["verification"]["ledger_matched"] is None
    assert empty_body["referenced_sources"] == []
    assert empty_body["validations"] == []
    assert empty_body["empty_state"] == "No recorded trust activity for this agent."
    assert empty_body["final_result"]["available"] is False
    assert "secret-result" not in json.dumps(empty_body)
    dumped = json.dumps(_trust(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id).json())
    assert "beta-secret" not in dumped
    assert "foreign-chunk" not in dumped
    run_a_gate = _trust(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id).json()["run_trust_gate"]
    assert run_a_gate["available"] is False
    assert run_a_gate["trusted"] is None
    assert run_a_gate["quarantined"] is None
    sales_empty = _trust(client, a.id, run_a.id, agent_id=LAUNCH_SALES.id).json()
    assert sales_empty["summary"]["trust_score"] is None
    assert sales_empty["verification"]["finding_count"] == 0
    assert sales_empty["verification"]["ledger_matched"] is None
    pack_only = _run(session, a, query="pack-only")
    _add_spec(session, pack_only, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=pack_only.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="context_pack",
            payload={"chunks": [{"source_id": "src-foreign", "text": "should-not-leak"}]},
        )
    )
    session.commit()
    pack_body = _trust(client, a.id, pack_only.id, agent_id=LAUNCH_MARKETING.id).json()
    assert pack_body["referenced_sources"] == []
    assert pack_body["summary"]["referenced_source_count"] == 0
    assert "should-not-leak" not in json.dumps(pack_body)
    assert "foreign-chunk" not in json.dumps(pack_body)
