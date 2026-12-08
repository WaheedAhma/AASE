"""Factual agent evidence/decision relationships from persisted rows. No LLM, no scores."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentEvent, Candidate, FinalOutput, JudgeVote, Run
from app.services.observability.performance import _spec_map
from app.services.state_machine import TERMINAL, RunState
from app.services.trust_gate.patterns import redact_secrets

MAX_EVIDENCE_IDS = 40
JUDGE_NOTE = (
    "JudgeVote.judge_id is a judge identity, not proven agent authorship. "
    "Votes do not prove authorship or decision influence."
)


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


def _finding_stats(payloads: list[dict[str, Any]]) -> tuple[int, int, list[str]]:
    finding_count = 0
    ref_total = 0
    unique: list[str] = []
    seen: set[str] = set()
    for payload in payloads:
        findings = payload.get("findings")
        if not isinstance(findings, list):
            continue
        for item in findings:
            if not isinstance(item, dict):
                continue
            finding_count += 1
            for ref in item.get("evidence_refs") or []:
                rid = redact_secrets(str(ref))
                if not rid:
                    continue
                ref_total += 1
                if rid not in seen:
                    seen.add(rid)
                    unique.append(rid)
    return finding_count, ref_total, unique


def _selected_family(output: FinalOutput | None) -> str | None:
    if output is None:
        return None
    rec = str((output.payload or {}).get("recommendation") or "").strip()
    if rec and rec != "No stable recommendation":
        return rec
    return None


def build_run_agent_impact(db: Session, run: Run) -> dict[str, Any]:
    specs = _spec_map(db, run.id)
    terminal = _is_terminal(run.state)
    events = (
        db.query(AgentEvent)
        .filter(AgentEvent.run_id == run.id)
        .order_by(AgentEvent.created_at.asc(), AgentEvent.id.asc())
        .all()
    )
    candidates = db.query(Candidate).filter(Candidate.run_id == run.id).all()
    votes = db.query(JudgeVote).filter(JudgeVote.run_id == run.id).all()
    output = (
        db.query(FinalOutput)
        .filter(FinalOutput.run_id == run.id)
        .order_by(FinalOutput.created_at.desc())
        .first()
    )
    selected_family = _selected_family(output) if terminal else None
    has_output = output is not None

    explorations: dict[str, list[dict[str, Any]]] = defaultdict(list)
    proposal_ids: dict[str, list[str]] = defaultdict(list)
    critique_count: dict[str, int] = defaultdict(int)
    for row in events:
        agent_id = str(row.agent_id) if row.agent_id else ""
        if not agent_id:
            continue
        payload = dict(row.payload or {})
        if row.event_type == "exploration":
            explorations[agent_id].append(payload)
        elif row.event_type == "proposal":
            mid = _proposal_message_id(payload)
            if mid:
                proposal_ids[agent_id].append(mid)
        elif row.event_type == "critic":
            critique_count[agent_id] += 1

    candidate_by_msg: dict[str, Candidate] = {}
    for cand in candidates:
        mid = str((cand.body or {}).get("proposal_message_id") or "")
        if mid:
            candidate_by_msg[mid] = cand

    agents_out: list[dict[str, Any]] = []
    for agent_id in sorted(specs.keys()):
        info = specs[agent_id]
        finding_count, ref_total, unique_refs = _finding_stats(explorations.get(agent_id, []))
        unique_count = len(unique_refs)
        shown_refs = unique_refs[:MAX_EVIDENCE_IDS]
        messages = proposal_ids.get(agent_id, [])
        linked: list[Candidate] = []
        seen_cand: set[str] = set()
        for mid in messages:
            cand = candidate_by_msg.get(mid)
            if cand is None or cand.id in seen_cand:
                continue
            seen_cand.add(cand.id)
            linked.append(cand)
        selected = [
            cand for cand in linked if selected_family and cand.family == selected_family
        ]
        proven = bool(terminal and selected)
        if not terminal:
            influence: bool | None = None
            selected_count: int | None = None
            match: bool | None = None
        elif not has_output:
            influence = None
            selected_count = None
            match = None
        else:
            influence = proven
            selected_count = len(selected)
            match = proven
        if proven:
            explanation = "A proposal from this agent is linked to the selected candidate."
        else:
            explanation = "No proven decision influence for this agent."
        votes_cast = sum(1 for vote in votes if vote.judge_id == agent_id)
        agents_out.append(
            {
                "agent_id": agent_id,
                "role": info.get("role"),
                "findings": {
                    "count": finding_count,
                    "evidence_ref_count": ref_total,
                    "unique_evidence_refs": unique_count,
                    "evidence_refs": shown_refs,
                },
                "proposals": {
                    "count": len(messages),
                    "linked_candidates": len(linked),
                    "linked_candidate_ids": [cand.id for cand in linked],
                },
                "critique": {"count": critique_count.get(agent_id, 0)},
                "decision": {
                    "linked_candidate_count": len(linked),
                    "selected_candidate_count": selected_count,
                    "selected_candidate_ids": [cand.id for cand in selected] if terminal else [],
                    "decision_influence": influence,
                    "explanation": explanation,
                },
                "judging": {
                    "votes_cast": votes_cast,
                    "agent_identity_proven": False,
                    "note": JUDGE_NOTE,
                },
                "final_output": {"recommendation_match": match},
            }
        )

    summary = {
        "agents_with_findings": sum(1 for row in agents_out if row["findings"]["count"] > 0),
        "agents_with_evidence": sum(1 for row in agents_out if row["findings"]["unique_evidence_refs"] > 0),
        "agents_with_proposals": sum(1 for row in agents_out if row["proposals"]["count"] > 0),
        "agents_with_linked_candidates": sum(
            1 for row in agents_out if row["proposals"]["linked_candidates"] > 0
        ),
        "agents_with_selected_candidates": sum(
            1
            for row in agents_out
            if (row["decision"]["selected_candidate_count"] or 0) > 0
        ),
        "total_evidence_refs": sum(row["findings"]["evidence_ref_count"] for row in agents_out),
        "total_proposals": sum(row["proposals"]["count"] for row in agents_out),
        "total_critiques": sum(row["critique"]["count"] for row in agents_out),
    }
    return {
        "run_id": run.id,
        "run_state": run.state,
        "terminal": terminal,
        "agents": agents_out,
        "summary": summary,
        "limitations": [
            "Impact reports persisted relationships only. It is not intelligence, quality, or a ranking.",
            JUDGE_NOTE,
            "Decision influence is true only when a proposal message links to a candidate whose family equals the FinalOutput recommendation, and only after the run is terminal.",
        ],
    }


def build_agent_impact(db: Session, run: Run, agent_id: str) -> dict[str, Any] | None:
    pack = build_run_agent_impact(db, run)
    match = next((row for row in pack["agents"] if row["agent_id"] == agent_id), None)
    if match is None:
        return None
    return {
        "run_id": run.id,
        "run_state": pack["run_state"],
        "terminal": pack["terminal"],
        "agent": match,
        "limitations": pack["limitations"],
    }
