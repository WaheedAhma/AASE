from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Candidate, FinalOutput, JudgeVote, Project, Run
from app.services.observability.communications import COMMUNICATION_EVENT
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


def _dec(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/decision", params=params)


def test_valid_decision_participation_and_privacy(client: TestClient, session: Session) -> None:
    project = _project(session, "dec")
    run = _run(session, project)
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_SALES)
    cand = Candidate(
        run_id=run.id,
        family="beta",
        status="proposed",
        body={"proposal_message_id": "msg-p1", "summary": "private-candidate-reasoning"},
    )
    session.add(cand)
    session.commit()
    session.refresh(cand)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="proposal",
            payload={"message_id": "msg-p1", "text": "secret-proposal", "chain_of_thought": "private-cot", "prompt": "hidden-prompt"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_SALES.id,
            event_type="critic",
            payload={"candidate_id": cand.id, "defects": ["private-defect-text"], "text": "secret-critique"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=COMMUNICATION_EVENT,
            payload={"message_id": "bus-1", "payload": {"text": "private-body", "chain_of_thought": "bus-cot"}},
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
    session.add(JudgeVote(run_id=run.id, judge_id=LAUNCH_MARKETING.id, winner_candidate_id=cand.id, payload={"rationale": "private-vote"}))
    session.add(FinalOutput(run_id=run.id, payload={"recommendation": "beta"}))
    session.commit()
    listing = _dec(client, project.id, run.id)
    assert listing.status_code == 200
    assert listing.json()["empty_state"] == "Select an agent to inspect decision participation."
    selected = _dec(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert selected["selected_agent"]["agent_id"] == LAUNCH_MARKETING.id
    assert selected["proposals"]
    assert selected["proposals"][0]["candidate_id"] == cand.id
    assert all(row["agent_id"] == LAUNCH_MARKETING.id for row in selected["proposals"])
    assert not selected["critiques"]
    assert selected["votes"]
    assert selected["impact"]["decision_influence"] is selected["overview"]["decision_influence"]
    dumped = json.dumps(selected)
    assert "secret-proposal" not in dumped
    assert "private-cot" not in dumped
    assert "hidden-prompt" not in dumped
    assert "private-defect-text" not in dumped
    assert "secret-critique" not in dumped
    assert "private-body" not in dumped
    assert "secret-memory-body" not in dumped
    assert "private-vote" not in dumped
    assert "private-candidate-reasoning" not in dumped
    assert "influence_score" not in dumped
    assert "voting_power" not in dumped
    sales = _dec(client, project.id, run.id, agent_id=LAUNCH_SALES.id).json()
    assert sales["critiques"]
    assert all(row["agent_id"] == LAUNCH_SALES.id for row in sales["critiques"])
    assert not sales["proposals"]
    picked = _dec(client, project.id, run.id, agent_id=LAUNCH_MARKETING.id, candidate_id=cand.id).json()
    assert picked["selected_candidate"]["candidate_id"] == cand.id
    assert picked["final_result"]["available"] is True
    assert client.get(f"/v1/runs/{run.id}/result").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/{run.id}/agents/performance").status_code == 200


def test_decision_isolation_and_nulls(client: TestClient, session: Session) -> None:
    a = _project(session, "da")
    b = _project(session, "db")
    run_a = _run(session, a, query="alpha-secret")
    run_b = _run(session, b, query="beta-secret")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_a, LAUNCH_SALES)
    _add_spec(session, run_b, LAUNCH_SALES)
    own = AgentEvent(run_id=run_a.id, agent_id=LAUNCH_MARKETING.id, event_type="conversation", payload={"text": "ok"})
    other = AgentEvent(run_id=run_a.id, agent_id=LAUNCH_SALES.id, event_type="conversation", payload={"text": "other"})
    foreign = Candidate(run_id=run_b.id, family="other", status="proposed", body={})
    session.add_all([own, other, foreign])
    session.commit()
    session.refresh(own)
    session.refresh(other)
    session.refresh(foreign)
    assert _dec(client, str(uuid4()), run_a.id).json()["detail"] == "project not found"
    assert _dec(client, a.id, str(uuid4())).json()["detail"] == "run not found"
    cross = _dec(client, a.id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _dec(client, a.id, run_a.id, agent_id="missing").json()["detail"] == "agent not found"
    sales_only = _run(session, a, query="sales-only")
    _add_spec(session, sales_only, LAUNCH_SALES)
    assert _dec(client, a.id, sales_only.id, agent_id=LAUNCH_MARKETING.id).json()["detail"] == "agent not found"
    assert _dec(client, a.id, run_a.id, event_id=own.id).json()["detail"] == "event not found for this agent"
    assert _dec(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=other.id).json()["detail"] == "event not found for this agent"
    assert _dec(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, candidate_id=str(uuid4())).json()["detail"] == "candidate not found"
    assert _dec(client, a.id, run_a.id, agent_id=LAUNCH_MARKETING.id, candidate_id=foreign.id).json()["detail"] == "candidate not found"
    live = _run(session, a, state="EXPLORING", query="live")
    _add_spec(session, live, LAUNCH_MARKETING)
    live_body = _dec(client, a.id, live.id, agent_id=LAUNCH_MARKETING.id).json()
    assert live_body["live"] is True
    assert live_body["vote_telemetry_available"] is False
    assert live_body["overview"]["votes_cast"] is None
    assert live_body["empty_votes_state"] == "Voting information is not available for this run."
    assert live_body["final_result"]["available"] is False
    done = _run(session, a, state="FAILED", query="done")
    _add_spec(session, done, LAUNCH_MARKETING)
    terminal = _dec(client, a.id, done.id).json()
    assert terminal["live"] is False
    assert terminal["run"]["terminal"] is True
