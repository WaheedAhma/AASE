"""Judge family diversity, anonymized ballots, correlation watch. Master doc §8.5."""

from __future__ import annotations

import random
from typing import Any

from app.schemas.contracts import AgentSpec, Profile


class JudgeDiversityError(ValueError):
    pass


def judges_of(agents: list[AgentSpec]) -> list[AgentSpec]:
    return [a for a in agents if a.role == "judge"]


def validate_judge_diversity(agents: list[AgentSpec], profile: Profile | str) -> None:
    panel = judges_of(agents)
    families = {a.model_family for a in panel}
    if str(profile) in {"standard", "deep", "social"}:
        if len(panel) < 3:
            raise JudgeDiversityError("Standard-or-heavier runs need at least 3 judges")
        if len(families) < 2:
            raise JudgeDiversityError("judges must span at least 2 model families")
    elif len(panel) >= 2 and len(families) < 2:
        raise JudgeDiversityError("judge panel must not be a single model family")


def anonymize_candidates(candidates: list[dict[str, Any]], *, seed: str) -> list[dict[str, Any]]:
    """Hide agent identity and popularity; shuffle order for blind scoring."""
    labelled: list[dict[str, Any]] = []
    for index, item in enumerate(candidates):
        labelled.append(
            {
                "option_id": f"option-{index + 1}",
                "body": item.get("body") or item.get("recommendation") or item.get("findings"),
            }
        )
    rng = random.Random(seed)
    rng.shuffle(labelled)
    return labelled


def remaining_judge_ok(panel: list[AgentSpec], failed_ids: set[str]) -> bool:
    """Continue only if quorum and model-family diversity remain. Master doc §23."""
    remaining = [agent for agent in panel if agent.id not in failed_ids]
    families = {agent.model_family for agent in remaining}
    quorum = max(2, (len(panel) + 1) // 2)
    return len(remaining) >= quorum and len(families) >= 2


class JudgeQuorumError(ValueError):
    pass


def correlated_pairs(
    votes: list[dict[str, Any]], *, threshold: float = 0.99
) -> list[tuple[str, str]]:
    """Highly correlated judges are not treated as independent votes."""
    pairs: list[tuple[str, str]] = []
    for i, left in enumerate(votes):
        for right in votes[i + 1 :]:
            if left.get("choice") == right.get("choice") and left.get("rationale") == right.get(
                "rationale"
            ):
                pairs.append((str(left.get("judge_id")), str(right.get("judge_id"))))
            _ = threshold
    return pairs
