from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Candidate, FinalOutput, ModelCall, Project, Run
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


def _detail(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/detail", params=params)


def _walk(obj, keys: set[str]) -> None:
    if isinstance(obj, dict):
        keys.update(str(k).lower() for k in obj)
        for value in obj.values():
            _walk(value, keys)
    elif isinstance(obj, list):
        for item in obj:
            _walk(item, keys)


def test_agent_detail_composition_privacy_and_timeline(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="detail-ok")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    explore = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="exploration",
        payload={
            "findings": [{"claim": "secret-finding", "evidence_refs": ["s1"]}],
            "chain_of_thought": "private-cot",
        },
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
            Candidate(
                run_id=run.id,
                family="controlled_beta",
                body={"proposal_message_id": "msg-1", "summary": "private-candidate"},
            ),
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
    session.commit()
    session.refresh(explore)

    missing_agent = _detail(client, run.project_id, run.id)
    assert missing_agent.status_code == 404
    assert missing_agent.json()["detail"] == "agent not found"

    body = _detail(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert body["project_id"] == run.project_id
    assert body["run_id"] == run.id
    assert body["agent"]["id"] == LAUNCH_MARKETING.id
    assert body["agent"]["role"]
    assert body["activity"]["event_count"] not in (None,)
    assert body["activity"]["research_count"] is not None
    assert body["activity"]["communication_count"] is not None
    assert body["activity"]["proposal_count"] is not None
    assert body["execution"]["model_call_count"] is not None
    assert body["research"]["research_activity_count"] is not None
    assert body["evidence"]["evidence_reference_count"] is not None
    assert body["memory"]["stored_count"] == 1
    assert body["memory"]["memory_used_count"] is None
    assert body["performance"]["performance_score"] is None
    assert body["trust"]["trust_score"] is None
    contrib = client.get(
        f"/v1/projects/{run.project_id}/runs/{run.id}/agents/contribution",
        params={"agent_id": LAUNCH_MARKETING.id},
    ).json()
    assert body["contribution"]["contribution_units"] == contrib["summary"]["units"]
    assert body["contribution"]["contribution_percentage"] == contrib["summary"]["percentage"]
    impact = client.get(
        f"/v1/projects/{run.project_id}/runs/{run.id}/agents/impact",
        params={"agent_id": LAUNCH_MARKETING.id},
    ).json()
    assert body["impact"]["findings_count"] == impact["observable_impact"]["findings_count"]
    assert body["decision"]["proposal_count"] is not None
    assert body["collaboration"]["orchestrator_communication_count"] >= 1
    assert body["health"]["domains_available"] + body["health"]["domains_partial"] + body["health"]["domains_unavailable"] > 0
    assert body["alerts"]["info_count"] is not None
    assert body["alerts"]["warning_count"] is not None
    timeline = client.get(
        f"/v1/projects/{run.project_id}/runs/{run.id}/agents/timeline",
        params={"agent_id": LAUNCH_MARKETING.id},
    ).json()
    assert [row.get("id") or row.get("event_id") for row in body["timeline"]] == [
        row.get("id") or row.get("event_id") for row in timeline["timeline"]
    ]
    ordered = [(row.get("timestamp") or "", str(row.get("id") or row.get("event_id") or "")) for row in body["timeline"]]
    assert ordered == sorted(ordered)
    assert body["final_result"]["available"] is True
    assert body["final_result"]["status"] == "Final result available"
    assert set(body["final_result"].keys()) <= {"available", "status", "href", "note"}
    assert "secret-result" not in json.dumps(body["final_result"])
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
    assert "caused the decision" not in dumped.lower()
    assert "best agent" not in dumped.lower()
    assert "health score" not in dumped.lower()
    assert "quality score" not in dumped.lower()
    keys: set[str] = set()
    _walk(body, keys)
    assert "health_score" not in keys
    assert "quality_score" not in keys
    assert "reliability_score" not in keys
    hrefs = [item["href"] for item in body["navigation"]]
    assert any("/agents/activity" in href for href in hrefs)
    assert any("/agents/health" in href for href in hrefs)
    assert any("/agents/alerts" in href for href in hrefs)
    evented = _detail(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id, event_id=explore.id).json()
    assert evented["selected_event"]["event_id"] == explore.id
    paged = _detail(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id, limit=1, offset=0).json()
    assert paged["limit"] == 1
    assert len(paged["timeline"]) <= 1
    second = _detail(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id, limit=1, offset=1).json()
    if paged["timeline"] and second["timeline"]:
        assert (paged["timeline"][0].get("id") or paged["timeline"][0].get("event_id")) != (
            second["timeline"][0].get("id") or second["timeline"][0].get("event_id")
        )
    ranged = _detail(
        client,
        run.project_id,
        run.id,
        agent_id=LAUNCH_MARKETING.id,
        **{"from": "2099-01-01T00:00:00+00:00", "to": "2099-01-02T00:00:00+00:00"},
    ).json()
    assert ranged["timeline"] == []


def test_agent_detail_isolation_null_zero_live(client: TestClient, session: Session) -> None:
    run_a = _project_run(session, name="deta", state="EXPLORING")
    run_b = _project_run(session, name="detb")
    run_b.query = "beta-secret"
    session.commit()
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_a, LAUNCH_SALES)
    _add_spec(session, run_b, LAUNCH_SALES)
    sales_ev = AgentEvent(run_id=run_a.id, agent_id=LAUNCH_SALES.id, event_type="exploration", payload={"findings": []})
    mkt_ev = AgentEvent(
        run_id=run_a.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="proposal",
        payload={"message_id": "m", "prompt": "hidden-prompt"},
    )
    session.add_all([sales_ev, mkt_ev])
    session.commit()
    session.refresh(sales_ev)
    assert _detail(client, str(uuid4()), run_a.id, agent_id=LAUNCH_MARKETING.id).json()["detail"] == "project not found"
    assert _detail(client, run_a.project_id, str(uuid4()), agent_id=LAUNCH_MARKETING.id).json()["detail"] == "run not found"
    cross = _detail(client, run_a.project_id, run_b.id, agent_id=LAUNCH_MARKETING.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _detail(client, run_a.project_id, run_a.id, agent_id="missing").json()["detail"] == "agent not found"
    assert _detail(client, run_a.project_id, run_b.id, agent_id=LAUNCH_MARKETING.id).status_code == 404
    assert _detail(client, run_a.project_id, run_a.id, event_id=sales_ev.id).json()["detail"] == "event not found for this agent"
    assert (
        _detail(client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=sales_ev.id).json()["detail"]
        == "event not found for this agent"
    )
    live = _detail(client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id).json()
    assert live["live"] is True
    assert live["final_result"]["available"] is False
    assert live["final_result"]["status"] == "Final result is not available yet."
    assert live["live_note"] == "The run is still in progress. Agent observability data may change."
    assert "hidden-prompt" not in json.dumps(live)
    empty = _project_run(session, name="empty-detail")
    _add_spec(session, empty, LAUNCH_MARKETING)
    empty_body = _detail(client, empty.project_id, empty.id, agent_id=LAUNCH_MARKETING.id).json()
    assert empty_body["memory"]["memory_used_count"] is None
    assert empty_body["performance"]["performance_score"] is None
    assert empty_body["trust"]["trust_score"] is None
    assert empty_body["contribution"]["contribution_percentage"] is None
    if empty_body["activity"]["event_count"] is not None:
        assert empty_body["activity"]["event_count"] == 0
    assert empty_body["final_result"]["available"] is False
    assert "secret-result" not in json.dumps(empty_body)
