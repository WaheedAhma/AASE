from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Candidate, Claim, FinalOutput, JudgeVote, Project, Run
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.observability.execution import EXECUTION_EVENT
from app.services.observability.live import AGENT_STARTED
from app.services.society.persistent_memory import MEMORY_RETRIEVAL_EVENT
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


def test_contribution_endpoint_success(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="ok")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "Price is sensitive", "evidence_refs": ["s1"]}]},
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/agent-contribution").json()
    assert body["run_id"] == run.id
    assert body["terminal"] is True
    card = next(row for row in body["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    assert card["contribution"]["activity"]["meaningful_event_count"] == 1
    assert card["contribution"]["evidence"]["evidence_ref_count"] == 1
    assert card["observed_quality_score"] is None
    assert "Insufficient verified outcome data" in card["score_explanation"]
    assert "contribution_units" in card["formulas"]["contribution"] or "meaningful" in body["formulas"]["contribution"]


def test_one_agent_contribution_and_404s(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="one")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": []},
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/contribution").json()
    assert body["agent"]["agent_id"] == LAUNCH_MARKETING.id
    missing_run = client.get(f"/v1/runs/{uuid4()}/agent-contribution")
    assert missing_run.status_code == 404
    missing_agent = client.get(f"/v1/runs/{run.id}/agents/not-real/contribution")
    assert missing_agent.status_code == 404


def test_run_isolation_and_cross_project(client: TestClient, session: Session) -> None:
    run_a = _project_run(session, name="ca")
    run_b = _project_run(session, name="cb")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run_a.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "only-a", "evidence_refs": ["a"]}]},
        )
    )
    session.add(
        AgentEvent(
            run_id=run_b.id,
            agent_id=LAUNCH_RISK.id,
            event_type="critic",
            payload={"candidate_id": "x"},
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run_a.id}/agent-contribution").json()
    ids = {row["agent_id"] for row in body["agents"]}
    assert LAUNCH_MARKETING.id in ids
    assert LAUNCH_RISK.id not in ids
    assert body["agents"][0]["contribution"]["critiques"]["count"] == 0


def test_empty_run_and_live_percentages_null(client: TestClient, session: Session) -> None:
    empty = _project_run(session, name="empty")
    _add_spec(session, empty, LAUNCH_MARKETING)
    session.commit()
    body = client.get(f"/v1/runs/{empty.id}/agent-contribution").json()
    card = body["agents"][0]
    assert card["contribution_percentage"] is None
    assert card["observed_quality_score"] is None
    assert card["contribution_units"] == 0
    live = _project_run(session, name="live", state="EXPLORING")
    _add_spec(session, live, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=live.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "x", "evidence_refs": ["1"]}]},
        )
    )
    session.commit()
    live_body = client.get(f"/v1/runs/{live.id}/agent-contribution").json()
    assert live_body["terminal"] is False
    assert live_body["agents"][0]["contribution_percentage"] is None
    assert live_body["agents"][0]["contribution"]["activity"]["meaningful_event_count"] == 1
    assert "still being calculated" in live_body["agents"][0]["score_explanation"]


def test_percentages_normalize_and_zero_denominator(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="pct")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "a", "evidence_refs": ["s1", "s2"]}]},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="proposal",
            payload={"message_id": "m1"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_RISK.id,
            event_type="critic",
            payload={"candidate_id": "c1"},
        )
    )
    session.commit()
    first = client.get(f"/v1/runs/{run.id}/agent-contribution").json()
    second = client.get(f"/v1/runs/{run.id}/agent-contribution").json()
    assert first == second
    percents = [row["contribution_percentage"] for row in first["agents"]]
    assert None not in percents
    assert round(sum(percents), 1) == 100.0
    marketing = next(row for row in first["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    risk = next(row for row in first["agents"] if row["agent_id"] == LAUNCH_RISK.id)
    assert marketing["contribution_percentage"] > risk["contribution_percentage"]


def test_excluded_events_do_not_inflate_meaningful(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="ex")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": []},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=COMMUNICATION_EVENT,
            payload={"receiver": "orchestrator"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=EXECUTION_EVENT,
            payload={"status": "success", "duration_ms": 9},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=MEMORY_RETRIEVAL_EVENT,
            payload={"memory_count": 2},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=AGENT_STARTED,
            payload={"agent_stage": "explore"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="context_pack",
            payload={"chunks": [{"source_id": "z"}]},
        )
    )
    session.commit()
    card = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/contribution").json()["agent"]
    assert card["contribution"]["activity"]["meaningful_event_count"] == 1
    assert card["contribution"]["communication"]["sent"] == 1
    assert card["contribution"]["execution"]["runs"] == 1
    assert card["contribution"]["evidence"]["context_pack_count"] == 1


def test_quality_from_matching_ledger_claim(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="q")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={
                "findings": [
                    {"claim": "Partner-led CAC target is 40 EUR.", "evidence_refs": ["e1"]},
                    {"claim": "Unmatched finding", "evidence_refs": []},
                ]
            },
        )
    )
    session.add(
        Claim(
            run_id=run.id,
            payload={"claim": "Partner-led CAC target is 40 EUR.", "status": "supported"},
        )
    )
    session.commit()
    card = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/contribution").json()["agent"]
    assert card["observed_quality_score"] == 100.0
    assert card["contribution"]["verification"]["ledger_matched"] == 1
    assert card["contribution"]["verification"]["supported"] == 1


def test_decision_influence_requires_linked_selected_candidate(
    client: TestClient, session: Session
) -> None:
    run = _project_run(session, name="inf")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="proposal",
            payload={"message_id": "msg-1"},
        )
    )
    session.add(
        Candidate(
            run_id=run.id,
            family="controlled_beta",
            body={"proposal_message_id": "msg-1"},
            status="verify",
        )
    )
    session.add(
        FinalOutput(
            run_id=run.id,
            payload={"recommendation": "controlled_beta"},
        )
    )
    session.commit()
    card = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/contribution").json()["agent"]
    assert card["contribution"]["decision_influence"]["proven"] is True
    assert card["contribution"]["decision_influence"]["selected_candidate_count"] == 1


def test_existing_apis_unchanged(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="compat")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"recommendation": "go"},
        )
    )
    session.commit()
    activity = client.get(f"/v1/runs/{run.id}/agent-activity").json()
    comm = client.get(f"/v1/runs/{run.id}/communications").json()
    memory = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/memory").json()
    perf = client.get(f"/v1/runs/{run.id}/agent-performance").json()
    assert activity["summary"]["exploration_event_count"] == 1
    assert comm["run_id"] == run.id
    assert memory["agent_id"] == LAUNCH_MARKETING.id
    assert "contribution_percentage" not in perf["agents"][0]
    assert "observed_quality_score" not in perf["agents"][0]


def _transparency(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/contribution", params=params)


def test_contribution_transparency_privacy_units_and_existing_percentage(
    client: TestClient, session: Session
) -> None:
    run = _project_run(session, name="ct-ok")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_SALES)
    explore = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="exploration",
        payload={
            "findings": [{"claim": "secret-claim-text", "evidence_refs": ["s1"]}],
            "chain_of_thought": "private-cot",
        },
    )
    proposal = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="proposal",
        payload={"message_id": "m1", "text": "private-proposal-body"},
    )
    critic = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_SALES.id,
        event_type="critic",
        payload={"candidate_id": "c1", "text": "private-critique-body"},
    )
    pack = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="context_pack",
        payload={"chunks": [{"source_id": "src-1", "text": "retrieved-chunk-text"}]},
    )
    comm = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type=COMMUNICATION_EVENT,
        payload={"message_id": "msg-1", "receiver": "orchestrator", "payload": {"text": "private-body"}},
    )
    session.add_all([explore, proposal, critic, pack, comm])
    session.add(
        AgentMemory(
            project_id=run.project_id,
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
    session.refresh(explore)
    existing = client.get(f"/v1/runs/{run.id}/agent-contribution").json()
    existing_mkt = next(row for row in existing["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    listing = _transparency(client, run.project_id, run.id)
    assert listing.status_code == 200
    assert listing.json()["empty_state"] == "Select an agent to inspect contribution activity."
    selected = _transparency(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert selected["summary"]["units"] == existing_mkt["contribution_units"]
    assert selected["summary"]["percentage"] == existing_mkt["contribution_percentage"]
    assert selected["summary"]["units"] > 0
    assert selected["activity_inputs"]["meaningful_event_count"] == existing_mkt["contribution"]["activity"]["meaningful_event_count"]
    assert selected["activity_inputs"]["proposal_count"] == existing_mkt["contribution"]["proposals"]["count"]
    assert selected["evidence"]["evidence_reference_count"] == existing_mkt["contribution"]["evidence"]["evidence_ref_count"]
    assert selected["voting"]["votes_cast"] is None
    assert selected["verification"]["ledger_matched"] is None
    assert selected["final_result"]["available"] is True
    assert "secret-result" not in json.dumps(selected["final_result"])
    stamps = [row["timestamp"] or "" for row in selected["timeline"]]
    assert stamps == sorted(stamps)
    categories = {row["category"] for row in selected["timeline"]}
    assert "activity" in categories
    assert "proposal" in categories
    evented = _transparency(
        client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id, event_id=explore.id
    ).json()
    assert evented["selected_event"]["event_id"] == explore.id
    dumped = json.dumps(selected)
    assert "hidden-prompt" not in dumped
    assert "private-cot" not in dumped
    assert "secret-claim-text" not in dumped
    assert "retrieved-chunk-text" not in dumped
    assert "private-body" not in dumped
    assert "secret-memory-body" not in dumped
    assert "private-proposal-body" not in dumped
    assert "private-critique-body" not in dumped
    assert "secret-result" not in dumped
    sales = _transparency(client, run.project_id, run.id, agent_id=LAUNCH_SALES.id).json()
    assert sales["summary"]["units"] == next(
        row["contribution_units"] for row in existing["agents"] if row["agent_id"] == LAUNCH_SALES.id
    )
    assert all(row["event_id"] != explore.id for row in sales["timeline"] if row.get("agent_id") == LAUNCH_SALES.id)
    assert client.get(f"/v1/runs/{run.id}/agent-contribution").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/performance").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/decision").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/evidence").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/memory").status_code == 200


def test_contribution_transparency_isolation_null_zero_no_fake_rows(client: TestClient, session: Session) -> None:
    run_a = _project_run(session, name="cta", state="EXPLORING")
    run_b = _project_run(session, name="ctb")
    run_b.query = "beta-secret"
    session.commit()
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_a, LAUNCH_SALES)
    _add_spec(session, run_b, LAUNCH_SALES)
    exec_row = AgentEvent(
        run_id=run_a.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type=EXECUTION_EVENT,
        payload={"prompt": "hidden-prompt", "duration_ms": 4},
    )
    sales_ev = AgentEvent(
        run_id=run_a.id,
        agent_id=LAUNCH_SALES.id,
        event_type="exploration",
        payload={"findings": []},
    )
    session.add_all([exec_row, sales_ev])
    session.commit()
    session.refresh(exec_row)
    session.refresh(sales_ev)
    assert _transparency(client, str(uuid4()), run_a.id).json()["detail"] == "project not found"
    assert _transparency(client, run_a.project_id, str(uuid4())).json()["detail"] == "run not found"
    cross = _transparency(client, run_a.project_id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _transparency(client, run_a.project_id, run_a.id, agent_id="missing").json()["detail"] == "agent not found"
    assert _transparency(client, run_a.project_id, run_b.id, agent_id=LAUNCH_MARKETING.id).status_code == 404
    assert _transparency(client, run_a.project_id, run_a.id, event_id=exec_row.id).json()["detail"] == "event not found for this agent"
    assert _transparency(
        client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=str(uuid4())
    ).json()["detail"] == "event not found for this agent"
    assert _transparency(
        client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=sales_ev.id
    ).json()["detail"] == "event not found for this agent"
    empty = _transparency(client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id).json()
    assert empty["summary"]["units"] == 0
    assert empty["summary"]["percentage"] is None
    assert empty["summary"]["percentage_note"] == (
        "Contribution percentage is not available until the run has a terminal denominator."
    )
    assert empty["verification"]["ledger_matched"] is None
    assert empty["voting"]["votes_cast"] is None
    assert empty["empty_state"] == "No recorded contribution activity for this agent."
    assert all(row["category"] != "activity" for row in empty["timeline"])
    assert empty["final_result"]["available"] is False
    sales_body = _transparency(client, run_a.project_id, run_a.id, agent_id=LAUNCH_SALES.id).json()
    assert sales_body["summary"]["units"] == 1
    assert sales_body["verification"]["finding_count"] == 0
    assert sales_body["verification"]["ledger_matched"] is None
    voted = _project_run(session, name="voted")
    _add_spec(session, voted, LAUNCH_MARKETING)
    session.add(JudgeVote(run_id=voted.id, judge_id=LAUNCH_SALES.id, payload={"rationale": "private-vote"}))
    session.commit()
    voted_body = _transparency(client, voted.project_id, voted.id, agent_id=LAUNCH_MARKETING.id).json()
    assert voted_body["voting"]["votes_cast"] == 0
    assert "private-vote" not in json.dumps(voted_body)

