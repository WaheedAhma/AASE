"""Cost dry-run estimator. Master doc §19.1.

Counts planned calls per stage/profile, estimates tokens, applies current
provider prices at runtime. These numbers are operational estimates, not a
published product SLA.
"""

from __future__ import annotations

from dataclasses import dataclass

from app.config import settings

STAGES = (
    "normalize",
    "route",
    "research",
    "trust_gate",
    "evidence",
    "society",
    "explore",
    "critic",
    "tournament",
    "verify",
    "replay",
    "synthesize",
)

# (calls, avg_input_tokens, avg_output_tokens) per stage by profile
_PROFILE_LOAD: dict[str, dict[str, tuple[int, int, int]]] = {
    "fast": {stage: (2, 800, 400) for stage in STAGES},
    "standard": {stage: (6, 1800, 700) for stage in STAGES},
    "deep": {stage: (12, 3200, 1200) for stage in STAGES},
    "social": {stage: (8, 2000, 800) for stage in STAGES},
}

_PROFILE_LOAD["fast"]["explore"] = (4, 1000, 500)
_PROFILE_LOAD["standard"]["explore"] = (16, 2200, 900)
_PROFILE_LOAD["standard"]["tournament"] = (12, 1500, 400)
_PROFILE_LOAD["deep"]["explore"] = (32, 3500, 1400)


@dataclass(frozen=True)
class StageEstimate:
    stage: str
    planned_calls: int
    input_tokens: int
    output_tokens: int
    usd: float


@dataclass(frozen=True)
class CostEstimate:
    profile: str
    stages: list[StageEstimate]
    total_calls: int
    total_input_tokens: int
    total_output_tokens: int
    estimated_usd: float
    input_price_per_m: float
    output_price_per_m: float


def _price() -> tuple[float, float]:
    return settings.price_input_usd_per_m, settings.price_output_usd_per_m


def estimate_run(profile: str = "standard") -> CostEstimate:
    table = _PROFILE_LOAD.get(profile, _PROFILE_LOAD["standard"])
    in_price, out_price = _price()
    stages: list[StageEstimate] = []
    for stage, (calls, tin, tout) in table.items():
        input_tokens = calls * tin
        output_tokens = calls * tout
        usd = (input_tokens / 1_000_000) * in_price + (output_tokens / 1_000_000) * out_price
        stages.append(
            StageEstimate(
                stage=stage,
                planned_calls=calls,
                input_tokens=input_tokens,
                output_tokens=output_tokens,
                usd=round(usd, 6),
            )
        )
    return CostEstimate(
        profile=profile,
        stages=stages,
        total_calls=sum(s.planned_calls for s in stages),
        total_input_tokens=sum(s.input_tokens for s in stages),
        total_output_tokens=sum(s.output_tokens for s in stages),
        estimated_usd=round(sum(s.usd for s in stages), 4),
        input_price_per_m=in_price,
        output_price_per_m=out_price,
    )
