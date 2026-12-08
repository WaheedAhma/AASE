from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, EvidenceSource, ModelCall, Project, Run, RunEvent
from app.schemas.contracts import ProblemSpec
from app.services.decision import run_exploring_decision, run_verifying_decision
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.observability.execution import EXECUTION_EVENT
from app.services.retrieval import index_trusted_chunks
from app.services.simulation import persist_scores, run_replay
from app.services.society.persistent_memory import MEMORY_RETRIEVAL_EVENT
from app.services.society.presets import LAUNCH_MARKETING, LAUNCH_SALES
from app.services.society.runtime import run_exploring, run_forming_society
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _germany() -> ProblemSpec:
    return ProblemSpec(
        objective="maximize 24-month risk-adjusted adoption of Product X in Germany",
        mode="combined",
        domain="product_launch",
        geography=["Germany"],
        constraints=["budget <= 2M EUR"],
        source_policy="project_only",
        requested_profile="fast",
    )


def _seed_runtime(session: Session, *, name: str = "runtime", query: str | None = None) -> tuple[Project, Run, ProblemSpec]:
    spec = _germany()
    project = Project(name=name)
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query=query
        or "Analyze this business problem and provide recommendations. Should we launch Product X in Germany this year?",
        mode="combined",
        profile="fast",
        state="FORMING_SOCIETY",
        snapshot_version="snap-runtime",
    )
    session.add(run)
    session.flush()
    session.add(
        EvidenceSource(
            run_id=run.id,
            uri="https://example.de/market",
            source_class="primary_official",
            trust_status="trusted",
            snapshot_version="snap-runtime",
            title="Official market note",
            content="Germany AI support TAM is documented at 12B EUR. Public list price is 19 EUR per seat.",
        )
    )
    session.commit()
    session.refresh(run)
    index_trusted_chunks(session, run)
    session.commit()
    return project, run, spec


def _dump_forbidden(body: dict) -> None:
    dumped = json.dumps(body)
    assert "chain_of_thought" not in dumped
    assert "system_prompt" not in dumped
    comm = body.get("selected_communication")
    if isinstance(comm, dict):
        assert "payload" not in comm
        assert "message" not in comm
        assert "envelope" not in comm
    for item in body.get("communications") or []:
        if isinstance(item, dict):
            assert "payload" not in item
            assert item.get("message") in (None, "Message content is private; only observable routing metadata is shown.") or "message" not in item


def test_real_multi_agent_run_creates_observability(client: TestClient, session: Session) -> None:
    project, run, spec = _seed_runtime(session)
    agents = run_forming_society(session, run, spec)
    outputs = run_exploring(session, run, agents)
    session.commit()
    session.refresh(run)
    assert run.project_id == project.id
    ids = [agent.id for agent in agents]
    assert len(ids) >= 2
    assert len(set(ids)) == len(ids)
    roles = {agent.role for agent in agents}
    assert roles
    by_id = {row["agent_id"]: row for row in outputs if row.get("agent_id")}
    assert LAUNCH_MARKETING.id in by_id
    assert LAUNCH_SALES.id in by_id
    assert by_id[LAUNCH_MARKETING.id].get("recommendation")
    assert by_id[LAUNCH_SALES.id].get("recommendation")
    assert by_id[LAUNCH_MARKETING.id]["recommendation"] != by_id[LAUNCH_SALES.id]["recommendation"]

    activity = client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/activity").json()
    listed = [row["agent_id"] for row in activity["agents"]]
    assert set(ids) <= set(listed)
    assert listed == sorted(listed)
    marketing = client.get(
        f"/v1/projects/{project.id}/runs/{run.id}/agents/activity",
        params={"agent_id": LAUNCH_MARKETING.id},
    ).json()
    risk = client.get(
        f"/v1/projects/{project.id}/runs/{run.id}/agents/activity",
        params={"agent_id": LAUNCH_SALES.id},
    ).json()
    assert marketing["selected"]["identity"]["agent_id"] == LAUNCH_MARKETING.id
    assert marketing["selected"]["identity"]["role"]
    assert risk["selected"]["identity"]["agent_id"] == LAUNCH_SALES.id
    assert marketing["selected"]["timeline"] != risk["selected"]["timeline"]
    m_ids = [row["memory_id"] for row in marketing["selected"]["memory"]["records"]]
    r_ids = [row["memory_id"] for row in risk["selected"]["memory"]["records"]]
    assert m_ids
    assert r_ids
    assert set(m_ids).isdisjoint(set(r_ids))
    dumped = json.dumps(marketing) + json.dumps(risk)
    assert "12B EUR" not in dumped
    assert marketing["selected"]["research"]
    assert any(
        (row.get("evidence_reference_count") or 0) > 0 or row.get("evidence_references")
        for row in marketing["selected"]["research"]
    )
    first = client.get(
        f"/v1/projects/{project.id}/runs/{run.id}/agents/activity",
        params={"agent_id": LAUNCH_MARKETING.id},
    ).json()
    second = client.get(
        f"/v1/projects/{project.id}/runs/{run.id}/agents/activity",
        params={"agent_id": LAUNCH_MARKETING.id},
    ).json()
    assert first == second


def test_memory_retrieval_attribution_and_isolation(client: TestClient, session: Session) -> None:
    project, run_a, spec = _seed_runtime(session, name="mem-a")
    agents_a = run_forming_society(session, run_a, spec)
    run_exploring(session, run_a, agents_a)
    session.commit()
    stored = session.query(AgentMemory).filter_by(run_id=run_a.id).all()
    assert stored
    assert all(row.project_id == project.id for row in stored)
    by_agent: dict[str, list[str]] = {}
    for row in stored:
        by_agent.setdefault(row.agent_id, []).append(row.id)
        assert row.content
    assert LAUNCH_MARKETING.id in by_agent
    assert LAUNCH_SALES.id in by_agent
    assert set(by_agent[LAUNCH_MARKETING.id]).isdisjoint(set(by_agent[LAUNCH_SALES.id]))

    run_b = Run(
        project_id=project.id,
        query=run_a.query,
        mode="combined",
        profile="fast",
        state="FORMING_SOCIETY",
        snapshot_version="snap-runtime-2",
    )
    session.add(run_b)
    session.flush()
    session.add(
        EvidenceSource(
            run_id=run_b.id,
            uri="https://example.de/market-2",
            source_class="primary_official",
            trust_status="trusted",
            snapshot_version="snap-runtime-2",
            title="Official market note",
            content="Germany AI support TAM is documented at 12B EUR.",
        )
    )
    session.commit()
    session.refresh(run_b)
    index_trusted_chunks(session, run_b)
    agents_b = run_forming_society(session, run_b, spec)
    run_exploring(session, run_b, agents_b)
    session.commit()
    retrievals = (
        session.query(AgentEvent)
        .filter_by(run_id=run_b.id, event_type=MEMORY_RETRIEVAL_EVENT)
        .all()
    )
    if retrievals:
        for event in retrievals:
            assert event.agent_id
            ids = (event.payload or {}).get("memory_ids") or []
            assert ids
            owners = {
                session.get(AgentMemory, mid).agent_id
                for mid in ids
                if session.get(AgentMemory, mid) is not None
            }
            assert owners
            assert all(
                session.get(AgentMemory, mid).project_id == project.id
                for mid in ids
                if session.get(AgentMemory, mid) is not None
            )
            assert "content" not in (event.payload or {})
    activity = client.get(
        f"/v1/projects/{project.id}/runs/{run_b.id}/agents/activity",
        params={"agent_id": LAUNCH_MARKETING.id},
    ).json()
    dumped = json.dumps(activity)
    for row in stored:
        assert row.content not in dumped


def test_messagebus_orchestrator_vs_peer_and_collaboration(client: TestClient, session: Session) -> None:
    project, run, spec = _seed_runtime(session, name="bus")
    agents = run_forming_society(session, run, spec)
    run_exploring(session, run, agents)
    session.commit()
    agent_ids = {agent.id for agent in agents}
    comms = (
        session.query(AgentEvent)
        .filter_by(run_id=run.id, event_type=COMMUNICATION_EVENT)
        .all()
    )
    assert comms
    receivers = {(row.payload or {}).get("receiver") for row in comms}
    senders = {row.agent_id for row in comms}
    assert senders <= agent_ids
    assert "orchestrator" in receivers
    peer = [
        row
        for row in comms
        if (row.payload or {}).get("receiver") in agent_ids
        and (row.payload or {}).get("receiver") != row.agent_id
    ]
    body = client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/collaboration").json()
    dumped = json.dumps(body)
    assert "recommendation" not in dumped or body["communication_note"]
    for item in body["communications"]:
        assert "payload" not in item
        assert "message" not in item
        assert item.get("sender_agent_id")
        assert item.get("communication_id")
        assert item.get("source_kind") == "messagebus"
    if not peer:
        assert body["collaboration"]["edges"] == []
        assert "No recorded agent-to-agent communication" in (body["empty_graph"] or body["collaboration"]["note"] or "")
    else:
        edges = {(e["sender_agent_id"], e["receiver_agent_id"]) for e in body["collaboration"]["edges"]}
        assert not any(receiver == "orchestrator" for _, receiver in edges)
    discussion = client.get(f"/v1/runs/{run.id}/discussion")
    assert discussion.status_code == 200
    convo = client.get(f"/v1/runs/{run.id}/conversation").json()
    assert convo["turns"]
    assert any(turn.get("addressed_to") == "all_agents" for turn in convo["turns"] if turn.get("kind") != "consensus")


def test_model_call_execution_contribution_impact_and_result(client: TestClient, session: Session) -> None:
    project, run, spec = _seed_runtime(session, name="result")
    agents = run_forming_society(session, run, spec)
    run_exploring(session, run, agents)
    session.commit()
    calls = session.query(ModelCall).filter_by(run_id=run.id).all()
    for call in calls:
        assert call.run_id == run.id
        if call.agent_id:
            assert call.agent_id in {agent.id for agent in agents} or call.agent_id == "launch-orchestrator"
    executions = session.query(AgentEvent).filter_by(run_id=run.id, event_type=EXECUTION_EVENT).all()
    assert executions
    assert {row.agent_id for row in executions} <= {agent.id for agent in agents}
    activity = client.get(
        f"/v1/projects/{project.id}/runs/{run.id}/agents/activity",
        params={"agent_id": LAUNCH_MARKETING.id},
    ).json()
    card = next(row for row in activity["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    if not calls:
        assert card["model_calls"] == 0
    assert card["execution_count"] is None or card["execution_count"] >= 0
    contrib = client.get(f"/v1/runs/{run.id}/agent-contribution").json()
    impact = client.get(f"/v1/runs/{run.id}/agent-impact").json()
    assert contrib["agents"]
    assert impact["agents"]
    m_contrib = next(row for row in contrib["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    assert "contribution_units" in m_contrib
    assert "intelligence score" not in json.dumps(contrib).lower()
    run_exploring_decision(session, run, spec)
    run_verifying_decision(session, run)
    run_replay(session, run)
    persist_scores(session, run, spec)
    session.commit()
    result = client.get(f"/v1/runs/{run.id}/result")
    assert result.status_code == 200
    pack = result.json()
    assert pack.get("recommendation")
    labels = [link["label"] for link in activity["related_links"]]
    assert "Final Run Result" in labels
    live_events = session.query(RunEvent).filter_by(run_id=run.id).all()
    assert live_events
    with client.stream("GET", f"/v1/runs/{run.id}/events?once=1") as stream:
        chunks = "".join(stream.iter_text())
    assert run.id in chunks
    assert "sk-" not in chunks


def test_pdf_source_and_project_isolation(client: TestClient, session: Session) -> None:
    project_id = client.post("/v1/projects", json={"name": "pdf-runtime"}).json()["id"]
    uploaded = client.post(
        f"/v1/projects/{project_id}/sources",
        files={"file": ("brief.pdf", b"%PDF-1.1 Market demand is seasonal %%EOF", "application/pdf")},
        data={"source_class": "user_structured_facts"},
    )
    assert uploaded.status_code == 201, uploaded.text
    source = uploaded.json()
    assert source.get("id") or source.get("source_id") or source.get("filename") or uploaded.status_code == 201
    other = client.post("/v1/projects", json={"name": "other-runtime"}).json()
    other_id = other["id"]
    project, run, spec = _seed_runtime(session, name="iso-a")
    agents = run_forming_society(session, run, spec)
    run_exploring(session, run, agents)
    session.commit()
    missing = client.get(f"/v1/projects/{other_id}/runs/{run.id}/agents/activity")
    assert missing.status_code == 404
    assert missing.json()["detail"] == "run not found"
    collab = client.get(f"/v1/projects/{other_id}/runs/{run.id}/agents/collaboration")
    assert collab.status_code == 404
    trans = client.get(f"/v1/projects/{other_id}/runs/{run.id}/agents/transparency")
    assert trans.status_code == 404
    profile = client.get(
        f"/v1/projects/{other_id}/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/profile"
    )
    assert profile.status_code == 404
    invest = client.get(
        f"/v1/projects/{other_id}/observability/investigation",
        params={"run_id": run.id},
    )
    assert invest.status_code == 404
    replay = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/replay")
    assert replay.status_code == 200
    dumped = json.dumps(replay.json())
    assert "chain_of_thought" not in dumped
    activity = client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/activity").json()
    _dump_forbidden(activity)
    collab_ok = client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/collaboration").json()
    _dump_forbidden(collab_ok)
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/transparency").status_code == 200
    assert client.get(
        f"/v1/projects/{project.id}/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/profile"
    ).status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-activity").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/communications").status_code == 200
    assert client.get(f"/v1/runs/{uuid4()}/agents/{LAUNCH_MARKETING.id}/replay").status_code == 404
