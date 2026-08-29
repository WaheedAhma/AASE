"""AgentSpec factory — generic role classes plus launch presets. Master doc §8.1–8.3."""

from __future__ import annotations

from collections import Counter
from uuid import uuid4

from app.schemas.contracts import AgentSpec, ProblemSpec, Profile
from app.services.society.presets import FIRST_SLICE, FULL_ROSTER
from app.services.society.router import counts_for, use_first_slice_roster, use_full_launch_roster

_ROLE_VIEW = {
    "research": "evidence collector who does not re-run identical full searches",
    "domain_expert": "professional analyst with a distinct viewpoint",
    "population": "affected stakeholder representative",
    "proposer": "strategy designer who must invent a different family, not a rewrite",
    "critic": "red team looking for defects and unsupported claims",
    "verifier": "claim checker who prefers deterministic tests before LLM judgment",
    "judge": "blind scorer who never sees agent identity or popularity",
    "synthesizer": "author of the final pack from structured artifacts only",
    "orchestrator": "run controller",
}

_JUDGE_FAMILIES = ("family-a", "family-b")


def _generic(role: str, index: int, *, family: str | None = None) -> AgentSpec:
    judge_family = family or ("family-a" if index % 2 == 0 else "family-b")
    model_family = judge_family if role == "judge" else "family-a"
    tier = "micro" if role in {"research", "population"} else "standard"
    if role in {"critic", "verifier", "synthesizer"}:
        tier = "expert"
    if role == "judge":
        tier = "standard" if model_family == "family-a" else "expert"
    return AgentSpec(
        id=f"{role}-{index:02d}-{uuid4().hex[:6]}",
        role=role,
        objective=f"Perform the {role.replace('_', ' ')} responsibility for this run.",
        viewpoint=_ROLE_VIEW.get(role, role),
        expertise=[role.replace("_", " ")],
        allowed_tools=["context_pack"],
        evidence_filters={},
        incentives=["ground every factual claim in evidence_refs"],
        forbidden_behaviors=[
            "never emit a raw success probability",
            "never execute real-world actions",
            "do not read another agent's private memory",
        ],
        memory_scope="private" if role in {"judge", "research"} else "team",
        model_tier=tier,  # type: ignore[arg-type]
        model_family=model_family,
        max_calls=3 if role == "judge" else 4,
        duplicate_output_kill_threshold=3,
    )


def build_society(
    spec: ProblemSpec,
    profile: Profile | str,
    *,
    run_seed: str | None = None,
) -> list[AgentSpec]:
    """Instantiate generic roles to profile counts, substituting launch presets when applicable."""
    _ = run_seed
    needed = counts_for(profile, spec)
    agents: list[AgentSpec] = []
    used: Counter[str] = Counter()

    specialists: tuple[AgentSpec, ...]
    if use_full_launch_roster(profile, spec):
        specialists = FULL_ROSTER
    elif use_first_slice_roster(profile, spec):
        specialists = FIRST_SLICE
    else:
        specialists = ()
    for preset in specialists:
        agents.append(preset.model_copy(deep=True))
        used[preset.role] += 1

    for role, target in needed.items():
        n = used[role]
        while n < target:
            extra = None
            if role == "judge":
                extra = _JUDGE_FAMILIES[n % len(_JUDGE_FAMILIES)]
            agents.append(_generic(role, n, family=extra))
            n += 1
            used[role] = n
    return agents
