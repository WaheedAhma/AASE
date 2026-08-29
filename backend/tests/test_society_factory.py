from __future__ import annotations

from app.schemas.contracts import ProblemSpec
from app.services.society.factory import build_society
from app.services.society.judges import JudgeDiversityError, validate_judge_diversity
from app.services.society.router import count_by_role, counts_for


def _spec(profile: str = "fast", domain: str = "general", mode: str = "combined") -> ProblemSpec:
    return ProblemSpec(
        objective="Should we enter the market?",
        mode=mode,  # type: ignore[arg-type]
        domain=domain,
        requested_profile=profile,  # type: ignore[arg-type]
    )


def test_fast_profile_uses_mvp_floor_counts() -> None:
    spec = _spec("fast")
    agents = build_society(spec, "fast")
    tallies = count_by_role(agents)
    expected = counts_for("fast", spec)
    for role, n in expected.items():
        assert tallies[role] == n, role
    assert "orchestrator" not in {a.role for a in agents if not a.id.startswith("launch-")}


def test_standard_profile_mid_range_and_judge_diversity() -> None:
    spec = _spec("standard")
    agents = build_society(spec, "standard")
    tallies = count_by_role(agents)
    expected = counts_for("standard", spec)
    for role, n in expected.items():
        assert tallies[role] == n, role
    validate_judge_diversity(agents, "standard")
    judges = [a for a in agents if a.role == "judge"]
    assert len({a.model_family for a in judges}) >= 2


def test_social_profile_adds_population_agents() -> None:
    spec = _spec("social")
    agents = build_society(spec, "social")
    assert count_by_role(agents)["population"] == 15


def test_judge_diversity_rejects_single_family() -> None:
    spec = _spec("standard")
    agents = build_society(spec, "standard")
    for agent in agents:
        if agent.role == "judge":
            agent.model_family = "family-a"
    try:
        validate_judge_diversity(agents, "standard")
        raise AssertionError("expected JudgeDiversityError")
    except JudgeDiversityError:
        pass
