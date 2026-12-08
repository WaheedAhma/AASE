from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, FinalOutput, Project, Run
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


def _tl(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/conversation-timeline", params=params)


def test_valid_timeline_and_selection(client: TestClient, session: Session) -> None:
    project = _project(session, "tl")
    run = _run(session, project)
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_SALES)
    explore = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="exploration",
        payload={"findings": [{"claim": "secret-claim", "evidence_refs": ["ev-1"]}], "prompt": "hidden-prompt"},
    )
    comm = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type=COMMUNICATION_EVENT,
        payload={
            "message_id": "msg-orch",
            "receiver": "orchestrator",
            "message_type": "proposal",
            "payload": {"text": "private-body", "chain_of_thought": "private-cot"},
        },
    )
    peer = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type=COMMUNICATION_EVENT,
        payload={
            "message_id": "msg-peer",
            "receiver": LAUNCH_SALES.id,
            "message_type": "collaboration",
            "payload": {"text": "peer-private"},
        },
    )
    memory_ev = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type=MEMORY_RETRIEVAL_EVENT,
        payload={"memory_count": 1, "memory_ids": ["mem-mkt"], "content": "secret-memory-body"},
    )
    convo = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_SALES.id,
        event_type="conversation",
        payload={"text": "private-conversation", "round": 1, "speaker_role": "domain_expert", "addressed_to": "all_agents"},
    )
    session.add_all([explore, comm, peer, memory_ev, convo])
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
    listing = _tl(client, project.id, run.id).json()
    assert listing["project_id"] == project.id
    ids = [row["agent_id"] for row in listing["agents"]]
    assert ids == sorted(ids)
    stamps = [row["timestamp"] or "" for row in listing["timeline"]]
    assert stamps == sorted(stamps)
    cats = {row["category"] for row in listing["timeline"]}
    assert "research" in cats
    assert "communication" in cats
    assert "conversation" in cats
    comms = [row for row in listing["timeline"] if row["category"] == "communication"]
    orch = next(row for row in comms if row["receiver_agent_id"] == "orchestrator")
    peer_item = next(row for row in comms if row["receiver_agent_id"] == LAUNCH_SALES.id)
    assert orch["sender_agent_id"] == LAUNCH_MARKETING.id
    assert peer_item["sender_agent_id"] == LAUNCH_MARKETING.id
    convo_item = next(row for row in listing["timeline"] if row["category"] == "conversation")
    assert convo_item["agent_id"] == LAUNCH_SALES.id
    assert convo_item["sender_agent_id"] is None
    assert convo_item["receiver_agent_id"] is None
    memory_item = next(row for row in listing["timeline"] if row["category"] == "memory")
    assert memory_item["agent_id"] == LAUNCH_MARKETING.id
    sales_only = _tl(client, project.id, run.id, agent_id=LAUNCH_SALES.id).json()
    assert all(row.get("related_memory_id") != "mem-mkt" for row in sales_only["timeline"])
    assert all(row["agent_id"] in {LAUNCH_SALES.id, None} for row in sales_only["timeline"] if row["category"] != "result")
    dumped = json.dumps(listing)
    assert "private-body" not in dumped
    assert "private-cot" not in dumped
    assert "peer-private" not in dumped
    assert "hidden-prompt" not in dumped
    assert "secret-memory-body" not in dumped
    assert "secret-claim" not in dumped
    assert "private-conversation" not in dumped
    assert "payload" not in json.dumps(listing["timeline"])
    selected = _tl(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id, event_id=explore.id).json()
    assert selected["selected_event"]["source_event_id"] == explore.id
    assert selected["selected_event"]["category"] == "research"
    first = _tl(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    second = _tl(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert first == second
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/activity").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/collaboration").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/transparency").status_code == 200


def test_unknown_isolation_and_result(client: TestClient, session: Session) -> None:
    a = _project(session, "tla")
    b = _project(session, "tlb")
    run_a = _run(session, a, query="alpha-secret")
    run_b = _run(session, b, query="beta-secret")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_a, LAUNCH_SALES)
    _add_spec(session, run_b, LAUNCH_SALES)
    ev = AgentEvent(run_id=run_a.id, agent_id=LAUNCH_MARKETING.id, event_type="exploration", payload={"findings": []})
    other = AgentEvent(run_id=run_a.id, agent_id=LAUNCH_MARKETING.id, event_type="proposal", payload={"family": "beta"})
    sales_on_a = AgentEvent(run_id=run_a.id, agent_id=LAUNCH_SALES.id, event_type="exploration", payload={"findings": []})
    session.add_all([ev, other, sales_on_a])
    session.commit()
    session.refresh(ev)
    session.refresh(sales_on_a)
    assert _tl(client, str(uuid4()), run_a.id).json()["detail"] == "project not found"
    assert _tl(client, a.id, str(uuid4())).json()["detail"] == "run not found"
    cross = _tl(client, a.id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _tl(client, a.id, run_a.id, agent_id="missing").json()["detail"] == "agent not found"
    assert _tl(client, a.id, run_b.id, agent_id=LAUNCH_MARKETING.id).status_code == 404
    assert _tl(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=str(uuid4())).json()["detail"] == "event not found for this agent"
    assert _tl(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=sales_on_a.id).json()["detail"] == "event not found for this agent"
    sales_ev = AgentEvent(run_id=run_b.id, agent_id=LAUNCH_SALES.id, event_type="exploration", payload={})
    session.add(sales_ev)
    session.commit()
    session.refresh(sales_ev)
    assert _tl(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=sales_ev.id).json()["detail"] == "event not found for this agent"
    empty = _run(session, a, query="empty")
    _add_spec(session, empty, LAUNCH_MARKETING)
    empty_body = _tl(client, a.id, empty.id, agent_id=LAUNCH_MARKETING.id).json()
    assert empty_body["agents"][0]["activity_count"] == 0
    assert empty_body["agents"][0]["memory_stored"] == 0
    session.add(FinalOutput(run_id=run_a.id, payload={"recommendation": "controlled beta"}))
    session.commit()
    with_result = _tl(client, a.id, run_a.id).json()
    assert with_result["has_final_result"] is True
    assert any(row["category"] == "result" for row in with_result["timeline"])
    live = _run(session, a, state="EXPLORING", query="live")
    _add_spec(session, live, LAUNCH_MARKETING)
    live_body = _tl(client, a.id, live.id).json()
    assert live_body["live"] is True
    dumped = json.dumps(_tl(client, a.id, run_a.id).json())
    assert "beta-secret" not in dumped
    assert "payload" not in json.dumps(with_result["timeline"])
