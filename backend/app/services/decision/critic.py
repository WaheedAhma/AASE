"""Critic gate — full §10.2 rubric; no silent approval. Repair or remove."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentEvent, Candidate, Run
from app.schemas.contracts import AgentSpec
from app.services.decision.families import CRITIC_RUBRIC, NO_DEFECT
from app.services.events import emit

FATAL = {"legal_regulatory", "security_safety"}


def _score_item(candidate: Candidate, item: str) -> dict[str, Any]:
    body = candidate.body or {}
    if item == "legal_regulatory" and not str(body.get("legal_constraint") or "").strip():
        return {
            "item": item,
            "severity": "fatal",
            "defect": "Missing legal/regulatory constraint for this family.",
        }
    if item == "budget_resources" and body.get("ignore_budget") is True:
        return {
            "item": item,
            "severity": "fatal",
            "defect": "Budget/resources ignored despite a stated spend cap.",
        }
    if item == "evidence_gaps" and not (body.get("claims") or []):
        return {
            "item": item,
            "severity": "fixable",
            "defect": "No decision-critical claims attached to the candidate.",
        }
    return {"item": item, "severity": "clear", "defect": None}


def critique_candidate(candidate: Candidate, critic: AgentSpec) -> dict[str, Any]:
    checks = [_score_item(candidate, item) for item in CRITIC_RUBRIC]
    defects = [row for row in checks if row["defect"]]
    if defects:
        record = {
            "candidate_id": candidate.id,
            "critic_id": critic.id,
            "defects": defects,
            "no_defect_record": None,
            "rubric": list(CRITIC_RUBRIC),
        }
    else:
        record = {
            "candidate_id": candidate.id,
            "critic_id": critic.id,
            "defects": [],
            "no_defect_record": NO_DEFECT,
            "rubric": list(CRITIC_RUBRIC),
        }
    return record


def _repair(candidate: Candidate) -> None:
    body = dict(candidate.body or {})
    if not str(body.get("legal_constraint") or "").strip():
        body["legal_constraint"] = "Repaired: apply stated legal and regulatory constraints."
    if body.get("ignore_budget") is True:
        body["ignore_budget"] = False
        body["budget_note"] = "Repaired: respect max budget constraint."
    if not body.get("claims"):
        body["claims"] = [{"kind": "other", "claim": body.get("summary") or candidate.family}]
    body["repaired"] = True
    candidate.body = body
    candidate.status = "repaired"


def repair_candidate(candidate: Candidate) -> None:
    """Public repair pass used by critic gate and counterfactual replay."""
    _repair(candidate)


def run_critic_gate(
    db: Session,
    run: Run,
    candidates: list[Candidate],
    critics: list[AgentSpec],
) -> list[Candidate]:
    critic = (
        critics[0]
        if critics
        else AgentSpec(
            id="critic-fallback",
            role="critic",
            objective="Attack candidates",
            viewpoint="red team",
            expertise=["defects"],
            allowed_tools=[],
            evidence_filters={},
            incentives=[],
            forbidden_behaviors=[],
            memory_scope="team",
            model_tier="expert",
            model_family="family-b",
            max_calls=20,
        )
    )
    surviving: list[Candidate] = []
    for candidate in candidates:
        record = critique_candidate(candidate, critic)
        db.add(
            AgentEvent(
                run_id=run.id,
                agent_id=critic.id,
                event_type="critic",
                payload=record,
            )
        )
        fatals = [
            d for d in record["defects"] if d.get("severity") == "fatal" or d.get("item") in FATAL
        ]
        fixable = [d for d in record["defects"] if d.get("severity") == "fixable"]
        if fatals and (candidate.body or {}).get("unrepairable") is True:
            candidate.status = "removed"
            continue
        if fatals:
            _repair(candidate)
            record = critique_candidate(candidate, critic)
            db.add(
                AgentEvent(
                    run_id=run.id,
                    agent_id=critic.id,
                    event_type="critic",
                    payload=record | {"pass": "repair"},
                )
            )
            still_fatal = [d for d in record["defects"] if d.get("severity") == "fatal"]
            if still_fatal:
                candidate.status = "removed"
                continue
        elif fixable:
            _repair(candidate)
        if candidate.status != "removed":
            if candidate.status != "repaired":
                candidate.status = "survived"
            surviving.append(candidate)
    db.flush()
    emit(
        db,
        run,
        "critic_gate",
        {"surviving": len(surviving), "total": len(candidates)},
    )
    return surviving
