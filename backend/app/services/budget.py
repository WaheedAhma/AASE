"""App-level budget governor. Master doc §19.

max_cost_usd / max_latency_seconds default to null = no published promise
until a dry-run has been measured.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum


class StopReason(StrEnum):
    TOP_CANDIDATE_UNCHANGED = "top_candidate_unchanged"
    JUDGE_AGREEMENT_STABLE = "judge_agreement_stable"
    EVIDENCE_YIELD_LOW = "evidence_yield_low"
    BRANCH_OUTCOMES_CONVERGED = "branch_outcomes_converged"
    SCORE_GAP_DECISIVE = "score_gap_decisive"
    AGENT_MAX_CALLS = "agent_max_calls"
    COST_BUDGET = "cost_budget"
    LATENCY_BUDGET = "latency_budget"
    USER_CANCELLED = "user_cancelled"
    DRY_RUN_EXCEEDS_BUDGET = "dry_run_exceeds_budget"


@dataclass(frozen=True)
class BudgetSnapshot:
    running_spend_usd: float
    elapsed_seconds: float
    max_cost_usd: float | None
    max_latency_seconds: int | None
    top_candidate_unchanged_rounds: int = 0
    judge_agreement_delta: float = 1.0
    new_evidence_yield: float = 1.0
    branch_outcome_spread: float = 1.0
    candidate_score_gap: float = 0.0
    agent_calls: int = 0
    agent_max_calls: int | None = None
    cancelled: bool = False


def cost_exceeded(snapshot: BudgetSnapshot) -> bool:
    if snapshot.max_cost_usd is None:
        return False
    return snapshot.running_spend_usd >= snapshot.max_cost_usd


def latency_exceeded(snapshot: BudgetSnapshot) -> bool:
    if snapshot.max_latency_seconds is None:
        return False
    return snapshot.elapsed_seconds >= snapshot.max_latency_seconds


def dry_run_allowed(estimated_usd: float, max_cost_usd: float | None) -> bool:
    if max_cost_usd is None:
        return True
    return estimated_usd <= max_cost_usd


def evaluate_stop_conditions(snapshot: BudgetSnapshot) -> list[StopReason]:
    """Reusable checks from master doc §19.2."""
    reasons: list[StopReason] = []
    if snapshot.cancelled:
        reasons.append(StopReason.USER_CANCELLED)
    if cost_exceeded(snapshot):
        reasons.append(StopReason.COST_BUDGET)
    if latency_exceeded(snapshot):
        reasons.append(StopReason.LATENCY_BUDGET)
    if snapshot.top_candidate_unchanged_rounds >= 3:
        reasons.append(StopReason.TOP_CANDIDATE_UNCHANGED)
    if snapshot.judge_agreement_delta < 0.02:
        reasons.append(StopReason.JUDGE_AGREEMENT_STABLE)
    if snapshot.new_evidence_yield < 0.05:
        reasons.append(StopReason.EVIDENCE_YIELD_LOW)
    if snapshot.branch_outcome_spread < 0.05:
        reasons.append(StopReason.BRANCH_OUTCOMES_CONVERGED)
    if snapshot.candidate_score_gap >= 0.25:
        reasons.append(StopReason.SCORE_GAP_DECISIVE)
    if snapshot.agent_max_calls is not None and snapshot.agent_calls >= snapshot.agent_max_calls:
        reasons.append(StopReason.AGENT_MAX_CALLS)
    return reasons
