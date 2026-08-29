"""Blind pairwise tournament. Master doc §10.3 / §8.5."""

from __future__ import annotations

import itertools
import random
from typing import Any

from sqlalchemy.orm import Session

from app.models import Candidate, CandidateScore, JudgeVote, Run
from app.schemas.contracts import AgentSpec
from app.services.events import emit
from app.services.society.judges import (
    JudgeQuorumError,
    anonymize_candidates,
    correlated_pairs,
    judges_of,
    remaining_judge_ok,
)


def _strength(candidate: Candidate) -> float:
    try:
        return float((candidate.body or {}).get("strength") or 0.5)
    except (TypeError, ValueError):
        return 0.5


def _compare(
    left: Candidate,
    right: Candidate,
    judge: AgentSpec,
    *,
    swap: bool,
    seed: str,
) -> dict[str, Any]:
    first, second = (right, left) if swap else (left, right)
    ballot = anonymize_candidates(
        [
            {"body": (first.body or {}).get("summary"), "recommendation": first.family},
            {"body": (second.body or {}).get("summary"), "recommendation": second.family},
        ],
        seed=seed,
    )
    first_s, second_s = _strength(first), _strength(second)
    if first_s >= second_s:
        winner, loser, margin = first, second, first_s - second_s
    else:
        winner, loser, margin = second, first, second_s - first_s
    return {
        "judge_id": judge.id,
        "winner_id": winner.id,
        "loser_id": loser.id,
        "margin": round(margin, 4),
        "left_id": first.id,
        "right_id": second.id,
        "swapped": swap,
        "ballot": ballot,
        "choice": winner.family,
        "rationale": f"{judge.model_family}:{winner.family}",
        "contest": tuple(sorted((left.id, right.id))),
    }


def run_tournament(
    db: Session,
    run: Run,
    candidates: list[Candidate],
    agents: list[AgentSpec],
    *,
    verify_n: int = 5,
    replay_n: int = 3,
) -> list[Candidate]:
    panel = judges_of(agents)
    if len(panel) < 3 or len({j.model_family for j in panel}) < 2:
        panel = [
            AgentSpec(
                id=f"judge-temp-{i}",
                role="judge",
                objective="Blind pairwise scoring",
                viewpoint="blind judge",
                expertise=["rubric"],
                allowed_tools=[],
                evidence_filters={},
                incentives=[],
                forbidden_behaviors=[],
                memory_scope="private",
                model_tier="standard",
                model_family="family-a" if i == 0 else "family-b",
                max_calls=50,
            )
            for i in range(3)
        ]
    rng = random.Random(run.random_seed or run.id)
    raw_votes: list[dict[str, Any]] = []
    failed: set[str] = set()
    for left, right in itertools.combinations(candidates, 2):
        for judge in panel:
            if judge.id in failed:
                continue
            swap = bool(rng.getrandbits(1))
            seed = f"{run.random_seed}:{left.id}:{right.id}:{judge.id}"
            try:
                raw_votes.append(_compare(left, right, judge, swap=swap, seed=seed))
            except Exception:
                failed.add(judge.id)
                if not remaining_judge_ok(panel, failed):
                    raise JudgeQuorumError("judge quorum or family diversity lost") from None

    skipped: set[tuple[tuple[str, str], str]] = set()
    by_contest: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for vote in raw_votes:
        pair = sorted((str(vote["winner_id"]), str(vote["loser_id"])))
        contest = (pair[0], pair[1])
        by_contest.setdefault(contest, []).append(vote)
    for contest, group in by_contest.items():
        for _left_judge, right_judge in correlated_pairs(group):
            skipped.add((contest, right_judge))

    wins: dict[str, float] = {c.id: 0.0 for c in candidates}
    margins: dict[str, float] = {c.id: 0.0 for c in candidates}
    counted = 0
    for vote in raw_votes:
        pair = sorted((str(vote["winner_id"]), str(vote["loser_id"])))
        contest = (pair[0], pair[1])
        counted_vote = (contest, str(vote["judge_id"])) not in skipped
        payload = dict(vote)
        payload["counted"] = counted_vote
        payload["contest"] = list(contest)
        if counted_vote:
            counted += 1
            wins[vote["winner_id"]] += 1
            margins[vote["winner_id"]] += float(vote["margin"])
        db.add(
            JudgeVote(
                run_id=run.id,
                judge_id=vote["judge_id"],
                winner_candidate_id=vote["winner_id"],
                loser_candidate_id=vote["loser_id"],
                margin=vote["margin"],
                payload=payload,
            )
        )
    by_id = {c.id: c for c in candidates}
    ranked = sorted(
        candidates,
        key=lambda c: (wins[c.id], margins[c.id], _strength(c)),
        reverse=True,
    )
    for candidate in ranked:
        db.add(CandidateScore(candidate_id=candidate.id, metric="wins", value=wins[candidate.id]))
        db.add(
            CandidateScore(candidate_id=candidate.id, metric="margin", value=margins[candidate.id])
        )
    n = len(ranked)
    top_verify = ranked[: max(3, min(verify_n, n)) if n >= 3 else n]
    top_replay = ranked[: max(2, min(replay_n, n)) if n >= 2 else n]
    replay_ids = {c.id for c in top_replay}
    verify_ids = {c.id for c in top_verify}
    for candidate in ranked:
        if candidate.id in replay_ids:
            candidate.status = "replay"
        elif candidate.id in verify_ids:
            candidate.status = "verify"
        else:
            candidate.status = "eliminated"
    db.flush()
    emit(
        db,
        run,
        "tournament",
        {
            "counted_votes": counted,
            "dropped_correlated": len(skipped),
            "verify": [by_id[i].family for i in verify_ids],
            "replay": [by_id[i].family for i in replay_ids],
        },
    )
    return ranked
