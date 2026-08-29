from __future__ import annotations

from app.models import AgentEvent, Candidate, FinalOutput, Run
from app.schemas.contracts import ConsistencyBreakdown, DecisionPack, RunMetadata
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _run(client: TestClient, session: Session) -> str:
    project_id = client.post("/v1/projects", json={"name": "ux"}).json()["id"]
    run_id = client.post(
        "/v1/runs",
        json={"project_id": project_id, "query": "Should we launch?", "profile": "fast"},
    ).json()["id"]
    return run_id


def test_steer_accepted_during_researching(client: TestClient, session: Session) -> None:
    run_id = _run(client, session)
    run = session.get(Run, run_id)
    assert run is not None
    run.state = "RESEARCHING"
    session.commit()
    ok = client.post(f"/v1/runs/{run_id}/steer", json={"note": "Cap CAC at 40 EUR."})
    assert ok.status_code == 200
    assert ok.json()["accepted"] is True
    notes = session.query(AgentEvent).filter_by(run_id=run_id, event_type="steer").all()
    assert notes


def test_steer_rejected_when_complete(client: TestClient, session: Session) -> None:
    run_id = _run(client, session)
    run = session.get(Run, run_id)
    assert run is not None
    run.state = "SYNTHESIZING"
    session.commit()
    bad = client.post(f"/v1/runs/{run_id}/steer", json={"note": "too late"})
    assert bad.status_code == 409


def test_candidates_and_result_endpoints(client: TestClient, session: Session) -> None:
    run_id = _run(client, session)
    session.add(
        Candidate(
            run_id=run_id,
            family="hybrid_controlled_beta",
            status="winner",
            body={"summary": "Controlled beta", "claims": []},
        )
    )
    session.add(
        FinalOutput(
            run_id=run_id,
            payload=DecisionPack(
                run_id=run_id,
                recommendation="hybrid_controlled_beta",
                rationale=["Grounded in replay."],
                second_best="staged_launch",
                expected_outcomes=[],
                evidence_refs=["src-1"],
                assumptions=["Robustness test only."],
                risks=[],
                unknowns=["Xylophone occupancy on Mars is 3 widgets."],
                internal_consistency=ConsistencyBreakdown(
                    evidence_coverage=0.5,
                    judge_agreement=0.5,
                    branch_stability=0.5,
                    verification_pass_rate=0.5,
                    composite=0.5,
                ),
                decision_flip_conditions=["New trusted evidence."],
                metadata=RunMetadata(profile="fast", status="SYNTHESIZING"),
            ).model_dump(mode="json"),
        )
    )
    session.commit()
    listed = client.get(f"/v1/runs/{run_id}/candidates").json()
    assert listed["candidates"][0]["family"] == "hybrid_controlled_beta"
    pack = client.get(f"/v1/runs/{run_id}/result").json()
    assert pack["recommendation"] == "hybrid_controlled_beta"
    assert "chance of success" not in str(pack).lower()
    agents = client.get(f"/v1/runs/{run_id}/agents").json()
    assert "agents" in agents
    progress = client.get(f"/v1/runs/{run_id}/progress").json()
    assert "agent_count" in progress
    assert "evidence_count" in progress
    assert "branch_progress" in progress
