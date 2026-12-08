"""Agent impact and decision-influence transparency. Read-only composition of existing records."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import Candidate, FinalOutput, JudgeVote, Project, Run
from app.services.observability.comparison import MAX_LIMIT as COMPARISON_MAX, build_run_agent_comparison
from app.services.observability.communications import build_run_communications
from app.services.observability.contribution import build_run_agent_contribution
from app.services.observability.impact import JUDGE_NOTE, build_run_agent_impact
from app.services.observability.performance import build_run_agent_performance
from app.services.observability.replay import MAX_LIMIT as REPLAY_MAX, build_agent_replay
from app.services.trust_gate.patterns import redact_secrets

NOTE = (
    "Agent impact and decision influence shows recorded relationships from the existing impact builder. "
    "It does not measure intelligence, ranking, or causal responsibility."
)
PRIVACY_NOTE = "Only observable impact and decision metadata is shown. Private reasoning and content are excluded."
EVENT_NOTE = PRIVACY_NOTE
EVIDENCE_NOTE = "Evidence content is private; only observable references are shown."
MEMORY_NOTE = "Memory content is private; only observable metadata is shown."
RELATED_NOTE = "Related observable record"
INFLUENCE_NOTE = (
    "Decision influence is shown only when recorded by the existing decision/impact builder. "
    "It is not inferred from activity."
)
CONTRIBUTION_NOTE = (
    "Contribution is an observable input to the run; it is not presented as proof of causality."
)
EMPTY_SELECT = "Select an agent to inspect impact and decision influence."
EMPTY_IMPACT = "No recorded impact activity for this agent."
EMPTY_INFLUENCE = "Decision influence is not available for this run."
EMPTY_INFLUENCE_FALSE = "No recorded decision influence"
EMPTY_VOTING_RUN = "Voting information is not available for this run."
EMPTY_VOTING_AGENT = "No recorded voting activity for this agent."
EMPTY_PERCENTAGE = "Contribution percentage is not available until the run has a terminal denominator."
EMPTY_AGENTS = "No recorded agents for this run."
EMPTY_RESULT = "Final result is not available yet."
RESULT_AVAILABLE = "Final result available"
LIVE_NOTE = "The run is still in progress. Impact and decision data may change."
CATEGORY_MAP = {
    "exploration": "contribution",
    "context_pack": "evidence",
    "proposal": "proposal",
    "critique": "critique",
    "critic": "critique",
    "communication": "communication",
    "communication_sent": "communication",
    "communication_received": "communication",
    "memory_retrieval": "memory",
    "final_output": "result",
    "result": "result",
}
TITLES = {
    "contribution": "Recorded contribution",
    "evidence": "Observable evidence activity",
    "proposal": "Observable proposal activity",
    "critique": "Observable critique activity",
    "vote": "Observable voting activity",
    "decision": "Related observable record",
    "communication": "Observable communication",
    "research": "Observable research activity",
    "memory": "Observable memory activity",
    "result": "Result",
}


class ImpactNotFound(Exception):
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


def _influence_label(value: bool | None) -> str:
    if value is True:
        return "Recorded"
    if value is False:
        return "Not recorded"
    return "Not available for this run"


def _safe_id(value: Any) -> str | None:
    if value in (None, ""):
        return None
    text = redact_secrets(str(value))
    return text or None


def _safe_comm(item: dict[str, Any]) -> dict[str, Any]:
    communication_id = item.get("message_id") or item.get("communication_id") or item.get("event_id")
    return {
        "communication_id": _safe_id(communication_id),
        "timestamp": item.get("timestamp"),
        "sender_agent_id": item.get("sender_agent_id"),
        "receiver_agent_id": item.get("receiver_agent_id") or item.get("receiver"),
        "communication_type": item.get("message_type") or item.get("communication_type"),
        "related_event_id": item.get("event_id") or item.get("related_event_id"),
        "note": RELATED_NOTE,
    }


def _related_links(
    project_id: str,
    run_id: str,
    agent_id: str | None,
    event_id: str | None,
    candidate_id: str | None,
    has_result: bool,
) -> list[dict[str, str]]:
    base = f"/workspace/{project_id}/runs/{quote(run_id)}"
    agents = f"{base}/agents"
    q = f"?agent={quote(agent_id)}" if agent_id else ""
    links: list[dict[str, str]] = [{"label": "Final Run Result", "href": base}]
    if agent_id:
        links = [
            {"label": "Activity", "href": f"{agents}/activity{q}"},
            {"label": "Decision", "href": f"{agents}/decision{q}"},
            {"label": "Contribution", "href": f"{agents}/contribution{q}"},
            {"label": "Evidence & Data", "href": f"{agents}/evidence{q}"},
            {"label": "Research", "href": f"{agents}/research{q}"},
            {"label": "Memory", "href": f"{agents}/memory{q}"},
            {"label": "Comparison", "href": f"{agents}/comparison{q}"},
            {"label": "Replay", "href": f"{agents}/replay{q}"},
            {"label": "Final Run Result", "href": base},
        ]
    if event_id and agent_id:
        links.append(
            {"label": "View Event", "href": f"{agents}/replay?agent={quote(agent_id)}&event={quote(str(event_id))}"}
        )
    if candidate_id and agent_id:
        links.append(
            {
                "label": "Decision candidate",
                "href": f"{agents}/decision?agent={quote(agent_id)}&candidate={quote(str(candidate_id))}",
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
        "candidate_id": None,
    }


def build_agent_impact_transparency(
    db: Session,
    project: Project,
    run: Run,
    *,
    agent_id: str | None = None,
    event_id: str | None = None,
    candidate_id: str | None = None,
    from_ts: str | None = None,
    to_ts: str | None = None,
    limit: int = 200,
    offset: int = 0,
) -> dict[str, Any]:
    from app.services.observability.agent_activity import ActivityNotFound, build_agent_activity_workspace
    from app.services.observability.agent_memory import build_agent_memory_transparency
    from app.services.observability.agent_research import build_agent_research_transparency

    if run.project_id != project.id:
        raise ImpactNotFound("run not found")
    if event_id and not agent_id:
        raise ImpactNotFound("event not found for this agent")
    if candidate_id and not agent_id:
        raise ImpactNotFound("candidate not found")
    try:
        pack = build_agent_activity_workspace(db, project, run, agent_id=agent_id, event_id=event_id)
    except ActivityNotFound as exc:
        raise ImpactNotFound(exc.detail) from exc

    candidates = db.query(Candidate).filter(Candidate.run_id == run.id).all()
    candidate_ids = {row.id for row in candidates}
    if candidate_id and candidate_id not in candidate_ids:
        raise ImpactNotFound("candidate not found")

    impact = build_run_agent_impact(db, run)
    contrib = build_run_agent_contribution(db, run)
    comparison = build_run_agent_comparison(db, run, sort_by="agent_id", order="asc", limit=COMPARISON_MAX, offset=0)
    performance = build_run_agent_performance(db, run)
    vote_telemetry = db.query(JudgeVote.id).filter(JudgeVote.run_id == run.id).first() is not None
    result_row = db.query(FinalOutput).filter(FinalOutput.run_id == run.id).first()
    start = _parse_ts(from_ts)
    end = _parse_ts(to_ts)
    live = bool((pack.get("run") or {}).get("live"))
    terminal = bool((pack.get("run") or {}).get("terminal"))
    base = f"/workspace/{project.id}/runs/{quote(run.id)}"

    impact_by = {row["agent_id"]: row for row in impact.get("agents") or []}
    contrib_by = {row["agent_id"]: row for row in contrib.get("agents") or []}
    perf_by = {row["agent_id"]: row for row in performance.get("agents") or []}
    cand_by_msg: dict[str, Candidate] = {}
    for cand in candidates:
        mid = str((cand.body or {}).get("proposal_message_id") or "")
        if mid:
            cand_by_msg[mid] = cand

    agents_out: list[dict[str, Any]] = []
    for card in pack.get("agents") or []:
        aid = card["agent_id"]
        impact_row = impact_by.get(aid) or {}
        agents_out.append(
            {
                "agent_id": aid,
                "role": _redact(card.get("role")) if isinstance(card.get("role"), str) else card.get("role"),
                "viewpoint": _redact(card.get("viewpoint")) if isinstance(card.get("viewpoint"), str) else card.get("viewpoint"),
                "findings_count": (impact_row.get("findings") or {}).get("count"),
                "proposal_count": (impact_row.get("proposals") or {}).get("count"),
                "critique_count": (impact_row.get("critique") or {}).get("count"),
                "decision_influence": (impact_row.get("decision") or {}).get("decision_influence"),
            }
        )
    agents_out.sort(key=lambda row: str(row["agent_id"]))
    selected_card = next((row for row in agents_out if row["agent_id"] == agent_id), None) if agent_id else None

    comparison_rows: list[dict[str, Any]] = []
    for row in comparison.get("agents") or []:
        impact_cmp = dict(row.get("impact") or {})
        comparison_rows.append(
            {
                "agent_id": row.get("agent_id"),
                "role": row.get("role"),
                "findings_count": impact_cmp.get("finding_count"),
                "proposal_count": impact_cmp.get("proposal_count"),
                "decision_influence": impact_cmp.get("decision_influence"),
                "contribution_units": (row.get("contribution") or {}).get("units"),
                "selected": row.get("agent_id") == agent_id,
            }
        )
    comparison_rows.sort(key=lambda row: str(row.get("agent_id") or ""))

    observable = None
    influence = None
    contribution = None
    evidence = None
    research = None
    memory = None
    proposals: list[dict[str, Any]] = []
    critiques: list[dict[str, Any]] = []
    voting = None
    related: list[dict[str, Any]] = []
    communications: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = []
    selected_event = None
    selected_candidate = None
    limitations = [redact_secrets(str(item)) for item in (impact.get("limitations") or [])]

    if agent_id:
        impact_row = impact_by.get(agent_id) or {}
        contrib_row = contrib_by.get(agent_id) or {}
        findings = dict(impact_row.get("findings") or {})
        proposals_block = dict(impact_row.get("proposals") or {})
        critique_block = dict(impact_row.get("critique") or {})
        decision = dict(impact_row.get("decision") or {})
        judging = dict(impact_row.get("judging") or {})
        contrib_block = dict(contrib_row.get("contribution") or {})
        influence_value = decision.get("decision_influence")
        builder_votes = judging.get("votes_cast")
        votes_cast = builder_votes if vote_telemetry else None
        observable = {
            "findings_count": findings.get("count"),
            "proposal_count": proposals_block.get("count"),
            "critique_count": critique_block.get("count"),
            "linked_candidate_count": proposals_block.get("linked_candidates"),
            "linked_candidate_ids": [str(cid) for cid in (proposals_block.get("linked_candidate_ids") or [])],
            "selected_candidate_count": decision.get("selected_candidate_count"),
            "selected_candidate_ids": [str(cid) for cid in (decision.get("selected_candidate_ids") or [])],
            "evidence_ref_count": findings.get("evidence_ref_count"),
            "unique_evidence_refs": findings.get("unique_evidence_refs"),
            "evidence_refs": [_safe_id(ref) for ref in (findings.get("evidence_refs") or []) if _safe_id(ref)],
        }
        influence = {
            "decision_influence": influence_value,
            "decision_influence_label": _influence_label(influence_value),
            "note": INFLUENCE_NOTE,
            "empty": None if influence_value is True else (EMPTY_INFLUENCE_FALSE if influence_value is False else EMPTY_INFLUENCE),
        }
        contribution = {
            "contribution_units": contrib_row.get("contribution_units"),
            "contribution_percentage": contrib_row.get("contribution_percentage"),
            "percentage_note": EMPTY_PERCENTAGE if contrib_row.get("contribution_percentage") is None else None,
            "meaningful_event_count": (contrib_block.get("activity") or {}).get("meaningful_event_count"),
            "evidence_ref_count": (contrib_block.get("evidence") or {}).get("evidence_ref_count"),
            "proposal_count": (contrib_block.get("proposals") or {}).get("count"),
            "critique_count": (contrib_block.get("critiques") or {}).get("count"),
            "verification": contrib_block.get("verification"),
            "note": CONTRIBUTION_NOTE,
        }
        evidence = {
            "evidence_ref_count": findings.get("evidence_ref_count"),
            "unique_evidence_refs": findings.get("unique_evidence_refs"),
            "evidence_refs": [_safe_id(ref) for ref in (findings.get("evidence_refs") or []) if _safe_id(ref)],
            "note": EVIDENCE_NOTE,
        }
        voting = {
            "votes_cast": votes_cast,
            "agent_identity_proven": judging.get("agent_identity_proven") if vote_telemetry else None,
            "note": JUDGE_NOTE if vote_telemetry else EMPTY_VOTING_RUN,
            "empty": None if vote_telemetry and votes_cast else (EMPTY_VOTING_AGENT if vote_telemetry else EMPTY_VOTING_RUN),
        }
        from app.services.observability.agent_memory import MemoryNotFound
        from app.services.observability.agent_research import ResearchNotFound

        try:
            research_pack = build_agent_research_transparency(db, project, run, agent_id=agent_id)
            research_card = research_pack.get("selected_agent") or {}
            research = {
                "research_activity_count": research_card.get("research_activity_count"),
                "source_count": research_card.get("source_reference_count"),
                "evidence_reference_count": research_card.get("evidence_reference_count"),
                "note": RELATED_NOTE,
            }
        except ResearchNotFound:
            research = {
                "research_activity_count": None,
                "source_count": None,
                "evidence_reference_count": None,
                "note": RELATED_NOTE,
            }
        try:
            memory_pack = build_agent_memory_transparency(db, project, run, agent_id=agent_id)
            memory_card = memory_pack.get("selected_agent") or {}
            memory = {
                "memory_count": memory_card.get("memory_count") or memory_card.get("memory_stored_count"),
                "memory_stored_count": memory_card.get("memory_stored_count"),
                "note": MEMORY_NOTE,
            }
        except MemoryNotFound:
            memory = {
                "memory_count": None,
                "memory_stored_count": None,
                "note": MEMORY_NOTE,
            }
        replay = build_agent_replay(db, run, agent_id, limit=REPLAY_MAX, offset=0) or {}
        for item in replay.get("timeline") or []:
            event_type = str(item.get("type") or "")
            row = _timeline_row(item, agent_id)
            if not row or not _in_range(row.get("timestamp"), start, end):
                continue
            payload_meta = dict(item.get("metadata") or {})
            cid = payload_meta.get("candidate_id")
            if event_type == "proposal":
                mid = str(payload_meta.get("message_id") or "")
                linked = cand_by_msg.get(mid) if mid else None
                ids = payload_meta.get("candidate_ids") or []
                row["candidate_id"] = str(ids[0]) if ids else (linked.id if linked else None)
                proposals.append(
                    {
                        "event_id": row["event_id"],
                        "agent_id": agent_id,
                        "timestamp": row.get("timestamp"),
                        "event_type": event_type,
                        "candidate_id": row.get("candidate_id"),
                        "status": linked.status if linked else None,
                        "related_event_id": row["event_id"],
                        "note": RELATED_NOTE,
                    }
                )
            if event_type in {"critique", "critic"}:
                linked_cid = str(cid) if cid and str(cid) in candidate_ids else None
                row["candidate_id"] = linked_cid
                critiques.append(
                    {
                        "event_id": row["event_id"],
                        "agent_id": agent_id,
                        "timestamp": row.get("timestamp"),
                        "event_type": event_type,
                        "candidate_id": linked_cid,
                        "related_event_id": row["event_id"],
                        "note": RELATED_NOTE,
                    }
                )
            timeline.append(row)
            related.append(
                {
                    "kind": row["category"],
                    "event_id": row["event_id"],
                    "timestamp": row.get("timestamp"),
                    "candidate_id": row.get("candidate_id"),
                    "note": RELATED_NOTE,
                }
            )
        for item in build_run_communications(db, run).get("communications") or []:
            sender = item.get("sender_agent_id")
            receiver = item.get("receiver_agent_id") or item.get("receiver")
            if sender == agent_id or receiver == agent_id:
                safe = _safe_comm(item)
                if _in_range(safe.get("timestamp"), start, end):
                    communications.append(safe)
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
                        "candidate_id": None,
                    }
                )
        timeline.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("event_id") or "")))
        proposals.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("event_id") or "")))
        critiques.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("event_id") or "")))
        communications.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("communication_id") or "")))
        related.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("event_id") or "")))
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
                    "candidate_id": None,
                }
        if candidate_id:
            cand = next((row for row in candidates if row.id == candidate_id), None)
            selected_candidate = {
                "candidate_id": candidate_id,
                "status": cand.status if cand is not None else None,
                "note": RELATED_NOTE,
            }

    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), 1000)
    findings_n = None if observable is None else observable.get("findings_count")
    proposal_n = None if observable is None else observable.get("proposal_count")
    critique_n = None if observable is None else observable.get("critique_count")
    has_impact = bool(timeline) or any(n not in (None, 0) for n in (findings_n, proposal_n, critique_n))
    page = timeline[safe_offset : safe_offset + safe_limit]
    empty_state = EMPTY_SELECT if not agent_id else (EMPTY_IMPACT if agent_id and not has_impact else None)

    return {
        "note": NOTE,
        "event_note": EVENT_NOTE,
        "privacy_note": PRIVACY_NOTE,
        "evidence_note": EVIDENCE_NOTE,
        "memory_note": MEMORY_NOTE,
        "related_note": RELATED_NOTE,
        "influence_note": INFLUENCE_NOTE,
        "contribution_note": CONTRIBUTION_NOTE,
        "live_note": LIVE_NOTE,
        "empty_select": EMPTY_SELECT,
        "empty_impact": EMPTY_IMPACT,
        "empty_influence": EMPTY_INFLUENCE,
        "empty_voting": EMPTY_VOTING_RUN,
        "empty_voting_agent": EMPTY_VOTING_AGENT,
        "empty_percentage": EMPTY_PERCENTAGE,
        "empty_agents": EMPTY_AGENTS,
        "empty_result": EMPTY_RESULT,
        "project_id": project.id,
        "run": pack.get("run"),
        "agents": agents_out,
        "selected_agent": selected_card,
        "observable_impact": observable,
        "decision_influence": influence,
        "contribution": contribution,
        "evidence": evidence,
        "research": research,
        "memory": memory,
        "proposals": proposals,
        "critiques": critiques,
        "voting": voting,
        "related_records": related,
        "communications": communications,
        "comparison": comparison_rows,
        "limitations": limitations,
        "performance_activity_count": None if not agent_id else (perf_by.get(agent_id) or {}).get("activity_count"),
        "timeline": page,
        "selected_event": selected_event,
        "selected_candidate": selected_candidate,
        "final_result": {
            "available": result_row is not None,
            "status": RESULT_AVAILABLE if result_row is not None else EMPTY_RESULT,
            "href": base,
            "note": LIVE_NOTE if live and not terminal else (RESULT_AVAILABLE if result_row is not None else EMPTY_RESULT),
            "output_id": result_row.id if result_row is not None else None,
            "recorded_at": _iso(result_row.created_at) if result_row is not None else None,
        },
        "related_links": _related_links(project.id, run.id, agent_id, event_id, candidate_id, result_row is not None),
        "live": live,
        "empty_state": empty_state,
        "limit": safe_limit,
        "offset": safe_offset,
        "total": len(timeline),
    }
