from __future__ import annotations

import pytest
from app.models import Candidate, Claim, EvidenceSource, ProblemSpecRow, Project, Run
from app.schemas.contracts import ProblemSpec
from app.services.decision.verify import (
    arithmetic_ok,
    contradiction_found,
    http_freshness_ok,
    lookup_sources,
    run_claim_ledger,
    schema_validate,
    verify_one,
)
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _run(session: Session) -> Run:
    project = Project(name="decision-verify")
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="Should we launch Product X in Germany this year?",
        mode="combined",
        profile="standard",
        state="VERIFYING",
        snapshot_version="snap-v",
        random_seed="seed-verify",
    )
    session.add(run)
    session.flush()
    session.add(
        ProblemSpecRow(
            run_id=run.id,
            payload=ProblemSpec(
                objective="launch Product X in Germany",
                mode="combined",
                domain="product_launch",
            ).model_dump(),
        )
    )
    session.add(
        EvidenceSource(
            run_id=run.id,
            uri="https://example.de/market",
            source_class="primary_official",
            trust_status="trusted",
            snapshot_version="snap-v",
            title="Official market note",
            content=(
                "Germany AI support TAM is documented at 12B EUR. Public list price "
                "benchmarks sit near 19 EUR per seat. Partner-led CAC target is 40 EUR."
            ),
        )
    )
    session.commit()
    session.refresh(run)
    return run


def test_schema_and_arithmetic_steps() -> None:
    parsed = schema_validate({"claim": "CAC is 40 EUR", "kind": "cac"})
    assert parsed["claim"] == "CAC is 40 EUR"
    with pytest.raises(ValueError):
        schema_validate({"claim": "  "})
    assert arithmetic_ok("CAC is 40 EUR")
    assert not arithmetic_ok("market is -12B EUR")


def test_lookup_http_and_contradiction(session: Session) -> None:
    run = _run(session)
    hits = lookup_sources(session, run, "Germany AI support TAM is documented at 12B EUR.")
    assert hits
    assert http_freshness_ok(hits) is True
    assert contradiction_found(
        "Germany AI support TAM is documented at 12B EUR.",
        ["false: this market note is contradicted"],
    )
    assert not contradiction_found(
        "Germany AI support TAM is documented at 12B EUR.",
        ["Germany AI support TAM is documented at 12B EUR."],
    )


def test_supported_unknown_contradicted_and_resolution_method(session: Session) -> None:
    run = _run(session)
    supported = verify_one(
        session,
        run,
        {"claim": "Germany AI support TAM is documented at 12B EUR.", "kind": "market_size"},
    )
    assert supported.status == "supported"
    assert supported.source_ids
    assert supported.resolution_method == "single_verifier"

    unknown = verify_one(session, run, {"claim": "Xylophone occupancy on Mars is 3 widgets."})
    assert unknown.status == "unknown"
    assert unknown.source_ids == []
    assert unknown.resolution_method == "unresolved"

    split = verify_one(
        session,
        run,
        {"claim": "Public list price benchmarks sit near 19 EUR per seat."},
        force_split=True,
    )
    assert split.status == "unknown"
    assert split.resolution_method == "unresolved"
    assert split.verifier == "expert-tier-review"

    tie = verify_one(
        session,
        run,
        {"claim": "Public list price benchmarks sit near 19 EUR per seat."},
        even_judge_split=True,
    )
    assert tie.resolution_method == "expert_tiebreak"

    session.add(
        EvidenceSource(
            run_id=run.id,
            uri="https://example.de/rebuttal",
            source_class="primary_official",
            trust_status="trusted",
            title="Rebuttal",
            content="false: Germany AI support TAM is documented at 12B EUR.",
        )
    )
    session.commit()
    contradicted = verify_one(
        session,
        run,
        {"claim": "Germany AI support TAM is documented at 12B EUR.", "kind": "market_size"},
    )
    assert contradicted.status == "contradicted"
    assert contradicted.resolution_method == "single_verifier"


def test_claim_ledger_persists_payloads_from_verify_set(session: Session) -> None:
    run = _run(session)
    session.add(
        Candidate(
            run_id=run.id,
            family="hybrid_controlled_beta",
            status="verify",
            body={
                "claims": [
                    {
                        "kind": "market_size",
                        "claim": "Germany AI support TAM is documented at 12B EUR.",
                    },
                    {"kind": "other", "claim": "Xylophone occupancy on Mars is 3 widgets."},
                ]
            },
        )
    )
    session.commit()
    checks = run_claim_ledger(session, run)
    session.commit()
    assert {row.status for row in checks} >= {"supported", "unknown"}
    stored = session.query(Claim).filter_by(run_id=run.id).all()
    assert stored
    assert all(row.payload.get("resolution_method") for row in stored)


def test_evidence_endpoint_exposes_claimcheck_fields(client: TestClient, session: Session) -> None:
    run = _run(session)
    session.add(
        Candidate(
            run_id=run.id,
            family="hybrid_controlled_beta",
            status="replay",
            body={
                "claims": [
                    {
                        "kind": "market_size",
                        "claim": "Germany AI support TAM is documented at 12B EUR.",
                    }
                ]
            },
        )
    )
    session.commit()
    run_claim_ledger(session, run)
    session.commit()
    payload = client.get(f"/v1/runs/{run.id}/evidence").json()
    assert payload["claims"]
    row = payload["claims"][0]
    assert row["status"] == "supported"
    assert row["source_ids"]
    assert row["verifier"]
    assert row["resolution_method"]
    assert "notes" in row
