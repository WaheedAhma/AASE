"""Explicit WorldState shocks. Master doc §12.1 / §29."""

from __future__ import annotations

import copy
import random

from app.schemas.contracts import ProblemSpec, Shock, WorldState
from app.services.society.router import is_product_launch

BASELINE = WorldState()

ADVERSE_LAUNCH: tuple[Shock, ...] = (
    Shock(variable="demand_index", before=1.0, after=0.85, description="demand −15%"),
    Shock(
        variable="regulator_delay_days",
        before=0,
        after=180,
        description="regulator response delayed 180 days",
    ),
    Shock(
        variable="competitor_enters_early",
        before=False,
        after=True,
        description="competitor enters early",
    ),
    Shock(variable="cost_index", before=1.0, after=1.2, description="cost +20%"),
    Shock(
        variable="critical_dependency_failed",
        before=False,
        after=True,
        description="critical dependency fails",
    ),
    Shock(variable="adoption_rate", before=1.0, after=0.7, description="adoption slows"),
    Shock(
        variable="supply_constrained",
        before=False,
        after=True,
        description="supply constraint appears",
    ),
)

OPTIMISTIC_LAUNCH: tuple[Shock, ...] = (
    Shock(variable="demand_index", before=1.0, after=1.12, description="demand +12%"),
    Shock(variable="cost_index", before=1.0, after=0.9, description="cost −10%"),
    Shock(variable="adoption_rate", before=1.0, after=1.15, description="adoption accelerates"),
)


def apply_shocks(state: WorldState, shocks: list[Shock]) -> WorldState:
    data = state.model_dump()
    applied: list[Shock] = list(state.shocks)
    for shock in shocks:
        data[shock.variable] = shock.after
        applied.append(shock)
    data["shocks"] = [row.model_dump() for row in applied]
    return WorldState.model_validate(data)


def branches_for_profile(profile: str) -> list[str]:
    if profile == "fast":
        return ["Base", "Adverse"]
    return ["Base", "Optimistic", "Adverse"]


def construct_world_states(
    spec: ProblemSpec,
    profile: str,
    *,
    seed: str,
) -> dict[str, WorldState]:
    rng = random.Random(seed)
    names = branches_for_profile(profile)
    states: dict[str, WorldState] = {"Base": copy.deepcopy(BASELINE)}
    if "Optimistic" in names:
        opt_shocks = list(OPTIMISTIC_LAUNCH if is_product_launch(spec) else OPTIMISTIC_LAUNCH[:2])
        if rng.random() < 0.5:
            opt_shocks.append(
                Shock(
                    variable="regulator_delay_days",
                    before=0,
                    after=0,
                    description="regulator on-time (sampled activation)",
                    sampled=True,
                )
            )
        states["Optimistic"] = apply_shocks(copy.deepcopy(BASELINE), opt_shocks)
    if "Adverse" in names:
        shocks = list(ADVERSE_LAUNCH if is_product_launch(spec) else ADVERSE_LAUNCH[:4])
        states["Adverse"] = apply_shocks(copy.deepcopy(BASELINE), shocks)
    return {name: states[name] for name in names}
