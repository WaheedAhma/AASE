from datetime import UTC, datetime, timedelta

from app.models import (
    AgentEvent,
    Candidate,
    Claim,
    EvidenceSource,
    FinalOutput,
    Project,
    Run,
)
from app.services.retention import purge_unsaved_projects
from app.services.state_machine import RunState
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def test_health(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "aase-backend"


def test_project_crud_and_run_lifecycle(client: TestClient) -> None:
    created = client.post("/v1/projects", json={"name": "Northwind Launch"}).json()
    project_id = created["id"]
    assert created["saved"] is False

    listed = client.get("/v1/projects").json()
    assert any(item["id"] == project_id for item in listed)

    run = client.post(
        "/v1/runs",
        json={
            "project_id": project_id,
            "query": "Should we launch Product X in Germany this year?",
            "mode": "combined",
            "profile": "fast",
            "objective": "maximize 24-month risk-adjusted adoption",
            "constraints": ["budget <= 2M EUR"],
            "research": {"web": True, "project_sources": True},
            "limits": {"max_cost_usd": None, "max_latency_seconds": None},
        },
    )
    assert run.status_code == 201
    run_id = run.json()["id"]
    assert run.json()["state"] == RunState.CREATED.value
    assert run.json()["problem_spec"]["mode"] == "combined"

    fetched = client.get(f"/v1/runs/{run_id}")
    assert fetched.status_code == 200
    assert fetched.json()["project_id"] == project_id

    listed_runs = client.get(f"/v1/projects/{project_id}/runs").json()
    assert listed_runs[0]["id"] == run_id


def test_idempotent_run_create(client: TestClient) -> None:
    project_id = client.post("/v1/projects", json={"name": "Idem"}).json()["id"]
    payload = {
        "project_id": project_id,
        "query": "What should we do?",
        "mode": "solve",
        "idempotency_key": "key-1",
    }
    first = client.post("/v1/runs", json=payload).json()
    second = client.post("/v1/runs", json=payload).json()
    assert first["id"] == second["id"]


def test_empty_objective_rejected() -> None:
    from app.schemas.contracts import ProblemSpec
    from pydantic import ValidationError

    try:
        ProblemSpec(objective="   ", mode="combined", domain="product_launch")
        raise AssertionError("expected validation error")
    except ValidationError:
        pass


def test_irreconcilable_constraints() -> None:
    from app.schemas.contracts import ProblemSpec
    from pydantic import ValidationError

    try:
        ProblemSpec(
            objective="launch",
            mode="combined",
            domain="product_launch",
            constraints=["must launch in Q1", "must not launch this year"],
        )
        raise AssertionError("expected validation error")
    except ValidationError:
        pass


def test_budget_reject_on_dry_run(client: TestClient) -> None:
    project_id = client.post("/v1/projects", json={"name": "Tight budget"}).json()["id"]
    response = client.post(
        "/v1/runs",
        json={
            "project_id": project_id,
            "query": "Should we launch?",
            "profile": "standard",
            "limits": {"max_cost_usd": 0.0001},
        },
    )
    assert response.status_code == 402
    assert response.json()["detail"]["code"] == "dry_run_exceeds_budget"


def test_cancel_from_created(client: TestClient) -> None:
    project_id = client.post("/v1/projects", json={"name": "Cancel me"}).json()["id"]
    run_id = client.post(
        "/v1/runs",
        json={"project_id": project_id, "query": "abort this", "profile": "fast"},
    ).json()["id"]
    cancelled = client.post(f"/v1/runs/{run_id}/cancel", json={"reason": "operator stop"})
    assert cancelled.status_code == 200
    assert cancelled.json()["state"] in {"CANCEL_REQUESTED", "CANCELLED"}
    assert cancelled.json()["cancel_reason"] == "operator stop"


def test_sse_streams_state(client: TestClient) -> None:
    project_id = client.post("/v1/projects", json={"name": "Live"}).json()["id"]
    run_id = client.post(
        "/v1/runs",
        json={"project_id": project_id, "query": "stream me", "profile": "fast"},
    ).json()["id"]
    collected = ""
    with client.stream("GET", f"/v1/runs/{run_id}/events?once=1") as stream:
        for chunk in stream.iter_text():
            collected += chunk
    assert "event: run" in collected
    assert "state" in collected


def test_outcome_and_follow_up(client: TestClient) -> None:
    project_id = client.post("/v1/projects", json={"name": "Outcomes"}).json()["id"]
    run_id = client.post(
        "/v1/runs",
        json={"project_id": project_id, "query": "launch?", "profile": "fast"},
    ).json()["id"]
    outcome = client.post(
        f"/v1/runs/{run_id}/outcome",
        json={
            "predicted_summary": "controlled beta",
            "actual_outcome": "beta launched, adoption slower than hoped",
            "outcome_matches_prediction": False,
            "source": "user_reported",
            "user_id": "analyst-1",
        },
    )
    assert outcome.status_code == 201
    follow = client.post(
        f"/v1/runs/{run_id}/follow-up",
        json={"note": "Need Q3 revenue actuals", "author": "waheed"},
    )
    assert follow.status_code == 201


def test_delete_cascade_leaves_no_orphans(client: TestClient, session: Session) -> None:
    project_id = client.post("/v1/projects", json={"name": "Wipe"}).json()["id"]
    run_id = client.post(
        "/v1/runs",
        json={"project_id": project_id, "query": "cascade", "profile": "fast"},
    ).json()["id"]
    session.add_all(
        [
            EvidenceSource(run_id=run_id, uri="https://example.com", trust_status="trusted"),
            Claim(run_id=run_id, payload={"claim": "market is large", "status": "unknown"}),
            Candidate(run_id=run_id, family="controlled-beta", body={}),
            AgentEvent(run_id=run_id, event_type="note", payload={}),
            FinalOutput(run_id=run_id, payload={"recommendation": "beta"}),
        ]
    )
    session.commit()

    deleted = client.delete(f"/v1/projects/{project_id}")
    assert deleted.status_code == 204
    session.expire_all()
    assert session.get(Project, project_id) is None
    assert session.query(Run).filter(Run.id == run_id).count() == 0
    assert session.query(EvidenceSource).count() == 0
    assert session.query(Claim).count() == 0
    assert session.query(Candidate).count() == 0
    assert session.query(AgentEvent).count() == 0
    assert session.query(FinalOutput).count() == 0


def test_retention_deletes_unsaved_only(session: Session) -> None:
    old = datetime.now(UTC) - timedelta(days=120)
    unsaved = Project(name="stale draft", saved=False, created_at=old)
    kept = Project(name="saved workspace", saved=True, created_at=old)
    recent = Project(name="fresh draft", saved=False)
    session.add_all([unsaved, kept, recent])
    session.commit()
    removed = purge_unsaved_projects(session)
    session.commit()
    assert removed == 1
    assert session.get(Project, unsaved.id) is None
    assert session.get(Project, kept.id) is not None
    assert session.get(Project, recent.id) is not None
