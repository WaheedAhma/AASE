from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Project, Run
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.society.persistent_memory import MEMORY_RETRIEVAL_EVENT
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


def _mem(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/memory", params=params)


def test_valid_memory_isolation_and_privacy(client: TestClient, session: Session) -> None:
    project = _project(session, "mem")
    run = _run(session, project)
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_SALES)
    mkt = AgentMemory(
        project_id=project.id,
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        memory_scope="team",
        memory_type="finding",
        source_type="exploration",
        content="secret-memory-body",
        source_id="src-explore",
    )
    sales = AgentMemory(
        project_id=project.id,
        run_id=run.id,
        agent_id=LAUNCH_SALES.id,
        memory_scope="team",
        memory_type="finding",
        source_type="exploration",
        content="sales-secret-body",
    )
    comm = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type=COMMUNICATION_EVENT,
        payload={
            "message_id": "msg-1",
            "receiver": "orchestrator",
            "message_type": "proposal",
            "payload": {"text": "private-body", "chain_of_thought": "private-cot", "prompt": "hidden-prompt"},
        },
    )
    session.add_all([mkt, sales, comm])
    session.commit()
    session.refresh(mkt)
    retrieve = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type=MEMORY_RETRIEVAL_EVENT,
        payload={"memory_count": 1, "memory_ids": [mkt.id], "query": "private-retrieval-query", "content": "retrieved-text"},
    )
    session.add(retrieve)
    session.commit()
    session.refresh(retrieve)
    listing = _mem(client, project.id, run.id).json()
    assert listing["project_id"] == project.id
    ids = [row["agent_id"] for row in listing["agents"]]
    assert ids == sorted(ids)
    selected = _mem(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    mem_ids = [row["memory_id"] for row in selected["records"]]
    assert mkt.id in mem_ids
    assert sales.id not in mem_ids
    assert selected["records"][0]["agent_id"] == LAUNCH_MARKETING.id
    stamps = [row["timestamp"] or "" for row in selected["records"]]
    assert stamps == sorted(stamps)
    assert selected["retrievals"]
    assert selected["retrievals"][0]["event_id"] == retrieve.id
    dumped = json.dumps(selected)
    assert "secret-memory-body" not in dumped
    assert "sales-secret-body" not in dumped
    assert "private-retrieval-query" not in dumped
    assert "retrieved-text" not in dumped
    assert "private-body" not in dumped
    assert "private-cot" not in dumped
    assert "hidden-prompt" not in dumped
    picked = _mem(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id, memory_id=mkt.id).json()
    assert picked["selected_memory"]["memory_id"] == mkt.id
    evented = _mem(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id, event_id=retrieve.id).json()
    assert evented["selected_event"]["event_id"] == retrieve.id
    sales_only = _mem(client, project.id, run.id, agent_id=LAUNCH_SALES.id).json()
    assert all(row["memory_id"] != mkt.id for row in sales_only["records"])
    first = _mem(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    second = _mem(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert first == second
    live = _run(session, project, state="EXPLORING", query="live")
    _add_spec(session, live, LAUNCH_MARKETING)
    assert _mem(client, project.id, live.id).json()["live"] is True
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/activity").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/research").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/transparency").status_code == 200


def test_unknown_isolation_null_zero(client: TestClient, session: Session) -> None:
    a = _project(session, "ma")
    b = _project(session, "mb")
    run_a = _run(session, a, query="alpha-secret")
    run_b = _run(session, b, query="beta-secret")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_a, LAUNCH_SALES)
    _add_spec(session, run_b, LAUNCH_SALES)
    mem_a = AgentMemory(
        project_id=a.id,
        run_id=run_a.id,
        agent_id=LAUNCH_MARKETING.id,
        memory_scope="team",
        memory_type="finding",
        source_type="exploration",
        content="alpha-body",
    )
    mem_sales = AgentMemory(
        project_id=a.id,
        run_id=run_a.id,
        agent_id=LAUNCH_SALES.id,
        memory_scope="team",
        memory_type="finding",
        source_type="exploration",
        content="sales-body",
    )
    mem_b = AgentMemory(
        project_id=b.id,
        run_id=run_b.id,
        agent_id=LAUNCH_SALES.id,
        memory_scope="team",
        memory_type="finding",
        source_type="exploration",
        content="beta-body",
    )
    other_ev = AgentEvent(run_id=run_a.id, agent_id=LAUNCH_SALES.id, event_type="exploration", payload={"findings": []})
    session.add_all([mem_a, mem_sales, mem_b, other_ev])
    session.commit()
    session.refresh(mem_a)
    session.refresh(mem_sales)
    session.refresh(mem_b)
    session.refresh(other_ev)
    assert _mem(client, str(uuid4()), run_a.id).json()["detail"] == "project not found"
    assert _mem(client, a.id, str(uuid4())).json()["detail"] == "run not found"
    cross = _mem(client, a.id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _mem(client, a.id, run_a.id, agent_id="missing").json()["detail"] == "agent not found"
    assert _mem(client, a.id, run_b.id, agent_id=LAUNCH_MARKETING.id).status_code == 404
    sales_only_run = _run(session, a, query="sales-only")
    _add_spec(session, sales_only_run, LAUNCH_SALES)
    assert _mem(client, a.id, sales_only_run.id, agent_id=LAUNCH_MARKETING.id).json()["detail"] == "agent not found"
    other_run = _run(session, a, query="other-run")
    _add_spec(session, other_run, LAUNCH_MARKETING)
    mem_other_run = AgentMemory(
        project_id=a.id,
        run_id=other_run.id,
        agent_id=LAUNCH_MARKETING.id,
        memory_scope="team",
        memory_type="finding",
        source_type="exploration",
        content="other-run-body",
    )
    session.add(mem_other_run)
    session.commit()
    session.refresh(mem_other_run)
    assert _mem(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, memory_id=mem_other_run.id).json()["detail"] == "memory not found"
    assert _mem(client, a.id, run_a.id, event_id=other_ev.id).json()["detail"] == "event not found"
    assert _mem(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, memory_id=str(uuid4())).json()["detail"] == "memory not found"
    assert _mem(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, memory_id=mem_sales.id).json()["detail"] == "memory not found"
    assert _mem(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, memory_id=mem_b.id).json()["detail"] == "memory not found"
    assert _mem(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=str(uuid4())).json()["detail"] == "event not found for this agent"
    assert _mem(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=other_ev.id).json()["detail"] == "event not found for this agent"
    empty = _run(session, a, query="empty")
    _add_spec(session, empty, LAUNCH_MARKETING)
    empty_body = _mem(client, a.id, empty.id, agent_id=LAUNCH_MARKETING.id).json()
    assert empty_body["summary"]["memory_record_count"] == 0
    assert empty_body["agents"][0]["memory_count"] == 0
    assert empty_body["summary"]["memory_used_count"] is None
    assert empty_body["empty_state"] == "No recorded memory activity for this agent."
    done = _run(session, a, state="FAILED", query="done")
    _add_spec(session, done, LAUNCH_MARKETING)
    terminal = _mem(client, a.id, done.id).json()
    assert terminal["live"] is False
    assert terminal["run"]["state"] == "FAILED"
    dumped = json.dumps(_mem(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id).json())
    assert "beta-secret" not in dumped
    assert "alpha-body" not in dumped
    assert "payload" not in json.dumps(empty_body["records"])
