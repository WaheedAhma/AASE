"""Agent performance and contribution transparency. Read-only composition of existing builders."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import FinalOutput, Project, Run
from app.services.observability.comparison import MAX_LIMIT as COMPARISON_MAX, build_run_agent_comparison
from app.services.observability.contribution import build_run_agent_contribution
from app.services.observability.impact import build_run_agent_impact
from app.services.observability.performance import build_run_agent_performance
from app.services.trust_gate.patterns import redact_secrets

NOTE = (
    "Agent performance shows recorded execution, contribution, and impact metadata for this run. "
    "It does not measure intelligence, reasoning quality, or agent value."
)
EVENT_NOTE = "Only observable metadata is shown. Hidden reasoning and private content are excluded."
CONTRIBUTION_NOTE = "Contribution reflects recorded activity using the existing project formula."
IMPACT_NOTE = "Impact reflects recorded evidence and persisted proposal relationships."
COMPARISON_NOTE = (
    "Agent comparison is an observational aggregation of persisted run data. "
    "It is not a ranking or intelligence evaluation."
)
RESULT_NOTE = "Agent contribution is observable through existing contribution and impact records."
PERCENT_UNAVAILABLE = "Contribution percentage is not available until the run has a terminal denominator."
EMPTY_SELECT = "Select an agent to inspect performance."
EMPTY_PERFORMANCE = "No recorded performance data for this agent."
EMPTY_CONTRIBUTION = "No recorded contribution data for this agent."
EMPTY_IMPACT = "No recorded impact data for this agent."
EMPTY_AGENTS = "No recorded agents for this run."
LIVE_NOTE = "Some performance and contribution metrics may become available after the run completes."
SCORE_UNAVAILABLE = "Performance score: Not available for this run"


class PerformanceNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _redact(value: Any) -> Any:
    if isinstance(value, str):
        return redact_secrets(value)
    return value


def _safe_event(item: dict[str, Any] | None) -> dict[str, Any] | None:
    if not item:
        return None
    return {
        "event_id": item.get("event_id") or item.get("source_event_id"),
        "timestamp": item.get("timestamp"),
        "event_type": item.get("event_type") or item.get("type"),
        "category": item.get("category"),
        "stage": item.get("stage"),
        "status": item.get("status"),
        "title": _redact(item.get("title")) if isinstance(item.get("title"), str) else item.get("title"),
        "source_kind": item.get("source_kind") or item.get("source"),
        "note": EVENT_NOTE,
    }


def _safe_impact(row: dict[str, Any] | None) -> dict[str, Any] | None:
    if not row:
        return None
    findings = dict(row.get("findings") or {})
    proposals = dict(row.get("proposals") or {})
    decision = dict(row.get("decision") or {})
    judging = dict(row.get("judging") or {})
    return {
        "agent_id": row.get("agent_id"),
        "role": _redact(row.get("role")) if isinstance(row.get("role"), str) else row.get("role"),
        "findings": {
            "count": findings.get("count"),
            "evidence_ref_count": findings.get("evidence_ref_count"),
            "unique_evidence_refs": findings.get("unique_evidence_refs"),
        },
        "proposals": {
            "count": proposals.get("count"),
            "linked_candidates": proposals.get("linked_candidates"),
            "linked_candidate_ids": proposals.get("linked_candidate_ids") or [],
        },
        "critique": dict(row.get("critique") or {}),
        "decision": {
            "linked_candidate_count": decision.get("linked_candidate_count"),
            "selected_candidate_count": decision.get("selected_candidate_count"),
            "selected_candidate_ids": decision.get("selected_candidate_ids") or [],
            "decision_influence": decision.get("decision_influence"),
            "explanation": decision.get("explanation"),
        },
        "judging": {
            "votes_cast": judging.get("votes_cast"),
            "agent_identity_proven": judging.get("agent_identity_proven"),
            "note": judging.get("note"),
        },
        "final_output": dict(row.get("final_output") or {}),
    }


def _safe_contribution(row: dict[str, Any] | None) -> dict[str, Any] | None:
    if not row:
        return None
    block = dict(row.get("contribution") or {})
    evidence = dict(block.get("evidence") or {})
    verification = dict(block.get("verification") or {})
    influence = dict(block.get("decision_influence") or {})
    return {
        "agent_id": row.get("agent_id"),
        "role": _redact(row.get("role")) if isinstance(row.get("role"), str) else row.get("role"),
        "contribution_units": row.get("contribution_units"),
        "contribution_percentage": row.get("contribution_percentage"),
        "observed_quality_score": row.get("observed_quality_score"),
        "contribution": {
            "activity": dict(block.get("activity") or {}),
            "evidence": {
                "context_pack_count": evidence.get("context_pack_count"),
                "context_chunk_count": evidence.get("context_chunk_count"),
                "context_source_count": evidence.get("context_source_count"),
                "evidence_ref_count": evidence.get("evidence_ref_count"),
                "finding_count": evidence.get("finding_count"),
            },
            "proposals": dict(block.get("proposals") or {}),
            "critiques": dict(block.get("critiques") or {}),
            "verification": {
                "finding_count": verification.get("finding_count"),
                "ledger_matched": verification.get("ledger_matched"),
                "supported": verification.get("supported"),
                "unsupported": verification.get("unsupported"),
                "contradicted": verification.get("contradicted"),
            },
            "decision_influence": {
                "proven": influence.get("proven"),
                "selected_candidate_count": influence.get("selected_candidate_count"),
                "selected_candidate_ids": influence.get("selected_candidate_ids") or [],
                "votes_cast": influence.get("votes_cast"),
            },
            "communication": dict(block.get("communication") or {}),
            "execution": dict(block.get("execution") or {}),
            "model": dict(block.get("model") or {}),
        },
        "limitations": row.get("limitations") or [],
        "formulas": row.get("formulas") or {},
    }


def _safe_performance(row: dict[str, Any] | None) -> dict[str, Any] | None:
    if not row:
        return None
    evidence = dict(row.get("evidence") or {})
    return {
        "agent_id": row.get("agent_id"),
        "role": _redact(row.get("role")) if isinstance(row.get("role"), str) else row.get("role"),
        "activity_count": row.get("activity_count"),
        "activity_by_type": dict(row.get("activity_by_type") or {}),
        "communications_sent": row.get("communications_sent"),
        "communications_received": row.get("communications_received"),
        "exploration_count": row.get("exploration_count"),
        "proposal_count": row.get("proposal_count"),
        "critique_count": row.get("critique_count"),
        "conversation_count": row.get("conversation_count"),
        "context_pack_count": row.get("context_pack_count"),
        "execution": dict(row.get("execution") or {}),
        "evidence": {
            "context_pack_count": evidence.get("context_pack_count"),
            "context_chunk_count": evidence.get("context_chunk_count"),
            "context_source_count": evidence.get("context_source_count"),
            "evidence_ref_count": evidence.get("evidence_ref_count"),
        },
        "model": dict(row.get("model") or {}),
        "performance_score": None,
    }


def _comparison_row(row: dict[str, Any]) -> dict[str, Any]:
    activity = dict(row.get("activity") or {})
    comm = dict(row.get("communications") or {})
    memory = dict(row.get("memory") or {})
    contrib = dict(row.get("contribution") or {})
    impact = dict(row.get("impact") or {})
    model = dict(row.get("model") or {})
    execution = row.get("execution")
    return {
        "agent_id": row.get("agent_id"),
        "role": _redact(row.get("role")) if isinstance(row.get("role"), str) else row.get("role"),
        "activity_count": activity.get("activity_count"),
        "exploration_count": activity.get("exploration_count"),
        "proposal_count": activity.get("proposal_count"),
        "critique_count": activity.get("critique_count"),
        "communications_sent": comm.get("sent"),
        "communications_received": comm.get("received"),
        "memory_stored": memory.get("stored_count"),
        "memory_used": memory.get("used_in_run"),
        "contribution_units": contrib.get("units"),
        "contribution_percentage": contrib.get("percentage"),
        "decision_influence": impact.get("decision_influence"),
        "finding_count": impact.get("finding_count"),
        "model_calls": model.get("calls"),
        "execution_count": None if execution is None else execution.get("count"),
    }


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
    links: list[dict[str, str]] = [
        {"label": "Run Analytics", "href": f"{base}/analytics"},
        {"label": "Run Comparison", "href": f"{base}/compare"},
        {"label": "Final Run Result", "href": base},
    ]
    if agent_id:
        links = [
            {"label": "Activity", "href": f"{agents}/activity{q}"},
            {"label": "Profile", "href": f"{agents}/profile{q}"},
            {"label": "Transparency", "href": f"{agents}/transparency{q}"},
            {"label": "Collaboration", "href": f"{agents}/collaboration{q}"},
            {"label": "Conversation Timeline", "href": f"{agents}/conversation-timeline{q}"},
            {"label": "Research", "href": f"{agents}/research{q}"},
            {"label": "Memory", "href": f"{agents}/memory{q}"},
            {"label": "Performance", "href": f"{agents}/performance{q}"},
            {"label": "Decision", "href": f"{agents}/decision{q}"},
            {"label": "Contribution", "href": f"{agents}{q}#agent-contribution"},
            {"label": "Impact", "href": f"{agents}{q}#agent-impact"},
            {"label": "Run Analytics", "href": f"{base}/analytics"},
            {"label": "Run Comparison", "href": f"{base}/compare"},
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


def build_agent_performance_transparency(
    db: Session,
    project: Project,
    run: Run,
    *,
    agent_id: str | None = None,
    event_id: str | None = None,
) -> dict[str, Any]:
    from app.services.observability.agent_activity import ActivityNotFound, build_agent_activity_workspace

    if run.project_id != project.id:
        raise PerformanceNotFound("run not found")
    if event_id and not agent_id:
        raise PerformanceNotFound("event not found")
    try:
        pack = build_agent_activity_workspace(db, project, run, agent_id=agent_id, event_id=event_id)
    except ActivityNotFound as exc:
        raise PerformanceNotFound(exc.detail) from exc

    perf = build_run_agent_performance(db, run)
    contrib = build_run_agent_contribution(db, run)
    impact = build_run_agent_impact(db, run)
    comparison = build_run_agent_comparison(db, run, sort_by="agent_id", order="asc", limit=COMPARISON_MAX, offset=0)
    has_output = (
        db.query(FinalOutput.id).filter(FinalOutput.run_id == run.id).first() is not None
    )
    perf_by = {row["agent_id"]: row for row in perf.get("agents") or []}
    contrib_by = {row["agent_id"]: row for row in contrib.get("agents") or []}
    impact_by = {row["agent_id"]: row for row in impact.get("agents") or []}

    agents_out: list[dict[str, Any]] = []
    for card in pack.get("agents") or []:
        aid = card["agent_id"]
        agents_out.append(
            {
                "agent_id": aid,
                "role": _redact(card.get("role")) if isinstance(card.get("role"), str) else card.get("role"),
                "viewpoint": _redact(card.get("viewpoint")) if isinstance(card.get("viewpoint"), str) else card.get("viewpoint"),
                "activity_count": card.get("activity_count"),
                "contribution_units": card.get("contribution_units"),
                "contribution_percentage": card.get("contribution_percentage"),
            }
        )
    agents_out.sort(key=lambda row: str(row["agent_id"]))

    selected = pack.get("selected") or {}
    identity = dict(selected.get("identity") or {})
    configuration = dict(selected.get("configuration") or {})
    selected_agent = None
    overview = None
    performance = None
    contribution = None
    impact_card = None
    breakdown = None
    empty_performance = None
    empty_contribution = None
    empty_impact = None
    percentage_note = None
    selected_event = _safe_event(pack.get("selected_event")) if agent_id else None

    if agent_id:
        selected_agent = next((row for row in agents_out if row["agent_id"] == agent_id), None)
        performance = _safe_performance(perf_by.get(agent_id))
        contribution = _safe_contribution(contrib_by.get(agent_id))
        impact_card = _safe_impact(impact_by.get(agent_id))
        if performance is None:
            empty_performance = EMPTY_PERFORMANCE
        if contribution is None:
            empty_contribution = EMPTY_CONTRIBUTION
        if impact_card is None:
            empty_impact = EMPTY_IMPACT
        terminal = bool((pack.get("run") or {}).get("terminal"))
        if contribution and contribution.get("contribution_percentage") is None:
            percentage_note = PERCENT_UNAVAILABLE if not terminal else None
        comm_sent = (performance or {}).get("communications_sent")
        comm_recv = (performance or {}).get("communications_received")
        memory = dict(selected.get("memory") or {})
        comms = dict(selected.get("communications") or {})
        overview = {
            "agent_id": agent_id,
            "role": identity.get("role") or (selected_agent or {}).get("role"),
            "viewpoint": identity.get("viewpoint") or (selected_agent or {}).get("viewpoint"),
            "responsibilities": identity.get("responsibilities"),
            "execution_count": None if (performance or {}).get("execution", {}).get("runs") is None else (performance or {})["execution"].get("runs"),
            "activity_count": (performance or {}).get("activity_count"),
            "communication_count": None if comm_sent is None and comm_recv is None else (comm_sent or 0) + (comm_recv or 0),
            "memory_stored": memory.get("stored"),
            "memory_used": memory.get("used"),
            "memory_retrieval_count": memory.get("retrieval_count"),
            "research_activity": (performance or {}).get("exploration_count"),
            "proposal_count": (performance or {}).get("proposal_count"),
            "critique_count": (performance or {}).get("critique_count"),
            "model_call_count": ((performance or {}).get("model") or {}).get("calls"),
            "contribution_units": None if contribution is None else contribution.get("contribution_units"),
            "contribution_percentage": None if contribution is None else contribution.get("contribution_percentage"),
            "decision_influence": None if impact_card is None else (impact_card.get("decision") or {}).get("decision_influence"),
            "run_state": (pack.get("run") or {}).get("state"),
            "run_duration": (pack.get("run") or {}).get("duration"),
            "provider": configuration.get("provider"),
            "temperature": configuration.get("temperature"),
            "model_identifier": configuration.get("model_identifier"),
            "performance_score": None,
        }
        breakdown = {
            "execution": {
                "execution_count": overview["execution_count"],
                "model_calls": overview["model_call_count"],
                "run_duration": overview["run_duration"],
                "execution_duration_ms": ((performance or {}).get("execution") or {}).get("duration_ms"),
            },
            "research": {
                "research_activity": overview["research_activity"],
                "exploration_activity": (performance or {}).get("exploration_count"),
                "evidence_references": ((performance or {}).get("evidence") or {}).get("evidence_ref_count"),
                "context_pack_count": (performance or {}).get("context_pack_count"),
            },
            "memory": {
                "stored": memory.get("stored"),
                "retrieved": memory.get("retrieval_count"),
                "used": memory.get("used"),
            },
            "communication": {
                "sent": comms.get("sent") if comms else comm_sent,
                "received": comms.get("received") if comms else comm_recv,
                "total": comms.get("total"),
                "peer_communication": comms.get("peer_communication"),
            },
            "decision": {
                "proposals": overview["proposal_count"],
                "critiques": overview["critique_count"],
                "votes": None if contribution is None else ((contribution.get("contribution") or {}).get("decision_influence") or {}).get("votes_cast"),
                "decision_influence": overview["decision_influence"],
            },
        }

    comparison_rows = [_comparison_row(row) for row in comparison.get("agents") or []]
    empty_state = None if agent_id else EMPTY_SELECT
    if agent_id and not agents_out:
        empty_state = EMPTY_AGENTS

    return {
        "note": NOTE,
        "event_note": EVENT_NOTE,
        "contribution_note": CONTRIBUTION_NOTE,
        "impact_note": IMPACT_NOTE,
        "comparison_note": COMPARISON_NOTE,
        "result_note": RESULT_NOTE,
        "live_note": LIVE_NOTE,
        "score_unavailable": SCORE_UNAVAILABLE,
        "percentage_unavailable": PERCENT_UNAVAILABLE,
        "empty_select": EMPTY_SELECT,
        "empty_performance": EMPTY_PERFORMANCE,
        "empty_contribution": EMPTY_CONTRIBUTION,
        "empty_impact": EMPTY_IMPACT,
        "empty_agents": EMPTY_AGENTS,
        "project_id": project.id,
        "run": pack.get("run"),
        "agents": agents_out,
        "selected_agent": selected_agent,
        "overview": overview,
        "performance": performance,
        "performance_score": None,
        "contribution": contribution,
        "impact": impact_card,
        "breakdown": breakdown,
        "comparison": comparison_rows,
        "comparison_note_text": comparison.get("note") or COMPARISON_NOTE,
        "selected_event": selected_event,
        "final_result": {
            "available": has_output,
            "status": "Available" if has_output else "Not available yet",
            "href": f"/workspace/{project.id}/runs/{run.id}",
            "note": RESULT_NOTE,
        },
        "related_links": _related_links(
            project.id,
            run.id,
            agent_id,
            (selected_event or {}).get("event_id") if selected_event else None,
            has_output,
        ),
        "live": pack.get("live", False),
        "empty_state": empty_state,
        "empty_performance_state": empty_performance,
        "empty_contribution_state": empty_contribution,
        "empty_impact_state": empty_impact,
        "percentage_note": percentage_note,
        "identity": identity or None,
        "configuration": (
            {
                "model": configuration.get("model"),
                "provider": configuration.get("provider"),
                "model_identifier": configuration.get("model_identifier"),
                "temperature": configuration.get("temperature"),
                "prompt_note": configuration.get("prompt_note"),
            }
            if agent_id
            else None
        ),
    }
