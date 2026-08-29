from app.services.budget import (
    BudgetSnapshot,
    StopReason,
    dry_run_allowed,
    evaluate_stop_conditions,
)
from app.services.estimator import estimate_run


def test_null_budget_is_not_a_promise() -> None:
    snap = BudgetSnapshot(
        running_spend_usd=999.0,
        elapsed_seconds=999.0,
        max_cost_usd=None,
        max_latency_seconds=None,
    )
    reasons = evaluate_stop_conditions(snap)
    assert StopReason.COST_BUDGET not in reasons
    assert StopReason.LATENCY_BUDGET not in reasons


def test_cost_and_latency_stop() -> None:
    snap = BudgetSnapshot(
        running_spend_usd=12.0,
        elapsed_seconds=400.0,
        max_cost_usd=10.0,
        max_latency_seconds=300,
    )
    reasons = evaluate_stop_conditions(snap)
    assert StopReason.COST_BUDGET in reasons
    assert StopReason.LATENCY_BUDGET in reasons


def test_section_19_2_quality_stops() -> None:
    snap = BudgetSnapshot(
        running_spend_usd=0.0,
        elapsed_seconds=1.0,
        max_cost_usd=None,
        max_latency_seconds=None,
        top_candidate_unchanged_rounds=3,
        judge_agreement_delta=0.01,
        new_evidence_yield=0.01,
        branch_outcome_spread=0.01,
        candidate_score_gap=0.4,
        agent_calls=8,
        agent_max_calls=8,
        cancelled=True,
    )
    reasons = set(evaluate_stop_conditions(snap))
    assert StopReason.USER_CANCELLED in reasons
    assert StopReason.TOP_CANDIDATE_UNCHANGED in reasons
    assert StopReason.JUDGE_AGREEMENT_STABLE in reasons
    assert StopReason.EVIDENCE_YIELD_LOW in reasons
    assert StopReason.BRANCH_OUTCOMES_CONVERGED in reasons
    assert StopReason.SCORE_GAP_DECISIVE in reasons
    assert StopReason.AGENT_MAX_CALLS in reasons


def test_dry_run_gate() -> None:
    assert dry_run_allowed(4.2, None) is True
    assert dry_run_allowed(4.2, 10.0) is True
    assert dry_run_allowed(4.2, 1.0) is False


def test_estimator_counts_stages_and_prices() -> None:
    estimate = estimate_run("standard")
    assert estimate.total_calls > 0
    assert len(estimate.stages) >= 12
    assert estimate.estimated_usd > 0
    fast = estimate_run("fast")
    assert fast.estimated_usd < estimate.estimated_usd
