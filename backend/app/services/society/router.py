"""Rule-based Adaptive Router stub — mode/profile → role-class counts. Master doc §8.1."""

from __future__ import annotations

from collections.abc import Mapping

from app.schemas.contracts import ProblemSpec, Profile

GENERIC_ROLES = (
    "research",
    "domain_expert",
    "population",
    "proposer",
    "critic",
    "verifier",
    "judge",
    "synthesizer",
)

# Mid-or-floor of the MVP ranges. Fast stays at the floor; Standard near the middle.
_COUNTS: dict[str, dict[str, int]] = {
    "fast": {
        "research": 4,
        "domain_expert": 4,
        "population": 0,
        "proposer": 4,
        "critic": 4,
        "verifier": 3,
        "judge": 3,
        "synthesizer": 1,
    },
    "standard": {
        "research": 6,
        "domain_expert": 8,
        "population": 0,
        "proposer": 6,
        "critic": 6,
        "verifier": 4,
        "judge": 4,
        "synthesizer": 1,
    },
    "deep": {
        "research": 8,
        "domain_expert": 12,
        "population": 0,
        "proposer": 8,
        "critic": 8,
        "verifier": 5,
        "judge": 5,
        "synthesizer": 1,
    },
    "social": {
        "research": 6,
        "domain_expert": 8,
        "population": 15,
        "proposer": 6,
        "critic": 6,
        "verifier": 4,
        "judge": 4,
        "synthesizer": 1,
    },
}

_MODE_SCALE = {
    "predict": 0.75,
    "research": 0.75,
    "solve": 1.0,
    "strategy": 1.0,
    "risk": 1.0,
    "combined": 1.0,
}


def counts_for(profile: Profile | str, spec: ProblemSpec | None = None) -> dict[str, int]:
    table = dict(_COUNTS.get(str(profile), _COUNTS["standard"]))
    scale = 1.0
    if spec is not None:
        scale = _MODE_SCALE.get(spec.mode, 1.0)
    if scale < 1.0:
        for role in ("research", "domain_expert", "proposer", "critic"):
            table[role] = max(3, int(table[role] * scale))
        table["population"] = 0
    return table


def is_product_launch(spec: ProblemSpec) -> bool:
    domain = spec.domain.strip().lower().replace("-", "_")
    return domain == "product_launch" and spec.mode in {"combined", "solve"}


def use_full_launch_roster(profile: Profile | str, spec: ProblemSpec) -> bool:
    return is_product_launch(spec) and str(profile) in {"standard", "deep", "social"}


def use_first_slice_roster(profile: Profile | str, spec: ProblemSpec) -> bool:
    return is_product_launch(spec) and not use_full_launch_roster(profile, spec)


def count_by_role(agents: list[object]) -> Mapping[str, int]:
    tallies: dict[str, int] = {role: 0 for role in GENERIC_ROLES}
    for agent in agents:
        role = getattr(agent, "role", "")
        if role in tallies:
            tallies[role] += 1
    return tallies
