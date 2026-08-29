import pytest
from app.models import OperatorAudit, Run
from app.services.kill_switch import reset_for_tests
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

OPS = {"X-AASE-Ops-Token": "dev-ops"}


def test_kill_switch_blocks_new_runs_and_halts_inflight(
    client: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    reset_for_tests()
    monkeypatch.setattr("app.api.runs.start_pipeline", lambda _run_id: None)
    project_id = client.post("/v1/projects", json={"name": "ks"}).json()["id"]
    run_id = client.post(
        "/v1/runs",
        json={"project_id": project_id, "query": "halt me", "profile": "fast"},
    ).json()["id"]
    on = client.post(
        "/v1/ops/kill-switch",
        headers=OPS,
        json={"enabled": True, "reason": "rehearsal"},
    )
    assert on.status_code == 200
    assert on.json()["engaged"] is True
    blocked = client.post(
        "/v1/runs",
        json={"project_id": project_id, "query": "should not start", "profile": "fast"},
    )
    assert blocked.status_code == 503
    session.expire_all()
    run = session.get(Run, run_id)
    assert run is not None
    assert run.state in {"CANCELLED", "CANCEL_REQUESTED"}
    assert run.cancel_reason and "kill_switch" in run.cancel_reason
    audits = session.query(OperatorAudit).all()
    assert any(row.action == "kill_switch_on" for row in audits)
    client.post("/v1/ops/kill-switch", headers=OPS, json={"enabled": False, "reason": "clear"})
    reset_for_tests()


def test_kill_switch_requires_token(client: TestClient) -> None:
    response = client.get("/v1/ops/kill-switch")
    assert response.status_code == 401
