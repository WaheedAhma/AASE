from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Candidate, FinalOutput, Project, Run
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


def _overview(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/overview", params=params)


def test_overview_summaries_privacy_and_existing_builders(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="ov-ok")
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
    proposal = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="proposal",
        payload={"message_id": "msg-1", "text": "private-proposal-body"},
    )
    comm = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type=COMMUNICATION_EVENT,
        payload={"message_id": "msg-c", "receiver": "orchestrator", "payload": {"text": "private-body"}},
    )
    session.add_all(
        [
            explore,
            proposal,
            comm,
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
            FinalOutput(run_id=run.id, payload={"recommendation": "controlled_beta", "secret": "secret-result"}),
        ]
    )
    session.commit()
    session.refresh(explore)
    listing = _overview(client, run.project_id, run.id)
    assert listing.status_code == 200
    assert listing.json()["empty_state"] == "Select an agent to inspect the observability overview."
    selected = _overview(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert selected["agent"]["agent_id"] == LAUNCH_MARKETING.id
    assert selected["agent"]["role"]
    assert selected["activity"]["activity_count"] not in (None,)
    assert selected["research"]["research_activity_count"] is not None
    assert selected["evidence"]["evidence_reference_count"] is not None
    assert selected["memory"]["memory_stored_count"] == 1
    assert selected["memory"]["memory_used_count"] is None
    assert selected["execution"] is not None
    assert selected["performance"]["performance_score"] is None
    assert selected["performance"]["score_note"] == "Performance score: Not available for this run"
    assert selected["trust"]["trust_score"] is None
    assert selected["trust"]["score_note"] == "Trust score: Not available for this run"
    contrib = client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/contribution", params={"agent_id": LAUNCH_MARKETING.id}).json()
    assert selected["contribution"]["contribution_units"] == contrib["summary"]["units"]
    assert selected["contribution"]["contribution_percentage"] == contrib["summary"]["percentage"]
    impact = client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/impact", params={"agent_id": LAUNCH_MARKETING.id}).json()
    assert selected["impact"]["findings_count"] == impact["observable_impact"]["findings_count"]
    assert selected["impact"]["decision_influence"] == impact["decision_influence"]["decision_influence"]
    assert selected["decision"]["decision_influence"] is True
    assert selected["collaboration"]["orchestrator_communication_count"] >= 1
    assert selected["final_result"]["available"] is True
    assert "secret-result" not in json.dumps(selected["final_result"])
    stamps = [row["timestamp"] or "" for row in selected["timeline"]]
    assert stamps == sorted(stamps)
    dumped = json.dumps(selected)
    assert "secret-finding" not in dumped
    assert "private-cot" not in dumped
    assert "private-proposal-body" not in dumped
    assert "private-critique-body" not in dumped
    assert "private-body" not in dumped
    assert "secret-memory-body" not in dumped
    assert "private-candidate" not in dumped
    assert "caused the decision" not in dumped.lower()
    assert "best agent" not in dumped.lower()
    assert "impact_score" not in dumped
    assert "trust_score" in dumped
    hrefs = [item["href"] for item in selected["navigation"]]
    assert any("/agents/activity" in href for href in hrefs)
    assert any("/agents/impact" in href for href in hrefs)
    evented = _overview(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id, event_id=explore.id).json()
    assert evented["selected_event"]["event_id"] == explore.id
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/impact").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/contribution").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/trust").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/decision").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-activity").status_code == 200


def test_overview_isolation_null_zero_live(client: TestClient, session: Session) -> None:
    run_a = _project_run(session, name="ova", state="EXPLORING")
    run_b = _project_run(session, name="ovb")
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
    assert _overview(client, str(uuid4()), run_a.id).json()["detail"] == "project not found"
    assert _overview(client, run_a.project_id, str(uuid4())).json()["detail"] == "run not found"
    cross = _overview(client, run_a.project_id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _overview(client, run_a.project_id, run_a.id, agent_id="missing").json()["detail"] == "agent not found"
    assert _overview(client, run_a.project_id, run_b.id, agent_id=LAUNCH_MARKETING.id).status_code == 404
    assert _overview(client, run_a.project_id, run_a.id, event_id=sales_ev.id).json()["detail"] == "event not found for this agent"
    assert _overview(
        client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=sales_ev.id
    ).json()["detail"] == "event not found for this agent"
    live = _overview(client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id).json()
    assert live["live"] is True
    assert live["decision"]["decision_influence"] is None
    assert live["decision"]["decision_influence_label"] == "Not available for this run"
    assert live["performance"]["performance_score"] is None
    assert live["trust"]["trust_score"] is None
    assert live["contribution"]["contribution_percentage"] is None
    assert "hidden-prompt" not in json.dumps(live)
    empty = _project_run(session, name="empty-ov")
    _add_spec(session, empty, LAUNCH_MARKETING)
    empty_body = _overview(client, empty.project_id, empty.id, agent_id=LAUNCH_MARKETING.id).json()
    assert empty_body["activity"]["activity_count"] == 0
    assert empty_body["impact"]["findings_count"] == 0
    assert empty_body["impact"]["proposal_count"] == 0
    assert empty_body["memory"]["memory_stored_count"] == 0
    assert empty_body["memory"]["memory_used_count"] is None
    assert empty_body["final_result"]["available"] is False
    assert empty_body["empty_state"] == "No recorded observability activity for this agent."
