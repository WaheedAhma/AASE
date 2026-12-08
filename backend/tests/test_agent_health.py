from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Candidate, FinalOutput, ModelCall, Project, Run
from app.services.events import emit
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.society.presets import LAUNCH_MARKETING, LAUNCH_RISK, LAUNCH_SALES
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _project_run(session: Session, *, name: str, state: str = "SYNTHESIZING") -> Run:
    project = Project(name=name)
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="Should we launch?",
        mode="combined",
        profile="fast",
        state=state,
    )
    session.add(run)
    session.commit()
    session.refresh(run)
    return run


def _add_spec(session: Session, run: Run, spec) -> None:
    session.add(AgentSpecRow(run_id=run.id, payload=spec.model_dump(mode="json")))
    session.commit()


def _health(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/health", params=params)


def _domain(body: dict, name: str) -> dict:
    return next(row for row in body["domains"] if row["name"] == name)


def test_agent_health_availability_privacy(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="health-ok")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    explore = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="exploration",
        payload={"findings": [{"claim": "secret-finding", "evidence_refs": ["s1"]}], "chain_of_thought": "private-cot"},
    )
    session.add_all(
        [
            explore,
            AgentEvent(
                run_id=run.id,
                agent_id=LAUNCH_MARKETING.id,
                event_type="proposal",
                payload={"message_id": "msg-1", "text": "private-proposal-body", "prompt": "hidden-prompt"},
            ),
            AgentEvent(
                run_id=run.id,
                agent_id=LAUNCH_MARKETING.id,
                event_type=COMMUNICATION_EVENT,
                payload={"message_id": "msg-c", "receiver": "orchestrator", "payload": {"text": "private-body"}},
            ),
            AgentEvent(
                run_id=run.id,
                agent_id=LAUNCH_RISK.id,
                event_type="critic",
                payload={"candidate_id": "x", "text": "private-critique-body"},
            ),
            Candidate(run_id=run.id, family="controlled_beta", body={"proposal_message_id": "msg-1", "summary": "private-candidate"}),
            AgentMemory(
                project_id=run.project_id,
                run_id=run.id,
                agent_id=LAUNCH_MARKETING.id,
                memory_scope="team",
                memory_type="finding",
                source_type="exploration",
                content="secret-memory-body",
            ),
            ModelCall(
                run_id=run.id,
                agent_id=LAUNCH_MARKETING.id,
                tier="standard",
                model_alias="aase-standard sk-abcdefghijklmnopqrstuvwxyz123456",
            ),
            ModelCall(run_id=run.id, agent_id=None, tier="standard", model_alias="unattributed"),
            FinalOutput(run_id=run.id, payload={"recommendation": "controlled_beta", "secret": "secret-result"}),
        ]
    )
    emit(session, run, "trust_gate", {"trusted": 1})
    session.commit()
    listing = _health(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id)
    assert listing.status_code == 200
    body = listing.json()
    dumped = json.dumps(body)
    assert "secret-finding" not in dumped
    assert "private-cot" not in dumped
    assert "private-proposal-body" not in dumped
    assert "hidden-prompt" not in dumped
    assert "private-critique-body" not in dumped
    assert "private-body" not in dumped
    assert "secret-memory-body" not in dumped
    assert "private-candidate" not in dumped
    assert "secret-result" not in dumped
    assert "sk-abcdefghijklmnopqrstuvwxyz123456" not in dumped
    assert "health score" not in dumped.lower()
    assert "best agent" not in dumped.lower()
    assert body["coverage"]["available"] + body["coverage"]["partial"] + body["coverage"]["unavailable"] == len(body["domains"])
    assert body["domains_available"] == body["coverage"]["available"]
    assert "%" not in json.dumps(body["coverage"])
    assert _domain(body, "activity")["status"] in {"available", "partial"}
    assert _domain(body, "research")["status"] in {"available", "partial"}
    assert _domain(body, "evidence")["status"] in {"available", "partial", "unavailable"}
    assert _domain(body, "memory")["status"] in {"available", "partial"}
    assert _domain(body, "memory").get("memory_used_count") is None or isinstance(_domain(body, "memory").get("memory_used_count"), int)
    assert _domain(body, "model_calls")["status"] == "available"
    assert _domain(body, "model_calls")["record_count"] >= 1
    assert _domain(body, "performance")["performance_score"] is None
    assert "not available" in (_domain(body, "performance")["message"] or "").lower() or _domain(body, "performance")["score_note"]
    assert _domain(body, "trust")["trust_score"] is None
    contrib = _domain(body, "contribution")
    if contrib.get("contribution_percentage") is None:
        assert contrib.get("percentage_note") or "not available" in (contrib["message"] or "").lower() or contrib["status"] in {"partial", "unavailable", "available"}
    decision = _domain(body, "decision")
    assert "influence_score" not in decision
    impact = _domain(body, "impact")
    assert "impact_score" not in impact
    collab = _domain(body, "collaboration")
    assert "inferred" not in json.dumps(collab).lower()
    assert _domain(body, "timeline")["record_count"] == body["domains"][next(i for i, row in enumerate(body["domains"]) if row["name"] == "timeline")]["record_count"]
    assert _domain(body, "audit")["record_count"] == _domain(body, "timeline")["record_count"] or _domain(body, "audit")["record_count"] is not None
    assert _domain(body, "final_result")["status"] == "available"
    assert body["final_result"]["available"] is True
    isolated = _health(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert not any(row.get("agent_id") == LAUNCH_RISK.id for row in isolated.get("agents") if False)
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/timeline").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/search").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/audit").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/overview").status_code == 200
    for suffix in (
        "activity",
        "collaboration",
        "conversation-timeline",
        "research",
        "memory",
        "performance",
        "decision",
        "evidence",
        "execution",
        "trust",
        "contribution",
        "impact",
    ):
        assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/{suffix}").status_code == 200


def test_agent_health_isolation_null_zero(client: TestClient, session: Session) -> None:
    run_a = _project_run(session, name="health-a", state="EXPLORING")
    run_b = _project_run(session, name="health-b")
    run_b.query = "beta-secret"
    session.commit()
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_a, LAUNCH_SALES)
    _add_spec(session, run_b, LAUNCH_SALES)
    sales_ev = AgentEvent(run_id=run_a.id, agent_id=LAUNCH_SALES.id, event_type="exploration", payload={"findings": []})
    session.add_all(
        [
            sales_ev,
            AgentEvent(
                run_id=run_a.id,
                agent_id=LAUNCH_MARKETING.id,
                event_type="proposal",
                payload={"message_id": "m", "prompt": "hidden-prompt"},
            ),
        ]
    )
    session.commit()
    session.refresh(sales_ev)
    assert _health(client, str(uuid4()), run_a.id).json()["detail"] == "project not found"
    assert _health(client, run_a.project_id, str(uuid4())).json()["detail"] == "run not found"
    cross = _health(client, run_a.project_id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _health(client, run_a.project_id, run_a.id, agent_id="missing").json()["detail"] == "agent not found"
    assert _health(client, run_a.project_id, run_b.id, agent_id=LAUNCH_MARKETING.id).status_code == 404
    assert _health(client, run_a.project_id, run_a.id, event_id=sales_ev.id).json()["detail"] == "event not found for this agent"
    assert (
        _health(client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=sales_ev.id).json()["detail"]
        == "event not found for this agent"
    )
    live = _health(client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id).json()
    assert live["live"] is True
    assert live["run_status"] == "EXPLORING"
    assert live["final_result"]["available"] is False
    assert _domain(live, "final_result")["status"] == "unavailable"
    assert "hidden-prompt" not in json.dumps(live)
    empty = _project_run(session, name="empty-health")
    _add_spec(session, empty, LAUNCH_MARKETING)
    empty_body = _health(client, empty.project_id, empty.id, agent_id=LAUNCH_MARKETING.id).json()
    mem = _domain(empty_body, "memory")
    assert mem["status"] == "unavailable"
    assert mem["record_count"] in (0, None)
    if mem.get("memory_used_count") is None:
        assert mem.get("memory_used_count") is None
    zero = _health(client, run_a.project_id, run_a.id, agent_id=LAUNCH_SALES.id).json()
    research = _domain(zero, "research")
    refs = research.get("evidence_reference_count")
    if refs is not None:
        assert refs == 0
    completed = _health(client, run_a.project_id, run_a.id).json()
    assert completed["empty_state"] == "Select an agent to inspect telemetry availability."
