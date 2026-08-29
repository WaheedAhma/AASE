from __future__ import annotations

from pathlib import Path

from app.models import CalibrationCase, Claim, ProblemSpecRow, Project, Run
from app.schemas.contracts import ProblemSpec
from app.services.simulation.scoring import (
    DEFAULT_WEIGHTS,
    persist_scores,
    score_candidate,
    score_ics,
    weights_for,
)
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from tools.calibration.ingest import ingest


def test_s_c_matches_hand_computed_default_weights() -> None:
    value = score_candidate(
        evidence=0.8,
        feasibility=0.6,
        impact=0.4,
        robustness=0.5,
        risk=0.2,
        judge=0.7,
        verification=0.5,
        weights=DEFAULT_WEIGHTS,
    )
    expected = (
        0.25 * 0.8
        + 0.20 * 0.6
        + 0.15 * 0.4
        + 0.15 * 0.5
        + 0.10 * (1 - 0.2)
        + 0.10 * 0.7
        + 0.05 * 0.5
    )
    assert round(value, 6) == round(expected, 6)
    assert (
        round(
            score_candidate(
                evidence=1, feasibility=1, impact=1, robustness=1, risk=0, judge=1, verification=1
            ),
            6,
        )
        == 1.0
    )


def test_ics_matches_hand_computed() -> None:
    value = score_ics(
        evidence_coverage=0.5,
        judge_agreement=0.8,
        branch_stability=0.4,
        verification_pass_rate=0.6,
    )
    assert round(value, 6) == round(0.30 * 0.5 + 0.25 * 0.8 + 0.25 * 0.4 + 0.20 * 0.6, 6)


def test_safety_objective_increases_risk_weight() -> None:
    growth = weights_for(
        ProblemSpec(objective="growth-stage launch in DE", mode="combined", domain="product_launch")
    )
    safety = weights_for(
        ProblemSpec(
            objective="safety-critical control system change",
            mode="combined",
            domain="ops",
        )
    )
    assert safety["Rk"] > DEFAULT_WEIGHTS["Rk"]
    assert growth["I"] > safety["I"]


def test_consistency_endpoint_uses_explainer_not_probability(
    client: TestClient, session: Session
) -> None:
    project = Project(name="ics")
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="Should we launch?",
        mode="combined",
        profile="standard",
        state="SYNTHESIZING",
    )
    session.add(run)
    session.flush()
    session.add(
        ProblemSpecRow(
            run_id=run.id,
            payload=ProblemSpec(
                objective="launch Product X", mode="combined", domain="product_launch"
            ).model_dump(),
        )
    )
    session.add(
        Claim(
            run_id=run.id,
            payload={
                "claim": "Germany AI support TAM is documented at 12B EUR.",
                "status": "supported",
                "source_ids": ["s1"],
                "verifier": "deterministic-pipeline",
                "confidence": 0.7,
                "notes": "lookup",
                "resolution_method": "single_verifier",
            },
        )
    )
    session.commit()
    persist_scores(
        session,
        run,
        ProblemSpec(objective="launch Product X", mode="combined", domain="product_launch"),
    )
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/consistency").json()
    ics = body["internal_consistency"]
    assert ics["explainer"] == (
        "This measures agreement/coverage inside this run, not a real-world probability."
    )
    blob = str(body).lower()
    assert "chance of success" not in blob
    assert "estimated success probability" not in blob
    pack = body["decision_pack"]
    assert pack["internal_consistency"]["explainer"] == ics["explainer"]


def test_calibration_ingest_loads_seed_set(client: TestClient, session: Session) -> None:
    count = ingest(Path("tools/calibration/seed.json"))
    session.expire_all()
    stored = session.query(CalibrationCase).count()
    assert count >= 15
    assert stored >= 15
