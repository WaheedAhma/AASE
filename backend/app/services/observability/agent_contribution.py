"""Agent contribution transparency. Read-only composition of existing contribution records."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import FinalOutput, JudgeVote, Project, Run
from app.services.observability.comparison import MAX_LIMIT as COMPARISON_MAX, build_run_agent_comparison
from app.services.observability.contribution import CONTRIBUTION_FORMULA, build_run_agent_contribution
from app.services.observability.impact import JUDGE_NOTE, build_run_agent_impact
from app.services.observability.replay import MAX_LIMIT as REPLAY_MAX, build_agent_replay
from app.services.trust_gate.patterns import redact_secrets

NOTE = (
    "Agent contribution shows recorded contribution telemetry from the existing contribution builder. "
    "These are existing contribution inputs/telemetry, not newly calculated scores. "
    "It does not measure intelligence, ranking, or agent quality."
)
EVENT_NOTE = "Only observable contribution metadata is shown. Private reasoning and content are excluded."
PRIVACY_NOTE = "Only observable contribution metadata is shown. Private reasoning and content are excluded."
EVIDENCE_NOTE = "Evidence content is private; only observable references and counts are shown."
RELATED_NOTE = "Related observable decision records"
INFLUENCE_NOTE = "Decision influence is based on the existing recorded telemetry."
ADDEND_NOTE = "These are existing contribution inputs/telemetry, not newly calculated scores."
EMPTY_SELECT = "Select an agent to inspect contribution activity."
EMPTY_CONTRIBUTION = "No recorded contribution activity for this agent."
EMPTY_VOTING_RUN = "Voting information is not available for this run."
EMPTY_VOTING_AGENT = "No recorded voting activity for this agent."
EMPTY_VERIFICATION = "Verification information is not available for this run."
EMPTY_PERCENTAGE = "Contribution percentage is not available until the run has a terminal denominator."
EMPTY_AGENTS = "No recorded agents for this run."
EMPTY_RESULT = "Final result is not available yet."
RESULT_AVAILABLE = "Final result available"
LIVE_NOTE = "The run is still in progress. Contribution data may change."
CATEGORY_MAP = {
    "exploration": "activity",
    "conversation": "activity",
    "steer": "activity",
    "context_pack": "evidence",
    "proposal": "proposal",
    "critique": "critique",
    "critic": "critique",
    "final_output": "result",
    "result": "result",
}
TITLES = {
    "activity": "Observable activity",
    "evidence": "Observable evidence activity",
    "proposal": "Observable proposal activity",
    "critique": "Observable critique activity",
    "vote": "Observable voting activity",
    "verification": "Observable verification activity",
    "decision": "Related observable decision records",
    "result": "Result",
}


class ContributionNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _redact(value: Any) -> Any:
    if isinstance(value, str):
        return redact_secrets(value)
    return value


def _iso(value: Any) -> str | None:
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def _parse_ts(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def _in_range(stamp: str | None, start: datetime | None, end: datetime | None) -> bool:
    parsed = _parse_ts(stamp)
    if start is not None and (parsed is None or parsed < start):
        return False
    if end is not None and (parsed is None or parsed > end):
        return False
    return True


def _related_links(
    project_id: str,
    run_id: str,
    agent_id: str | None,
    event_id: str | None,
    has_result: bool,
) -> list[dict[str, str]]:
    base = f"/workspace/{project_id}/runs/{quote(run_id)}"
    agents = f"{base}/agents"
    q = f"?agent={quote(agent_id)}" if agent_id else ""
    links: list[dict[str, str]] = [{"label": "Final Run Result", "href": base}]
    if agent_id:
        links = [
            {"label": "Activity", "href": f"{agents}/activity{q}"},
            {"label": "Performance", "href": f"{agents}/performance{q}"},
            {"label": "Decision", "href": f"{agents}/decision{q}"},
            {"label": "Evidence & Data", "href": f"{agents}/evidence{q}"},
            {"label": "Trust", "href": f"{agents}/trust{q}"},
            {"label": "Comparison", "href": f"{agents}/comparison{q}"},
            {"label": "Replay", "href": f"{agents}/replay{q}"},
            {"label": "Final Run Result", "href": base},
        ]
    if event_id and agent_id:
        links.append(
            {
                "label": "View Event",
                "href": f"{agents}/replay?agent={quote(agent_id)}&event={quote(str(event_id))}",
            }
        )
    if has_result:
        links.append({"label": "View Final Result", "href": base})
    return links


def _timeline_row(item: dict[str, Any], agent_id: str | None) -> dict[str, Any] | None:
    event_type = str(item.get("type") or "")
    category = CATEGORY_MAP.get(event_type)
    if not category:
        return None
    event_id = item.get("event_id") or item.get("source_event_id")
    if not event_id:
        return None
    return {
        "timestamp": item.get("timestamp"),
        "category": category,
        "event_type": event_type,
        "title": TITLES.get(category, "Recorded activity"),
        "event_id": str(event_id),
        "agent_id": agent_id,
        "note": RELATED_NOTE,
        "related_event_id": str(event_id),
    }


def build_agent_contribution_transparency(
    db: Session,
    project: Project,
    run: Run,
    *,
    agent_id: str | None = None,
    event_id: str | None = None,
    from_ts: str | None = None,
    to_ts: str | None = None,
    limit: int = 200,
    offset: int = 0,
) -> dict[str, Any]:
    from app.services.observability.agent_activity import ActivityNotFound, build_agent_activity_workspace

    if run.project_id != project.id:
        raise ContributionNotFound("run not found")
    if event_id and not agent_id:
        raise ContributionNotFound("event not found for this agent")
    try:
        pack = build_agent_activity_workspace(db, project, run, agent_id=agent_id, event_id=event_id)
    except ActivityNotFound as exc:
        raise ContributionNotFound(exc.detail) from exc

    contrib = build_run_agent_contribution(db, run)
    contrib_by = {row["agent_id"]: row for row in contrib.get("agents") or []}
    impact = build_run_agent_impact(db, run)
    impact_by = {row["agent_id"]: row for row in impact.get("agents") or []}
    comparison = build_run_agent_comparison(db, run, sort_by="agent_id", order="asc", limit=COMPARISON_MAX, offset=0)
    vote_telemetry = db.query(JudgeVote.id).filter(JudgeVote.run_id == run.id).first() is not None
    result_row = db.query(FinalOutput).filter(FinalOutput.run_id == run.id).first()
    start = _parse_ts(from_ts)
    end = _parse_ts(to_ts)
    live = bool((pack.get("run") or {}).get("live"))
    terminal = bool((pack.get("run") or {}).get("terminal"))
    base = f"/workspace/{project.id}/runs/{quote(run.id)}"

    agents_out: list[dict[str, Any]] = []
    for card in pack.get("agents") or []:
        aid = card["agent_id"]
        row = contrib_by.get(aid) or {}
        agents_out.append(
            {
                "agent_id": aid,
                "role": _redact(card.get("role")) if isinstance(card.get("role"), str) else card.get("role"),
                "viewpoint": _redact(card.get("viewpoint")) if isinstance(card.get("viewpoint"), str) else card.get("viewpoint"),
                "units": row.get("contribution_units"),
                "percentage": row.get("contribution_percentage"),
            }
        )
    agents_out.sort(key=lambda row: str(row["agent_id"]))
    selected_card = next((row for row in agents_out if row["agent_id"] == agent_id), None) if agent_id else None

    comparison_rows: list[dict[str, Any]] = []
    for row in comparison.get("agents") or []:
        comparison_rows.append(
            {
                "agent_id": row.get("agent_id"),
                "role": row.get("role"),
                "units": (row.get("contribution") or {}).get("units"),
                "percentage": (row.get("contribution") or {}).get("percentage"),
                "selected": row.get("agent_id") == agent_id,
            }
        )
    comparison_rows.sort(key=lambda row: str(row.get("agent_id") or ""))

    summary = None
    activity_inputs = None
    evidence = None
    proposals: list[dict[str, Any]] = []
    critiques: list[dict[str, Any]] = []
    voting = None
    verification = None
    decision = None
    timeline: list[dict[str, Any]] = []
    selected_event = None
    limitations: list[str] = []
    formula = CONTRIBUTION_FORMULA

    if agent_id:
        replay = build_agent_replay(db, run, agent_id, limit=REPLAY_MAX, offset=0) or {}
        contrib_card = contrib_by.get(agent_id) or {}
        block = dict(contrib_card.get("contribution") or {})
        activity = dict(block.get("activity") or {})
        evidence_block = dict(block.get("evidence") or {})
        proposal_block = dict(block.get("proposals") or {})
        critique_block = dict(block.get("critiques") or {})
        verification_block = dict(block.get("verification") or {})
        influence_block = dict(block.get("decision_influence") or {})
        impact_card = impact_by.get(agent_id) or {}
        impact_decision = dict(impact_card.get("decision") or {})
        builder_votes = influence_block.get("votes_cast")
        votes_cast = builder_votes if vote_telemetry else None
        activity_inputs = {
            "meaningful_event_count": activity.get("meaningful_event_count"),
            "event_types": activity.get("event_types") or {},
            "evidence_ref_count": evidence_block.get("evidence_ref_count"),
            "proposal_count": proposal_block.get("count"),
            "critique_count": critique_block.get("count"),
            "note": ADDEND_NOTE,
        }
        evidence = {
            "evidence_reference_count": evidence_block.get("evidence_ref_count"),
            "source_count": evidence_block.get("context_source_count"),
            "context_pack_count": evidence_block.get("context_pack_count"),
            "finding_count": evidence_block.get("finding_count"),
            "note": EVIDENCE_NOTE,
        }
        verification = {
            "finding_count": verification_block.get("finding_count"),
            "ledger_matched": verification_block.get("ledger_matched"),
            "supported": verification_block.get("supported"),
            "unsupported": verification_block.get("unsupported"),
            "contradicted": verification_block.get("contradicted"),
        }
        voting = {
            "votes_cast": votes_cast,
            "note": JUDGE_NOTE if vote_telemetry else EMPTY_VOTING_RUN,
            "empty": None if vote_telemetry and votes_cast else (EMPTY_VOTING_AGENT if vote_telemetry else EMPTY_VOTING_RUN),
        }
        decision = {
            "decision_influence": impact_decision.get("decision_influence"),
            "proven": influence_block.get("proven"),
            "selected_candidate_count": influence_block.get("selected_candidate_count"),
            "selected_candidate_ids": [
                redact_secrets(str(cid)) for cid in (influence_block.get("selected_candidate_ids") or []) if cid
            ],
            "linked_candidate_count": (impact_card.get("proposals") or {}).get("linked_candidates"),
            "note": INFLUENCE_NOTE,
        }
        percentage = contrib_card.get("contribution_percentage")
        units = contrib_card.get("contribution_units")
        summary = {
            "units": units,
            "percentage": percentage,
            "percentage_note": EMPTY_PERCENTAGE if percentage is None else None,
            "meaningful_event_count": activity.get("meaningful_event_count"),
            "evidence_reference_count": evidence_block.get("evidence_ref_count"),
            "proposal_count": proposal_block.get("count"),
            "critique_count": critique_block.get("count"),
            "votes_cast": votes_cast,
        }
        limitations = [redact_secrets(str(item)) for item in (contrib_card.get("limitations") or [])]
        for item in replay.get("timeline") or []:
            event_type = str(item.get("type") or "")
            row = _timeline_row(item, agent_id)
            if not row or not _in_range(row.get("timestamp"), start, end):
                continue
            timeline.append(row)
            event_meta = {
                "event_id": row["event_id"],
                "timestamp": row.get("timestamp"),
                "event_type": event_type,
                "note": RELATED_NOTE,
            }
            if event_type == "proposal":
                proposals.append(event_meta)
            if event_type in {"critique", "critic"}:
                critiques.append(event_meta)
        if result_row is not None:
            stamp = _iso(result_row.created_at)
            seen_ids = {str(row.get("event_id")) for row in timeline}
            if result_row.id not in seen_ids and _in_range(stamp, start, end):
                timeline.append(
                    {
                        "timestamp": stamp,
                        "category": "result",
                        "event_type": "result",
                        "title": TITLES["result"],
                        "event_id": result_row.id,
                        "agent_id": None,
                        "note": RELATED_NOTE,
                        "related_event_id": result_row.id,
                    }
                )
        timeline.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("event_id") or "")))
        proposals.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("event_id") or "")))
        critiques.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("event_id") or "")))
        if event_id:
            selected_event = next((row for row in timeline if str(row.get("event_id")) == str(event_id)), None)
            if selected_event is None:
                selected_event = {
                    "event_id": event_id,
                    "timestamp": (pack.get("selected_event") or {}).get("timestamp"),
                    "event_type": (pack.get("selected_event") or {}).get("event_type")
                    or (pack.get("selected_event") or {}).get("type"),
                    "category": CATEGORY_MAP.get(
                        str(
                            (pack.get("selected_event") or {}).get("event_type")
                            or (pack.get("selected_event") or {}).get("type")
                            or ""
                        )
                    ),
                    "title": "Recorded activity",
                    "agent_id": agent_id,
                    "note": EVENT_NOTE,
                    "related_event_id": event_id,
                }

    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), 1000)
    units_value = None if summary is None else summary.get("units")
    has_activity = bool(timeline) or (units_value not in (None, 0))
    page = timeline[safe_offset : safe_offset + safe_limit]
    empty_state = EMPTY_SELECT if not agent_id else (EMPTY_CONTRIBUTION if agent_id and not has_activity else None)

    return {
        "note": NOTE,
        "event_note": EVENT_NOTE,
        "privacy_note": PRIVACY_NOTE,
        "evidence_note": EVIDENCE_NOTE,
        "related_note": RELATED_NOTE,
        "influence_note": INFLUENCE_NOTE,
        "addend_note": ADDEND_NOTE,
        "formula": formula,
        "live_note": LIVE_NOTE,
        "empty_select": EMPTY_SELECT,
        "empty_contribution": EMPTY_CONTRIBUTION,
        "empty_voting": EMPTY_VOTING_RUN,
        "empty_voting_agent": EMPTY_VOTING_AGENT,
        "empty_verification": EMPTY_VERIFICATION,
        "empty_percentage": EMPTY_PERCENTAGE,
        "empty_agents": EMPTY_AGENTS,
        "empty_result": EMPTY_RESULT,
        "project_id": project.id,
        "run": pack.get("run"),
        "agents": agents_out,
        "selected_agent": selected_card,
        "summary": summary,
        "activity_inputs": activity_inputs,
        "evidence": evidence,
        "proposals": proposals,
        "critiques": critiques,
        "voting": voting,
        "verification": verification,
        "decision": decision,
        "comparison": comparison_rows,
        "limitations": limitations,
        "timeline": page,
        "selected_event": selected_event,
        "final_result": {
            "available": result_row is not None,
            "status": RESULT_AVAILABLE if result_row is not None else EMPTY_RESULT,
            "href": base,
            "note": LIVE_NOTE if live and not terminal else (RESULT_AVAILABLE if result_row is not None else EMPTY_RESULT),
            "output_id": result_row.id if result_row is not None else None,
            "recorded_at": _iso(result_row.created_at) if result_row is not None else None,
        },
        "related_links": _related_links(project.id, run.id, agent_id, event_id, result_row is not None),
        "live": live,
        "empty_state": empty_state,
        "limit": safe_limit,
        "offset": safe_offset,
        "total": len(timeline),
    }
