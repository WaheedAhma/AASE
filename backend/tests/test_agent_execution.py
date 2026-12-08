from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, FinalOutput, ModelCall, Project, Run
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


def _execution(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/execution", params=params)


def test_valid_execution_workspace_privacy_and_scope(client: TestClient, session: Session) -> None:
    project = _project(session, "exec-ws")
    run = _run(session, project)
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_SALES)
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
            "findings": [{"claim": "secret-claim", "evidence_refs": ["ev-1"]}],
            "chain_of_thought": "private-cot",
        },
    )
    pack = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="context_pack",
        payload={"chunks": [{"source_id": "src-web", "text": "retrieved-chunk-text"}]},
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
    sales_exec = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_SALES.id,
        event_type=EXECUTION_EVENT,
        payload={"kind": "exploration", "duration_ms": 9, "status": "success"},
    )
    session.add_all([exec_row, explore, pack, comm, sales_exec])
    session.add(
        ModelCall(
            run_id=run.id,
            tier="micro",
            model_alias="aase-micro",
            prompt_tokens=10,
            completion_tokens=4,
            latency_ms=50,
            cost_usd=0.01,
            agent_id=LAUNCH_MARKETING.id,
        )
    )
    session.add(
        ModelCall(
            run_id=run.id,
            tier="micro",
            model_alias="aase-micro",
            prompt_tokens=99,
            completion_tokens=9,
            agent_id=LAUNCH_SALES.id,
        )
    )
    session.add(
        ModelCall(
            run_id=run.id,
            tier="micro",
            model_alias="aase-micro",
            prompt_tokens=5,
            agent_id=None,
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
    session.add(FinalOutput(run_id=run.id, payload={"recommendation": "secret-result"}))
    session.commit()
    session.refresh(exec_row)
    listing = _execution(client, project.id, run.id)
    assert listing.status_code == 200
    body = listing.json()
    assert body["empty_state"] == "Select an agent to inspect execution activity."
    selected = _execution(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert selected["summary"]["execution_count"] == 1
    assert selected["summary"]["duration"] == 12
    assert selected["summary"]["model_call_count"] == 1
    assert len(selected["executions"]) == 1
    assert selected["executions"][0]["event_id"] == exec_row.id
    assert {row["agent_id"] for row in selected["model_calls"]} == {LAUNCH_MARKETING.id}
    assert len(selected["model_calls"]) == 1
    assert all(row["event_id"] != sales_exec.id for row in selected["executions"])
    stamps = [row["timestamp"] or "" for row in selected["timeline"]]
    assert stamps == sorted(stamps)
    categories = {row["category"] for row in selected["timeline"]}
    assert "execution" in categories
    assert selected["final_result"]["available"] is True
    assert selected["final_result"]["status"] == "Final result available"
    dumped = json.dumps(selected)
    assert "hidden-prompt" not in dumped
    assert "private-cot" not in dumped
    assert "secret-claim" not in dumped
    assert "retrieved-chunk-text" not in dumped
    assert "private-body" not in dumped
    assert "secret-memory-body" not in dumped
    assert "secret-result" not in dumped
    evented = _execution(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id, event_id=exec_row.id).json()
    assert evented["selected_event"]["event_id"] == exec_row.id
    sales = _execution(client, project.id, run.id, agent_id=LAUNCH_SALES.id).json()
    assert all(row["event_id"] != exec_row.id for row in sales["executions"])
    assert all(row["agent_id"] != LAUNCH_MARKETING.id for row in sales["model_calls"])
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/performance").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/evidence").status_code == 200


def test_execution_isolation_null_zero_no_fabricated_rows(client: TestClient, session: Session) -> None:
    a = _project(session, "exa")
    b = _project(session, "exb")
    run_a = _run(session, a, query="alpha-secret")
    run_b = _run(session, b, query="beta-secret")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_a, LAUNCH_SALES)
    _add_spec(session, run_b, LAUNCH_SALES)
    exec_row = AgentEvent(
        run_id=run_a.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type=EXECUTION_EVENT,
        payload={"duration_ms": 4, "status": "success"},
    )
    sales_ev = AgentEvent(run_id=run_a.id, agent_id=LAUNCH_SALES.id, event_type="exploration", payload={"findings": []})
    session.add_all([exec_row, sales_ev])
    session.commit()
    session.refresh(exec_row)
    session.refresh(sales_ev)
    assert _execution(client, str(uuid4()), run_a.id).json()["detail"] == "project not found"
    assert _execution(client, a.id, str(uuid4())).json()["detail"] == "run not found"
    cross = _execution(client, a.id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _execution(client, a.id, run_a.id, agent_id="missing").json()["detail"] == "agent not found"
    assert _execution(client, a.id, run_b.id, agent_id=LAUNCH_MARKETING.id).status_code == 404
    assert _execution(client, a.id, run_a.id, event_id=exec_row.id).json()["detail"] == "event not found for this agent"
    assert _execution(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=str(uuid4())).json()["detail"] == "event not found for this agent"
    assert _execution(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=sales_ev.id).json()["detail"] == "event not found for this agent"
    empty = _run(session, a, query="empty")
    _add_spec(session, empty, LAUNCH_MARKETING)
    empty_body = _execution(client, a.id, empty.id, agent_id=LAUNCH_MARKETING.id).json()
    assert empty_body["summary"]["execution_count"] is None
    assert empty_body["summary"]["duration"] is None
    assert empty_body["summary"]["model_call_count"] == 0
    assert empty_body["executions"] == []
    assert empty_body["model_calls"] == []
    assert empty_body["empty_state"] == "No recorded execution activity for this agent."
    assert empty_body["final_result"]["available"] is False
    assert "secret-result" not in json.dumps(empty_body)
    assert all(row["category"] != "execution" for row in empty_body["timeline"])
    dumped = json.dumps(_execution(client, a.id, run_a.id).json())
    assert "beta-secret" not in dumped
    sales_empty_exec = _execution(client, a.id, run_a.id, agent_id=LAUNCH_SALES.id).json()
    assert sales_empty_exec["summary"]["execution_count"] is None
    assert sales_empty_exec["summary"]["research_count"] == 1
    assert sales_empty_exec["model_calls"] == []
