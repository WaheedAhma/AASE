from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Candidate, FinalOutput, JudgeVote, Project, Run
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


def _walk(obj, keys: set[str]) -> None:
    if isinstance(obj, dict):
        keys.update(str(k).lower() for k in obj)
        for value in obj.values():
            _walk(value, keys)
    elif isinstance(obj, list):
        for item in obj:
            _walk(item, keys)


def test_valid_run_and_agent_impact(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="ok")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={
                "findings": [
                    {"claim": "Demand is up", "evidence_refs": ["s1", "s2"]},
                    {"claim": "CAC rising", "evidence_refs": ["s2", "s3"]},
                    {"claim": "No ref"},
                ]
            },
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/agent-impact").json()
    assert body["run_id"] == run.id
    assert body["terminal"] is True
    card = next(row for row in body["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    assert card["findings"]["count"] == 3
    assert card["findings"]["evidence_ref_count"] == 4
    assert card["findings"]["unique_evidence_refs"] == 3
    assert set(card["findings"]["evidence_refs"]) == {"s1", "s2", "s3"}
    assert "Demand is up" not in json.dumps(body)
    one = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/impact").json()
    assert one["agent"]["findings"]["count"] == 3


def test_empty_run_and_404s(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="empty")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/agent-impact").json()
    card = body["agents"][0]
    assert card["findings"]["count"] == 0
    assert card["findings"]["evidence_ref_count"] == 0
    assert card["decision"]["decision_influence"] is None
    assert card["decision"]["selected_candidate_count"] is None
    assert client.get(f"/v1/runs/{uuid4()}/agent-impact").status_code == 404
    assert client.get(f"/v1/runs/{run.id}/agents/not-real/impact").status_code == 404


def test_run_and_project_isolation(client: TestClient, session: Session) -> None:
    run_a = _project_run(session, name="ia")
    run_b = _project_run(session, name="ib")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run_a.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "only-a", "evidence_refs": ["a1"]}]},
        )
    )
    session.add(
        AgentEvent(
            run_id=run_b.id,
            agent_id=LAUNCH_RISK.id,
            event_type="proposal",
            payload={"message_id": "only-b"},
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run_a.id}/agent-impact").json()
    ids = {row["agent_id"] for row in body["agents"]}
    assert LAUNCH_MARKETING.id in ids
    assert LAUNCH_RISK.id not in ids
    assert body["agents"][0]["proposals"]["count"] == 0
    assert "only-a" not in json.dumps(body)


def test_proposal_candidate_and_decision_influence(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="link")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="proposal",
            payload={"message_id": "msg-1"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="proposal",
            payload={"message_id": "msg-orphan"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_RISK.id,
            event_type="proposal",
            payload={"message_id": "msg-other"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_RISK.id,
            event_type="critic",
            payload={"candidate_id": "x"},
        )
    )
    session.add(Candidate(run_id=run.id, family="controlled_beta", body={"proposal_message_id": "msg-1"}))
    session.add(Candidate(run_id=run.id, family="full_launch", body={"proposal_message_id": "msg-other"}))
    session.add(FinalOutput(run_id=run.id, payload={"recommendation": "controlled_beta"}))
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/agent-impact").json()
    marketing = next(row for row in body["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    risk = next(row for row in body["agents"] if row["agent_id"] == LAUNCH_RISK.id)
    assert marketing["proposals"]["count"] == 2
    assert marketing["proposals"]["linked_candidates"] == 1
    assert marketing["decision"]["decision_influence"] is True
    assert marketing["decision"]["selected_candidate_count"] == 1
    assert marketing["final_output"]["recommendation_match"] is True
    assert "linked to the selected candidate" in marketing["decision"]["explanation"]
    assert risk["decision"]["decision_influence"] is False
    assert risk["decision"]["selected_candidate_count"] == 0
    assert risk["critique"]["count"] == 1
    assert "caused the decision" not in json.dumps(body).lower()


def test_non_selected_and_live_withholds_influence(client: TestClient, session: Session) -> None:
    live = _project_run(session, name="live", state="EXPLORING")
    _add_spec(session, live, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=live.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="proposal",
            payload={"message_id": "msg-1"},
        )
    )
    session.add(Candidate(run_id=live.id, family="controlled_beta", body={"proposal_message_id": "msg-1"}))
    session.add(FinalOutput(run_id=live.id, payload={"recommendation": "controlled_beta"}))
    session.commit()
    body = client.get(f"/v1/runs/{live.id}/agent-impact").json()
    assert body["terminal"] is False
    card = body["agents"][0]
    assert card["proposals"]["linked_candidates"] == 1
    assert card["decision"]["decision_influence"] is None
    assert card["decision"]["selected_candidate_count"] is None
    assert card["final_output"]["recommendation_match"] is None


def test_judge_votes_do_not_invent_authorship(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="votes")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(JudgeVote(run_id=run.id, judge_id="family-a", winner_candidate_id=None, payload={"ballot": "x"}))
    session.add(JudgeVote(run_id=run.id, judge_id=LAUNCH_MARKETING.id, winner_candidate_id=None, payload={}))
    session.commit()
    card = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/impact").json()["agent"]
    assert card["judging"]["votes_cast"] == 1
    assert card["judging"]["agent_identity_proven"] is False
    assert "do not prove authorship" in card["judging"]["note"].lower()


def test_secrets_and_sensitive_content_not_exposed(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="sec")
    _add_spec(session, run, LAUNCH_MARKETING)
    secret = "sk-" + ("c" * 24)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={
                "findings": [{"claim": f"hidden {secret}", "evidence_refs": [secret]}],
                "chain_of_thought": "think",
                "chunks": [{"text": "pdf-bytes"}],
            },
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/agent-impact").json()
    dumped = json.dumps(body)
    assert secret not in dumped
    keys: set[str] = set()
    _walk(body, keys)
    assert "chain_of_thought" not in keys
    assert "chunks" not in keys
    assert "prompt" not in keys
    assert "formatted" not in keys


def test_deterministic_and_existing_apis(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="det")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "x", "evidence_refs": ["1"]}]},
        )
    )
    session.commit()
    first = client.get(f"/v1/runs/{run.id}/agent-impact").json()
    second = client.get(f"/v1/runs/{run.id}/agent-impact").json()
    assert first == second
    assert client.get(f"/v1/runs/{run.id}/agent-contribution").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/trace").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/discussion").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-activity").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/conversation").status_code == 200


def _transparency(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/impact", params=params)


def test_impact_transparency_copies_builder_privacy_and_influence(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="it-ok")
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
    critic = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_RISK.id,
        event_type="critic",
        payload={"candidate_id": "x", "text": "private-critique-body"},
    )
    comm = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type=COMMUNICATION_EVENT,
        payload={"message_id": "msg-c", "receiver": "orchestrator", "payload": {"text": "private-body"}},
    )
    cand = Candidate(run_id=run.id, family="controlled_beta", body={"proposal_message_id": "msg-1", "summary": "private-candidate"})
    session.add_all([explore, proposal, critic, comm, cand])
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
    session.add(FinalOutput(run_id=run.id, payload={"recommendation": "controlled_beta", "secret": "secret-result"}))
    session.commit()
    session.refresh(explore)
    session.refresh(cand)
    existing = client.get(f"/v1/runs/{run.id}/agent-impact").json()
    existing_mkt = next(row for row in existing["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    existing_risk = next(row for row in existing["agents"] if row["agent_id"] == LAUNCH_RISK.id)
    existing_contrib = client.get(f"/v1/runs/{run.id}/agent-contribution").json()
    existing_contrib_mkt = next(row for row in existing_contrib["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    listing = _transparency(client, run.project_id, run.id)
    assert listing.status_code == 200
    assert listing.json()["empty_state"] == "Select an agent to inspect impact and decision influence."
    selected = _transparency(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert selected["observable_impact"]["findings_count"] == existing_mkt["findings"]["count"]
    assert selected["observable_impact"]["proposal_count"] == existing_mkt["proposals"]["count"]
    assert selected["decision_influence"]["decision_influence"] is True
    assert selected["decision_influence"]["decision_influence_label"] == "Recorded"
    assert selected["decision_influence"]["decision_influence"] == existing_mkt["decision"]["decision_influence"]
    assert selected["contribution"]["contribution_units"] == existing_contrib_mkt["contribution_units"]
    assert selected["contribution"]["contribution_percentage"] == existing_contrib_mkt["contribution_percentage"]
    assert selected["voting"]["votes_cast"] is None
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
    assert "secret-result" not in dumped
    assert "caused the decision" not in dumped.lower()
    evented = _transparency(
        client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id, event_id=explore.id
    ).json()
    assert evented["selected_event"]["event_id"] == explore.id
    canded = _transparency(
        client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id, candidate_id=cand.id
    ).json()
    assert canded["selected_candidate"]["candidate_id"] == cand.id
    risk = _transparency(client, run.project_id, run.id, agent_id=LAUNCH_RISK.id).json()
    assert risk["decision_influence"]["decision_influence"] is False
    assert risk["decision_influence"]["decision_influence_label"] == "Not recorded"
    assert risk["decision_influence"]["decision_influence"] == existing_risk["decision"]["decision_influence"]
    assert len(risk["critiques"]) == 1
    assert client.get(f"/v1/runs/{run.id}/agent-impact").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/contribution").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/decision").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/performance").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/trust").status_code == 200


def test_impact_transparency_isolation_null_zero_votes(client: TestClient, session: Session) -> None:
    run_a = _project_run(session, name="ita", state="EXPLORING")
    run_b = _project_run(session, name="itb")
    run_b.query = "beta-secret"
    session.commit()
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_a, LAUNCH_SALES)
    _add_spec(session, run_b, LAUNCH_SALES)
    other_cand = Candidate(run_id=run_b.id, family="other", body={"summary": "foreign-candidate"})
    sales_ev = AgentEvent(run_id=run_a.id, agent_id=LAUNCH_SALES.id, event_type="exploration", payload={"findings": []})
    mkt_ev = AgentEvent(
        run_id=run_a.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="proposal",
        payload={"message_id": "m", "prompt": "hidden-prompt"},
    )
    session.add_all([other_cand, sales_ev, mkt_ev])
    session.commit()
    session.refresh(sales_ev)
    session.refresh(other_cand)
    assert _transparency(client, str(uuid4()), run_a.id).json()["detail"] == "project not found"
    assert _transparency(client, run_a.project_id, str(uuid4())).json()["detail"] == "run not found"
    cross = _transparency(client, run_a.project_id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _transparency(client, run_a.project_id, run_a.id, agent_id="missing").json()["detail"] == "agent not found"
    assert _transparency(client, run_a.project_id, run_b.id, agent_id=LAUNCH_MARKETING.id).status_code == 404
    assert _transparency(client, run_a.project_id, run_a.id, event_id=sales_ev.id).json()["detail"] == "event not found for this agent"
    assert _transparency(
        client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=sales_ev.id
    ).json()["detail"] == "event not found for this agent"
    assert _transparency(client, run_a.project_id, run_a.id, candidate_id=other_cand.id).json()["detail"] == "candidate not found"
    assert _transparency(
        client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id, candidate_id=other_cand.id
    ).json()["detail"] == "candidate not found"
    live = _transparency(client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id).json()
    assert live["decision_influence"]["decision_influence"] is None
    assert live["decision_influence"]["decision_influence_label"] == "Not available for this run"
    assert live["voting"]["votes_cast"] is None
    assert live["live"] is True
    assert "hidden-prompt" not in json.dumps(live)
    empty = _project_run(session, name="empty-t")
    _add_spec(session, empty, LAUNCH_MARKETING)
    empty_body = _transparency(client, empty.project_id, empty.id, agent_id=LAUNCH_MARKETING.id).json()
    assert empty_body["observable_impact"]["findings_count"] == 0
    assert empty_body["observable_impact"]["proposal_count"] == 0
    assert empty_body["decision_influence"]["decision_influence"] is None
    assert empty_body["voting"]["votes_cast"] is None
    assert empty_body["empty_state"] == "No recorded impact activity for this agent."
    voted = _project_run(session, name="voted-t")
    _add_spec(session, voted, LAUNCH_MARKETING)
    session.add(JudgeVote(run_id=voted.id, judge_id=LAUNCH_SALES.id, payload={"rationale": "private-vote"}))
    session.commit()
    voted_body = _transparency(client, voted.project_id, voted.id, agent_id=LAUNCH_MARKETING.id).json()
    assert voted_body["voting"]["votes_cast"] == 0
    assert "private-vote" not in json.dumps(voted_body)
    assert all(row["category"] != "vote" for row in voted_body["timeline"])

