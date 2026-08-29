"""Required product-launch candidate families. Master doc §10.1."""

from __future__ import annotations

LAUNCH_FAMILIES: tuple[str, ...] = (
    "launch_now",
    "staged_launch",
    "price_change",
    "partnership",
    "delay_and_learn",
    "do_not_launch",
    "hybrid_controlled_beta",
)

EXTRA_FAMILIES: tuple[str, ...] = (
    "regional_pilot",
    "enterprise_only",
    "self_serve_plg",
    "reseller_channel",
    "wait_for_regulator",
    "cost_plus_pricing",
)

CRITIC_RUBRIC: tuple[str, ...] = (
    "hidden_assumptions",
    "evidence_gaps",
    "operational_feasibility",
    "budget_resources",
    "legal_regulatory",
    "stakeholder_backlash",
    "security_safety",
    "second_order_effects",
    "dependency_fragility",
    "reversibility_rollback",
)

NO_DEFECT = (
    "no defect found under tests schema-validation/evidence-ids/"
    "budget-arithmetic/legal-scan/feasibility-check"
)
