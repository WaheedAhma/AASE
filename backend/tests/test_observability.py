from app.models import EvidenceSource, ModelCall, Run
from app.policy import PROMPT_POLICY_VERSION
from app.services.telemetry import record_evidence, record_model_usage, record_quality, snapshot
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def test_metrics_emitted_and_prometheus_scrape(client: TestClient) -> None:
    record_model_usage(
        tier="standard",
        model="aase-standard",
        prompt_tokens=12,
        completion_tokens=4,
        cost_usd=0.01,
    )
    record_evidence("trusted", count=2)
    record_quality(verification_pass_rate=0.8, unknown=1, contradicted=0)
    counts = snapshot()
    assert counts["model.prompt_tokens"] >= 12
    assert counts["evidence.trusted"] >= 2
    assert counts["quality.verification_pass_rate"] >= 0.8
    scraped = client.get("/metrics")
    assert scraped.status_code == 200
    body = scraped.text
    assert "aase_model_tokens_total" in body
    assert "aase_evidence_chunks_total" in body


def test_reconstruction_is_complete(client: TestClient, session: Session) -> None:
    project_id = client.post("/v1/projects", json={"name": "recon"}).json()["id"]
    run_id = client.post(
        "/v1/runs",
        json={"project_id": project_id, "query": "Should we launch?", "profile": "fast"},
    ).json()["id"]
    run = session.get(Run, run_id)
    assert run is not None
    run.snapshot_version = "snap-recon"
    session.add(
        EvidenceSource(
            run_id=run_id,
            uri="https://example.com/stat",
            trust_status="trusted",
            snapshot_version="snap-recon",
            fingerprint_sha256="abc",
        )
    )
    session.add(
        ModelCall(
            run_id=run_id,
            tier="standard",
            model_alias="aase-standard",
            prompt_tokens=10,
            completion_tokens=5,
        )
    )
    session.commit()
    rec = client.get(f"/v1/runs/{run_id}/reconstruction").json()
    for key in (
        "problem_spec",
        "evidence_snapshot",
        "model_prompt_versions",
        "code_release",
        "policy_versions",
        "random_seed",
    ):
        assert rec[key]
    assert rec["evidence_snapshot"]["snapshot_version"] == "snap-recon"
    assert rec["policy_versions"]["prompt"] == PROMPT_POLICY_VERSION
    assert rec["random_seed"] == run.random_seed
    assert "87% chance" not in str(rec).lower()
