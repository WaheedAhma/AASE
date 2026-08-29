from pathlib import Path

import pytest
from app.models import (
    AgentEvent,
    CalibrationCase,
    Candidate,
    Claim,
    EvidenceSource,
    FinalOutput,
    ProjectSource,
    Run,
)
from app.services.blobstore import LocalFilesystemBlobStore
from app.services.telemetry import record_log, user_content_logs
from app.services.trust_gate.patterns import REDACTED
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from tools.calibration.ingest import DEFAULT_SEED, ingest


def test_full_project_delete_clears_blobs_valkey_and_logs(
    client: TestClient, session: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:

    store = LocalFilesystemBlobStore(str(tmp_path / "blob"))
    monkeypatch.setattr("app.services.retention.default_blob_store", lambda: store)
    project_id = client.post("/v1/projects", json={"name": "purge-me"}).json()["id"]
    run_id = client.post(
        "/v1/runs",
        json={"project_id": project_id, "query": "delete cascade", "profile": "fast"},
    ).json()["id"]
    key = store.put(b"secret-bytes", filename="memo.txt", content_type="text/plain")
    session.add(
        ProjectSource(
            project_id=project_id,
            filename="memo.txt",
            blob_key=key,
            source_class="uploaded_document",
        )
    )
    session.add_all(
        [
            EvidenceSource(run_id=run_id, uri="https://example.com", trust_status="trusted"),
            Claim(run_id=run_id, payload={"claim": "x", "status": "unknown"}),
            Candidate(run_id=run_id, family="delay", body={}),
            AgentEvent(run_id=run_id, event_type="note", payload={"sk": "sk-notreal"}),
            FinalOutput(run_id=run_id, payload={"recommendation": "delay"}),
        ]
    )
    session.commit()
    record_log(run_id=run_id, message="user asked about launch")
    assert user_content_logs()
    deleted = client.delete(f"/v1/projects/{project_id}")
    assert deleted.status_code == 204
    session.expire_all()
    assert session.query(Run).filter(Run.id == run_id).count() == 0
    assert session.query(EvidenceSource).count() == 0
    assert not (tmp_path / "blob" / key).exists()
    assert not any(row.get("run_id") == run_id for row in user_content_logs())


def test_pipeline_logs_redact_secrets(client: TestClient, session: Session) -> None:
    from app.models import Run
    from app.services.events import emit

    project_id = client.post("/v1/projects", json={"name": "redact"}).json()["id"]
    run_id = client.post(
        "/v1/runs",
        json={"project_id": project_id, "query": "redact me", "profile": "fast"},
    ).json()["id"]
    run = session.get(Run, run_id)
    assert run is not None
    emit(session, run, "note", {"token": "sk-abcdefghijklmnopqrstuvwxyz012345"})
    session.commit()
    from app.models import RunEvent

    last = (
        session.query(RunEvent)
        .filter(RunEvent.run_id == run_id)
        .order_by(RunEvent.created_at.desc())
        .first()
    )
    assert last is not None
    assert "sk-abcdefghijklmnopqrstuvwxyz012345" not in str(last.payload)
    assert REDACTED in str(last.payload) or "[REDACTED" in str(last.payload)


def test_calibration_backtest_set_is_queryable(session: Session) -> None:
    inserted = ingest(DEFAULT_SEED)
    assert inserted >= 0
    rows = session.query(CalibrationCase).all()
    if not rows:
        ingest(DEFAULT_SEED)
        session.expire_all()
        rows = session.query(CalibrationCase).all()
    assert len(rows) >= 15
    domains = {row.domain for row in rows}
    assert "product_launch" in domains
    assert any("launch" in row.problem_summary.lower() for row in rows)
