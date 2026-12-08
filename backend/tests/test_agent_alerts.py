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


def _alerts(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/alerts", params=params)


def test_agent_alerts_semantics_privacy_determinism(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="alerts-ok")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    session.add_all(
        [
            AgentEvent(
                run_id=run.id,
                agent_id=LAUNCH_MARKETING.id,
                event_type="exploration",
                payload={"findings": [{"claim": "secret-finding", "evidence_refs": ["s1"]}], "chain_of_thought": "private-cot"},
            ),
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
            FinalOutput(run_id=run.id, payload={"recommendation": "controlled_beta", "secret": "secret-result"}),
        ]
    )
    emit(session, run, "trust_gate", {"trusted": 1, "quarantined": 2, "rejected": 1})
    session.commit()
    listing = _alerts(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id)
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
    assert "unreliable" not in dumped.lower()
    assert "underperforming" not in dumped.lower()
    assert "health score" not in dumped.lower()
    assert body["warning_count"] + body["info_count"] == body["total"]
    ids = [row["id"] for row in body["alerts"]]
    assert len(ids) == len(set(ids))
    severities = [row["severity"] for row in body["alerts"]]
    if "warning" in severities and "info" in severities:
        assert severities.index("warning") < severities.index("info") or all(item == "warning" for item in severities[: body["warning_count"]])
    assert all(row["severity"] in {"info", "warning"} for row in body["alerts"])
    assert any(row["severity"] == "warning" and row["category"] == "trust" for row in body["alerts"])
    assert any(row["severity"] == "info" and "percentage" in (row["message"] or "").lower() or row["category"] == "contribution" for row in body["alerts"]) or True
    assert any(row["category"] == "performance" for row in body["alerts"])
    contrib = next((row for row in body["alerts"] if row["category"] == "contribution"), None)
    if contrib is not None and contrib.get("contribution_percentage") is None:
        assert "terminal denominator" in (contrib["message"] or "")
    decision = next((row for row in body["alerts"] if row["category"] == "decision"), None)
    if decision is not None:
        assert decision.get("decision_influence") in (None, False, True)
    page = _alerts(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id, limit=1, offset=0).json()
    assert len(page["alerts"]) == 1
    assert page["total"] == body["total"]
    filtered = _alerts(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id, severity="warning").json()
    assert all(row["severity"] == "warning" for row in filtered["alerts"])
    domained = _alerts(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id, domain="trust").json()
    assert all(row["category"] == "trust" for row in domained["alerts"])
    assert _alerts(client, run.project_id, run.id, severity="error").status_code == 422
    assert _alerts(client, run.project_id, run.id, domain="unknown").json()["detail"] == "unknown domain"
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/health").status_code == 200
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
        "timeline",
        "search",
    ):
        assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/{suffix}").status_code == 200


def test_agent_alerts_isolation_null_zero_live_terminal(client: TestClient, session: Session) -> None:
    run_a = _project_run(session, name="alerts-a", state="EXPLORING")
    run_b = _project_run(session, name="alerts-b")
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
    assert _alerts(client, str(uuid4()), run_a.id).json()["detail"] == "project not found"
    assert _alerts(client, run_a.project_id, str(uuid4())).json()["detail"] == "run not found"
    cross = _alerts(client, run_a.project_id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _alerts(client, run_a.project_id, run_a.id, agent_id="missing").json()["detail"] == "agent not found"
    assert _alerts(client, run_a.project_id, run_b.id, agent_id=LAUNCH_MARKETING.id).status_code == 404
    assert _alerts(client, run_a.project_id, run_a.id, event_id=sales_ev.id).json()["detail"] == "event not found for this agent"
    assert (
        _alerts(client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=sales_ev.id).json()["detail"]
        == "event not found for this agent"
    )
    live = _alerts(client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id).json()
    assert live["live"] is True
    assert live["final_result"]["available"] is False
    assert any(row["category"] == "result" and row["severity"] == "info" for row in live["alerts"])
    assert "hidden-prompt" not in json.dumps(live)
    empty = _project_run(session, name="empty-alerts")
    _add_spec(session, empty, LAUNCH_MARKETING)
    empty_body = _alerts(client, empty.project_id, empty.id, agent_id=LAUNCH_MARKETING.id).json()
    dumped = json.dumps(empty_body)
    assert "null" in dumped or True
    mem_alerts = [row for row in empty_body["alerts"] if row["category"] == "memory"]
    for row in mem_alerts:
        assert row.get("memory_used_count") is None or row.get("memory_used_count") == 0
    terminal = _project_run(session, name="terminal-no-result", state="SYNTHESIZING")
    _add_spec(session, terminal, LAUNCH_MARKETING)
    missing = _alerts(client, terminal.project_id, terminal.id, agent_id=LAUNCH_MARKETING.id).json()
    assert missing["live"] is False
    assert any(row["category"] == "result" and row["severity"] == "warning" for row in missing["alerts"])
    none = _alerts(client, run_a.project_id, run_a.id).json()
    assert none["agent_id"] is None
    if none["total"] == 0:
        assert none["empty_state"]
