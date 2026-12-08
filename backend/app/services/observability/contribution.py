"""Factual per-agent contribution assembled from persisted run rows. No LLM."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentEvent, Candidate, Claim, FinalOutput, JudgeVote, ModelCall, Run
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.observability.execution import EXECUTION_EVENT
from app.services.observability.live import LIFECYCLE_EVENTS
from app.services.observability.performance import (
    _execution_block,
    _evidence_from_pack,
    _model_block,
    _spec_map,
)
from app.services.society.persistent_memory import MEMORY_RETRIEVAL_EVENT
from app.services.state_machine import TERMINAL, RunState

# Meaningful contribution events. Everything else is reported separately or ignored.
MEANINGFUL_EVENT_TYPES = frozenset(
    {"exploration", "conversation", "proposal", "critic", "steer"}
)
EXCLUDED_FROM_MEANINGFUL = frozenset(
    {
        COMMUNICATION_EVENT,
        EXECUTION_EVENT,
        MEMORY_RETRIEVAL_EVENT,
        "context_pack",
        "blind_ballot",
        *LIFECYCLE_EVENTS,
    }
)

CONTRIBUTION_FORMULA = (
    "contribution_units = meaningful_activity_events + unique_evidence_refs "
    "+ proposal_count + critique_count. "
    "contribution_percentage = 100 * agent_units / sum(units) when the run is terminal "
    "and sum(units) > 0; otherwise null. "
    "Each addend is a raw persisted count (weight 1). "
    "Communication, execution time, memory retrieval, lifecycle, context_pack, "
    "and blind_ballot are not addends."
)
QUALITY_FORMULA = (
    "observed_quality_score = 100 * supported_matched_claims / ledger_matched_claims "
    "when the run is terminal and at least one exploration finding text equals a "
    "claim-ledger row for this run; otherwise null."
)
QUALITY_INSUFFICIENT = "Insufficient verified outcome data for a quality score."


def _is_terminal(state: str | None) -> bool:
    try:
        return RunState(state or "") in TERMINAL
    except ValueError:
        return False


def _proposal_message_id(payload: dict[str, Any]) -> str | None:
    raw = payload.get("message_id")
    if raw:
        return str(raw)
    nested = payload.get("payload")
    if isinstance(nested, dict) and nested.get("message_id"):
        return str(nested.get("message_id"))
    return None


def _exploration_claims(payload: dict[str, Any]) -> tuple[list[str], set[str]]:
    findings = payload.get("findings")
    texts: list[str] = []
    refs: set[str] = set()
    if not isinstance(findings, list):
        return texts, refs
    for item in findings:
        if not isinstance(item, dict):
            continue
        text = str(item.get("claim") or "").strip()
        if text:
            texts.append(text)
        for ref in item.get("evidence_refs") or []:
            refs.add(str(ref))
    return texts, refs


def _allocate_percentages(weights: list[int]) -> list[float | None]:
    total = sum(weights)
    if total <= 0:
        return [None] * len(weights)
    raw = [w * 100.0 / total for w in weights]
    rounded = [round(value, 1) for value in raw]
    drift = round(100.0 - sum(rounded), 1)
    index = max(range(len(weights)), key=lambda i: (weights[i], -i))
    rounded[index] = round(rounded[index] + drift, 1)
    return rounded


def _limitations(
    *,
    terminal: bool,
    ledger_matched: int,
    decision_proven: bool,
    has_output: bool,
) -> list[str]:
    rows = [
        "Contribution uses persisted event and row counts only; it is not intelligence or skill.",
        "Communication, execution duration, memory retrieval, and lifecycle events are excluded from contribution_units.",
        "Quality uses the claim ledger, which stores candidate claims, not every exploration finding.",
    ]
    if not terminal:
        rows.append("Percentages and quality scores are withheld until the run reaches a terminal state.")
    if ledger_matched == 0:
        rows.append(QUALITY_INSUFFICIENT)
    if not has_output:
        rows.append("No DecisionPack/FinalOutput is recorded, so selected-proposal influence cannot be proven.")
    elif not decision_proven:
        rows.append("Decision influence is set only when a proposal message is linked to the selected candidate family.")
    return rows


def _score_explanation(card: dict[str, Any], terminal: bool) -> str:
    contrib = card["contribution"]
    activity = contrib["activity"]["meaningful_event_count"]
    refs = contrib["evidence"]["evidence_ref_count"]
    proposals = contrib["proposals"]["count"]
    critiques = contrib["critiques"]["count"]
    verified = contrib["verification"]["supported"]
    parts = [
        f"{activity} meaningful activity events",
        f"{refs if refs is not None else 0} unique evidence references",
        f"{proposals} proposals",
        f"{critiques} critiques",
    ]
    if verified is not None:
        parts.append(f"{verified} claim-ledger supported matches")
    if not terminal:
        return (
            "Contribution is still being calculated from partial persisted data. "
            + "; ".join(parts)
            + "."
        )
    pct = card.get("contribution_percentage")
    quality = card.get("observed_quality_score")
    head = []
    if pct is None:
        head.append("contribution_percentage is null because the comparable unit total is 0")
    else:
        head.append(f"contribution_percentage {pct}% from contribution_units={card['contribution_units']}")
    if quality is None:
        head.append(QUALITY_INSUFFICIENT)
    else:
        head.append(
            f"observed_quality_score {quality} = 100 * supported / ledger-matched exploration claims"
        )
    return " ".join(head) + ". Counts: " + "; ".join(parts) + "."


def build_run_agent_contribution(db: Session, run: Run) -> dict[str, Any]:
    specs = _spec_map(db, run.id)
    terminal = _is_terminal(run.state)
    events = (
        db.query(AgentEvent)
        .filter(AgentEvent.run_id == run.id)
        .order_by(AgentEvent.created_at.asc())
        .all()
    )
    candidates = db.query(Candidate).filter(Candidate.run_id == run.id).all()
    claims = db.query(Claim).filter(Claim.run_id == run.id).all()
    votes = db.query(JudgeVote).filter(JudgeVote.run_id == run.id).all()
    outputs = (
        db.query(FinalOutput)
        .filter(FinalOutput.run_id == run.id)
        .order_by(FinalOutput.created_at.desc())
        .all()
    )
    calls = db.query(ModelCall).filter(ModelCall.run_id == run.id).all()

    claim_status: dict[str, str] = {}
    for row in claims:
        payload = dict(row.payload or {})
        text = str(payload.get("claim") or "").strip()
        status = str(payload.get("status") or "")
        if text:
            claim_status[text] = status

    selected_family: str | None = None
    if outputs:
        rec = str((outputs[0].payload or {}).get("recommendation") or "").strip()
        if rec and rec != "No stable recommendation":
            selected_family = rec

    by_type: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    comm_sent: dict[str, int] = defaultdict(int)
    comm_recv: dict[str, int] = defaultdict(int)
    executions: dict[str, list[AgentEvent]] = defaultdict(list)
    packs: dict[str, list[dict[str, Any]]] = defaultdict(list)
    explorations: dict[str, list[dict[str, Any]]] = defaultdict(list)
    proposal_ids: dict[str, set[str]] = defaultdict(set)

    for row in events:
        agent_id = str(row.agent_id) if row.agent_id else ""
        payload = dict(row.payload or {})
        if row.event_type == COMMUNICATION_EVENT:
            if agent_id:
                comm_sent[agent_id] += 1
            receiver = payload.get("receiver")
            if receiver:
                comm_recv[str(receiver)] += 1
            continue
        if row.event_type == EXECUTION_EVENT:
            if agent_id:
                executions[agent_id].append(row)
            continue
        if agent_id:
            by_type[agent_id][row.event_type] += 1
            if row.event_type == "context_pack":
                packs[agent_id].append(payload)
            if row.event_type == "exploration":
                explorations[agent_id].append(payload)
            if row.event_type == "proposal":
                mid = _proposal_message_id(payload)
                if mid:
                    proposal_ids[agent_id].add(mid)

    calls_by_agent: dict[str, list[ModelCall]] = defaultdict(list)
    for row in calls:
        if row.agent_id:
            calls_by_agent[str(row.agent_id)].append(row)

    candidate_by_msg: dict[str, Candidate] = {}
    for cand in candidates:
        mid = str((cand.body or {}).get("proposal_message_id") or "")
        if mid:
            candidate_by_msg[mid] = cand

    drafts: list[dict[str, Any]] = []
    for agent_id, info in specs.items():
        types = dict(by_type.get(agent_id, {}))
        meaningful = sum(types.get(name, 0) for name in MEANINGFUL_EVENT_TYPES)
        chunk_total = 0
        source_total = 0
        for payload in packs.get(agent_id, []):
            chunks, sources = _evidence_from_pack(payload)
            chunk_total += chunks
            source_total += sources
        finding_texts: list[str] = []
        refs: set[str] = set()
        for payload in explorations.get(agent_id, []):
            texts, found_refs = _exploration_claims(payload)
            finding_texts.extend(texts)
            refs.update(found_refs)
        explored = agent_id in explorations
        matched = [text for text in finding_texts if text in claim_status]
        supported = sum(1 for text in matched if claim_status[text] == "supported")
        contradicted = sum(1 for text in matched if claim_status[text] == "contradicted")
        unknown = sum(1 for text in matched if claim_status[text] == "unknown")
        selected_ids: list[str] = []
        for mid in proposal_ids.get(agent_id, set()):
            cand = candidate_by_msg.get(mid)
            if cand is not None and selected_family and cand.family == selected_family:
                selected_ids.append(cand.id)
        votes_cast = sum(1 for vote in votes if vote.judge_id == agent_id)
        units = meaningful + (len(refs) if explored else 0) + types.get("proposal", 0) + types.get("critic", 0)
        verification_available = bool(matched)
        card = {
            "agent_id": agent_id,
            "role": info.get("role"),
            "contribution_units": units,
            "observed_quality_score": None,
            "contribution_percentage": None,
            "contribution": {
                "activity": {
                    "meaningful_event_count": meaningful,
                    "event_types": {
                        name: types.get(name, 0) for name in sorted(MEANINGFUL_EVENT_TYPES)
                    },
                },
                "evidence": {
                    "context_pack_count": types.get("context_pack", 0),
                    "context_chunk_count": chunk_total,
                    "context_source_count": source_total,
                    "evidence_ref_count": len(refs) if explored else None,
                    "finding_count": len(finding_texts) if explored else None,
                },
                "proposals": {
                    "count": types.get("proposal", 0),
                    "linked_candidate_count": len(proposal_ids.get(agent_id, set())),
                },
                "critiques": {"count": types.get("critic", 0)},
                "verification": {
                    "finding_count": len(finding_texts) if explored else None,
                    "ledger_matched": len(matched) if verification_available else None,
                    "supported": supported if verification_available else None,
                    "unsupported": unknown if verification_available else None,
                    "contradicted": contradicted if verification_available else None,
                },
                "decision_influence": {
                    "proven": bool(selected_ids),
                    "selected_candidate_count": len(selected_ids) if outputs else None,
                    "selected_candidate_ids": selected_ids,
                    "votes_cast": votes_cast,
                },
                "communication": {
                    "sent": comm_sent.get(agent_id, 0),
                    "received": comm_recv.get(agent_id, 0),
                },
                "execution": _execution_block(executions.get(agent_id, [])),
                "model": _model_block(calls_by_agent.get(agent_id, [])),
            },
        }
        if terminal and verification_available:
            card["observed_quality_score"] = round(100.0 * supported / len(matched), 1)
        drafts.append(card)

    weights = [int(item["contribution_units"]) for item in drafts]
    percents = _allocate_percentages(weights) if terminal else [None] * len(drafts)
    agents_out: list[dict[str, Any]] = []
    for card, percent in zip(drafts, percents, strict=True):
        card["contribution_percentage"] = percent
        proven = bool(card["contribution"]["decision_influence"]["proven"])
        matched = card["contribution"]["verification"]["ledger_matched"] or 0
        card["score_explanation"] = _score_explanation(card, terminal)
        card["limitations"] = _limitations(
            terminal=terminal,
            ledger_matched=int(matched),
            decision_proven=proven,
            has_output=bool(outputs),
        )
        card["formulas"] = {
            "contribution": CONTRIBUTION_FORMULA,
            "observed_quality_score": QUALITY_FORMULA,
        }
        agents_out.append(card)

    return {
        "run_id": run.id,
        "run_state": run.state,
        "terminal": terminal,
        "formulas": {
            "contribution": CONTRIBUTION_FORMULA,
            "observed_quality_score": QUALITY_FORMULA,
        },
        "agents": agents_out,
        "summary": {
            "run_id": run.id,
            "agent_count": len(specs),
            "agents_with_contribution_units": sum(
                1 for item in agents_out if item["contribution_units"] > 0
            ),
            "contribution_unit_total": sum(weights),
            "percentages_available": terminal and sum(weights) > 0,
            "quality_scores_available": any(
                item["observed_quality_score"] is not None for item in agents_out
            ),
        },
    }


def build_agent_contribution(db: Session, run: Run, agent_id: str) -> dict[str, Any] | None:
    pack = build_run_agent_contribution(db, run)
    match = next((row for row in pack["agents"] if row["agent_id"] == agent_id), None)
    if match is None:
        return None
    return {
        "run_id": run.id,
        "run_state": pack["run_state"],
        "terminal": pack["terminal"],
        "formulas": pack["formulas"],
        "agent": match,
    }
