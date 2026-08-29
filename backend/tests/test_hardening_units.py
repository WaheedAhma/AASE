from app.services.budget import BudgetSnapshot, StopReason, evaluate_stop_conditions
from app.services.society.router import GENERIC_ROLES, counts_for
from app.services.trust_gate.canonical import sha256_text


def test_router_roles_and_stop_rules_and_snapshot_fingerprint() -> None:
    counts = counts_for("fast")
    for role in GENERIC_ROLES:
        assert role in counts
    reasons = evaluate_stop_conditions(
        BudgetSnapshot(
            running_spend_usd=10,
            elapsed_seconds=1,
            max_cost_usd=5,
            max_latency_seconds=None,
        )
    )
    assert StopReason.COST_BUDGET in reasons
    left = sha256_text("Launch in Germany with a 2M EUR cap.")
    right = sha256_text("Launch in Germany with a 2M EUR cap.")
    assert left == right
    assert left != sha256_text("different")
