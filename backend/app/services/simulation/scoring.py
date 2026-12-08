"""Candidate score S(c) and Internal Consistency Score C. Master doc §13."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import (
    BranchEvent,
    Candidate,
    CandidateScore,
    Claim,
    EvidenceSource,
    FinalOutput,
    JudgeVote,
    Run,
)
from app.schemas.contracts import (
    ICS_EXPLAINER,
    ConsistencyBreakdown,
    DecisionPack,
    ProblemSpec,
    RiskItem,
    RunMetadata,
    ScenarioOutcome,
)
from app.services.decision.plain_report import enrich_pack_plain
from app.services.events import emit

DEFAULT_WEIGHTS: dict[str, float] = {
    "E": 0.25,
    "F": 0.20,
    "I": 0.15,
    "Rb": 0.15,
    "Rk": 0.10,
    "J": 0.10,
    "Cv": 0.05,
}


def weights_for(spec: ProblemSpec) -> dict[str, float]:
    weights = dict(DEFAULT_WEIGHTS)
    blob = f"{spec.objective} {spec.domain} {' '.join(spec.constraints)}".lower()
    if any(token in blob for token in ("safety", "safety-critical", "critical infrastructure")):
        extra = 0.08
        weights["Rk"] += extra
        weights["I"] = max(0.05, weights["I"] - extra / 2)
        weights["E"] = max(0.05, weights["E"] - extra / 2)
    elif any(token in blob for token in ("growth", "adoption", "gtm", "launch")):
        extra = 0.06
        weights["I"] += extra
        weights["Rk"] = max(0.05, weights["Rk"] - extra / 2)
        weights["F"] = max(0.05, weights["F"] - extra / 2)
    total = sum(weights.values())
    return {key: value / total for key, value in weights.items()}


def score_candidate(
    *,
    evidence: float,
    feasibility: float,
    impact: float,
    robustness: float,
    risk: float,
    judge: float,
    verification: float,
    weights: dict[str, float] | None = None,
) -> float:
    w = weights or DEFAULT_WEIGHTS
    return (
        w["E"] * evidence
        + w["F"] * feasibility
        + w["I"] * impact
        + w["Rb"] * robustness
        + w["Rk"] * (1.0 - risk)
        + w["J"] * judge
        + w["Cv"] * verification
    )


def score_ics(
    *,
    evidence_coverage: float,
    judge_agreement: float,
    branch_stability: float,
    verification_pass_rate: float,
) -> float:
    return (
        0.30 * evidence_coverage
        + 0.25 * judge_agreement
        + 0.25 * branch_stability
        + 0.20 * verification_pass_rate
    )


def _mean(values: list[float], default: float = 0.0) -> float:
    if not values:
        return default
    return sum(values) / len(values)


def evidence_coverage(db: Session, run: Run) -> float:
    claims = db.query(Claim).filter(Claim.run_id == run.id).all()
    if not claims:
        trusted = (
            db.query(EvidenceSource)
            .filter(EvidenceSource.run_id == run.id, EvidenceSource.trust_status == "trusted")
            .count()
        )
        return 1.0 if trusted else 0.0
    supported = 0
    for row in claims:
        if (row.payload or {}).get("status") == "supported":
            supported += 1
    return supported / len(claims)


def verification_pass_rate(db: Session, run: Run) -> float:
    return evidence_coverage(db, run)


def judge_agreement(db: Session, run: Run) -> float:
    votes = db.query(JudgeVote).filter(JudgeVote.run_id == run.id).all()
    counted = [v for v in votes if (v.payload or {}).get("counted", True)]
    if not counted:
        return 0.0
    winners: dict[str, int] = {}
    for vote in counted:
        wid = vote.winner_candidate_id or ""
        winners[wid] = winners.get(wid, 0) + 1
    top = max(winners.values()) if winners else 0
    return top / len(counted)


def branch_stability(db: Session, run: Run) -> float:
    events = (
        db.query(BranchEvent)
        .join(BranchEvent.branch)
        .filter(BranchEvent.event_type == "outcome")
        .all()
    )
    run_events = [e for e in events if e.branch.run_id == run.id]
    if not run_events:
        return 0.0
    return _mean([float((e.payload or {}).get("stability") or 0.0) for e in run_events])


def _components_for_candidate(
    db: Session, run: Run, candidate: Candidate, ics: ConsistencyBreakdown
) -> dict[str, float]:
    outcomes = (
        db.query(BranchEvent)
        .join(BranchEvent.branch)
        .filter(
            BranchEvent.event_type == "outcome",
        )
        .all()
    )
    mine = [
        e.payload
        for e in outcomes
        if e.branch.run_id == run.id and (e.payload or {}).get("candidate_id") == candidate.id
    ]
    feasibility = _mean([float(p.get("feasibility") or 0.5) for p in mine], 0.5)
    impact = _mean([float(p.get("impact") or 0.5) for p in mine], 0.5)
    robustness = _mean([float(p.get("stability") or 0.5) for p in mine], 0.5)
    risk = _mean([float(p.get("risk") or 0.5) for p in mine], 0.5)
    return {
        "E": ics.evidence_coverage,
        "F": feasibility,
        "I": impact,
        "Rb": robustness,
        "Rk": risk,
        "J": ics.judge_agreement,
        "Cv": ics.verification_pass_rate,
    }


def compute_ics(db: Session, run: Run) -> ConsistencyBreakdown:
    ec = round(evidence_coverage(db, run), 4)
    ja = round(judge_agreement(db, run), 4)
    st = round(branch_stability(db, run), 4)
    vp = round(verification_pass_rate(db, run), 4)
    composite = round(
        score_ics(
            evidence_coverage=ec,
            judge_agreement=ja,
            branch_stability=st,
            verification_pass_rate=vp,
        ),
        4,
    )
    return ConsistencyBreakdown(
        evidence_coverage=ec,
        judge_agreement=ja,
        branch_stability=st,
        verification_pass_rate=vp,
        composite=composite,
        explainer=ICS_EXPLAINER,
    )


def persist_scores(db: Session, run: Run, spec: ProblemSpec) -> ConsistencyBreakdown:
    ics = compute_ics(db, run)
    weights = weights_for(spec)
    candidates = db.query(Candidate).filter(Candidate.run_id == run.id).all()
    for candidate in candidates:
        parts = _components_for_candidate(db, run, candidate, ics)
        value = score_candidate(
            evidence=parts["E"],
            feasibility=parts["F"],
            impact=parts["I"],
            robustness=parts["Rb"],
            risk=parts["Rk"],
            judge=parts["J"],
            verification=parts["Cv"],
            weights=weights,
        )
        db.add(CandidateScore(candidate_id=candidate.id, metric="S", value=round(value, 4)))
        for key, metric_value in parts.items():
            db.add(
                CandidateScore(candidate_id=candidate.id, metric=key, value=round(metric_value, 4))
            )
    winner = next((c for c in candidates if c.status == "winner"), None)
    ranked = sorted(
        candidates, key=lambda c: float((c.body or {}).get("strength") or 0), reverse=True
    )
    if winner is None and ranked:
        winner = ranked[0]
    second = None
    for row in ranked:
        if winner is not None and row.id != winner.id:
            second = row
            break
    outcomes: list[ScenarioOutcome] = []
    events = (
        db.query(BranchEvent)
        .join(BranchEvent.branch)
        .filter(BranchEvent.event_type == "outcome")
        .all()
    )
    for event in events:
        if event.branch.run_id != run.id:
            continue
        if winner is not None and (event.payload or {}).get("candidate_id") != winner.id:
            continue
        payload = event.payload or {}
        outcomes.append(
            ScenarioOutcome(
                branch=str(payload.get("branch") or event.branch.name),
                summary=(
                    f"Impact {payload.get('impact')} · feasibility {payload.get('feasibility')}"
                ),
                impact=payload.get("impact"),
                feasibility=payload.get("feasibility"),
                risk=payload.get("risk"),
                stability=payload.get("stability"),
            )
        )
    rationale = [
        "Tournament, verification, and counterfactual replay informed this pick.",
        f"Second-best family: {second.family if second else 'none recorded'}.",
        "Critics and judges are required to disagree in the trace; see Candidate Arena.",
    ]
    refs: list[str] = []
    for claim_row in db.query(Claim).filter(Claim.run_id == run.id).all():
        for sid in (claim_row.payload or {}).get("source_ids") or []:
            refs.append(str(sid))
    unknowns = [
        str((claim_row.payload or {}).get("claim"))
        for claim_row in db.query(Claim).filter(Claim.run_id == run.id).all()
        if (claim_row.payload or {}).get("status") in {"unknown", "contradicted"}
    ]
    pack = DecisionPack(
        run_id=run.id,
        recommendation=(winner.family if winner else "No stable recommendation"),
        rationale=rationale,
        second_best=None if second is None else second.family,
        expected_outcomes=outcomes,
        evidence_refs=sorted(set(refs)),
        assumptions=["Scenario branches are robustness tests, not calibrated forecasts."],
        risks=[
            RiskItem(
                title="Residual scenario risk",
                severity="medium",
                mitigation="Review Adverse branch shocks before acting.",
            )
        ],
        unknowns=unknowns,
        internal_consistency=ics,
        decision_flip_conditions=[
            "Material change in trusted evidence or Adverse stability.",
            "30 days: freeze the cohort, instrument CAC, keep the kill switch tested.",
            "60 days: review regulator delay and competitor entry against this pack.",
            "90 days: re-run the question if demand or cost indices move more than 15%.",
        ],
        metadata=RunMetadata(
            profile=run.profile,
            snapshot_version=run.snapshot_version,
            random_seed=run.random_seed,
            cost_usd=run.running_spend_usd,
            status=run.state,
        ),
    )
    pack = enrich_pack_plain(db, run, spec, pack)
    db.add(FinalOutput(run_id=run.id, payload=pack.model_dump(mode="json")))
    emit(
        db,
        run,
        "ics",
        {
            "evidence_coverage": ics.evidence_coverage,
            "judge_agreement": ics.judge_agreement,
            "branch_stability": ics.branch_stability,
            "verification_pass_rate": ics.verification_pass_rate,
            "composite": ics.composite,
            "explainer": ics.explainer,
        },
    )
    db.flush()
    return ics
