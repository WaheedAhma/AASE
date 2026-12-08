"""Unified agent observability overview. Read-only composition of existing surfaces."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import FinalOutput, Project, Run
from app.services.observability.replay import MAX_LIMIT as REPLAY_MAX, build_agent_replay
from app.services.trust_gate.patterns import redact_secrets

NOTE = (
    "Agent observability overview summarizes recorded metadata from existing observability pages. "
    "It does not measure intelligence, ranking, or causal responsibility."
)
PRIVACY_NOTE = (
    "Only observable metadata is shown. Private reasoning, prompts, memory content, "
    "evidence content, and communication payloads are excluded."
)
EVENT_NOTE = PRIVACY_NOTE
SCORE_UNAVAILABLE = "Performance score: Not available for this run"
TRUST_SCORE_UNAVAILABLE = "Trust score: Not available for this run"
EMPTY_SELECT = "Select an agent to inspect the observability overview."
EMPTY_OVERVIEW = "No recorded observability activity for this agent."
EMPTY_AGENTS = "No recorded agents for this run."
EMPTY_RESULT = "Final result is not available yet."
RESULT_AVAILABLE = "Final result available"
LIVE_NOTE = "The run is still in progress. Observability data may change."
RELATED_NOTE = "Related observable records"
CATEGORY_MAP = {
    "exploration": "research",
    "context_pack": "research",
    "memory_retrieval": "memory",
    "communication": "communication",
    "communication_sent": "communication",
    "communication_received": "communication",
    "execution": "execution",
    "agent_started": "execution",
    "agent_completed": "execution",
    "agent_failed": "execution",
    "proposal": "proposal",
    "critique": "critique",
    "critic": "critique",
    "conversation": "activity",
    "final_output": "result",
    "result": "result",
}
TITLES = {
    "activity": "Recorded activity",
    "research": "Observable research activity",
    "memory": "Observable memory activity",
    "communication": "Observable communication",
    "execution": "Observable execution activity",
    "proposal": "Observable proposal activity",
    "critique": "Observable critique activity",
    "decision": "Related observable record",
    "result": "Result",
}


class OverviewNotFound(Exception):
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


def _href(project_id: str, run_id: str, path: str, agent_id: str | None, event_id: str | None = None) -> str:
    base = f"/workspace/{project_id}/runs/{quote(run_id)}{path}"
    if not agent_id:
        return base
    query = f"?agent={quote(agent_id)}"
    if event_id:
        query += f"&event={quote(str(event_id))}"
    return f"{base}{query}"


def _navigation(
    project_id: str,
    run_id: str,
    agent_id: str | None,
    event_id: str | None,
) -> list[dict[str, str]]:
    agents = f"/workspace/{project_id}/runs/{quote(run_id)}/agents"
    q = f"?agent={quote(agent_id)}" if agent_id else ""
    event_q = f"{q}&event={quote(str(event_id))}" if agent_id and event_id else q
    return [
        {"label": "Agents", "href": f"{agents}{q}"},
        {"label": "Activity", "href": f"{agents}/activity{event_q}"},
        {"label": "Collaboration", "href": f"{agents}/collaboration{q}"},
        {"label": "Conversation Timeline", "href": f"{agents}/conversation-timeline{event_q}"},
        {"label": "Research", "href": f"{agents}/research{q}"},
        {"label": "Evidence & Data", "href": f"{agents}/evidence{q}"},
        {"label": "Memory", "href": f"{agents}/memory{q}"},
        {"label": "Execution", "href": f"{agents}/execution{q}"},
        {"label": "Performance", "href": f"{agents}/performance{q}"},
        {"label": "Trust", "href": f"{agents}/trust{q}"},
        {"label": "Contribution", "href": f"{agents}/contribution{q}"},
        {"label": "Decision", "href": f"{agents}/decision{q}"},
        {"label": "Impact", "href": f"{agents}/impact{q}"},
        {"label": "Profile", "href": f"{agents}/profile{q}"},
        {"label": "Final Run Result", "href": f"/workspace/{project_id}/runs/{quote(run_id)}"},
    ]


def _timeline_row(item: dict[str, Any], agent_id: str | None) -> dict[str, Any] | None:
    event_type = str(item.get("type") or item.get("event_type") or "")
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


def _safe_pack(fn, *args, **kwargs) -> dict[str, Any] | None:
    try:
        return fn(*args, **kwargs)
    except Exception as exc:
        if hasattr(exc, "detail"):
            return None
        raise


def build_agent_observability_overview(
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
    from app.services.observability.agent_collaboration import build_agent_collaboration
    from app.services.observability.agent_contribution import build_agent_contribution_transparency
    from app.services.observability.agent_conversation_timeline import build_agent_conversation_timeline
    from app.services.observability.agent_decision import build_agent_decision_transparency
    from app.services.observability.agent_evidence import build_agent_evidence_transparency
    from app.services.observability.agent_execution import build_agent_execution_transparency
    from app.services.observability.agent_impact import build_agent_impact_transparency
    from app.services.observability.agent_memory import build_agent_memory_transparency
    from app.services.observability.agent_performance import build_agent_performance_transparency
    from app.services.observability.agent_profile import build_agent_profile
    from app.services.observability.agent_research import build_agent_research_transparency
    from app.services.observability.agent_transparency import build_agent_transparency
    from app.services.observability.agent_trust import build_agent_trust_transparency

    if run.project_id != project.id:
        raise OverviewNotFound("run not found")
    if event_id and not agent_id:
        raise OverviewNotFound("event not found for this agent")
    try:
        pack = build_agent_activity_workspace(
            db, project, run, agent_id=agent_id, event_id=event_id, from_ts=from_ts, to_ts=to_ts
        )
    except ActivityNotFound as exc:
        raise OverviewNotFound(exc.detail) from exc

    live = bool((pack.get("run") or {}).get("live"))
    terminal = bool((pack.get("run") or {}).get("terminal"))
    result_row = db.query(FinalOutput).filter(FinalOutput.run_id == run.id).first()
    start = _parse_ts(from_ts)
    end = _parse_ts(to_ts)
    base = f"/workspace/{project.id}/runs/{quote(run.id)}"

    agents_out: list[dict[str, Any]] = []
    for card in pack.get("agents") or []:
        agents_out.append(
            {
                "agent_id": card.get("agent_id"),
                "role": _redact(card.get("role")) if isinstance(card.get("role"), str) else card.get("role"),
                "viewpoint": _redact(card.get("viewpoint")) if isinstance(card.get("viewpoint"), str) else card.get("viewpoint"),
                "activity_count": card.get("activity_count"),
                "communication_count": card.get("communication_count"),
                "contribution_units": card.get("contribution_units"),
                "decision_influence": card.get("decision_influence"),
            }
        )
    agents_out.sort(key=lambda row: str(row.get("agent_id") or ""))
    selected_card = next((row for row in agents_out if row["agent_id"] == agent_id), None) if agent_id else None

    agent = None
    activity = None
    research = None
    evidence = None
    memory = None
    execution = None
    performance = None
    trust = None
    contribution = None
    decision = None
    impact = None
    collaboration = None
    timeline: list[dict[str, Any]] = []
    selected_event = None

    if agent_id:
        profile = _safe_pack(build_agent_profile, db, project, run, agent_id)
        identity = dict((profile or {}).get("identity") or {})
        selected = dict(pack.get("selected") or {})
        selected_identity = dict(selected.get("identity") or identity)
        agent = {
            "agent_id": agent_id,
            "role": _redact(identity.get("role") or selected_identity.get("role") or (selected_card or {}).get("role")),
            "viewpoint": _redact(
                identity.get("viewpoint") or selected_identity.get("viewpoint") or (selected_card or {}).get("viewpoint")
            ),
            "responsibilities": _redact(identity.get("responsibilities")),
            "status": identity.get("status") or selected_identity.get("status"),
            "memory_scope": identity.get("memory_scope") or selected_identity.get("memory_scope"),
        }
        activity_card = next((row for row in pack.get("agents") or [] if row.get("agent_id") == agent_id), {}) or {}
        activity = {
            "activity_count": activity_card.get("activity_count"),
            "meaningful_event_count": None,
            "research_activity_count": activity_card.get("exploration_count"),
            "communication_count": activity_card.get("communication_count"),
            "proposal_count": activity_card.get("proposal_count"),
            "critique_count": activity_card.get("critique_count"),
            "href": _href(project.id, run.id, "/agents/activity", agent_id, event_id),
        }
        research_pack = _safe_pack(build_agent_research_transparency, db, project, run, agent_id=agent_id)
        research_summary = dict((research_pack or {}).get("summary") or {})
        research_card = dict((research_pack or {}).get("selected_agent") or {})
        research = {
            "research_activity_count": research_summary.get("research_activity_count", research_card.get("research_activity_count")),
            "source_count": research_summary.get("source_reference_count", research_card.get("source_reference_count")),
            "evidence_reference_count": research_summary.get(
                "evidence_reference_count", research_card.get("evidence_reference_count")
            ),
            "href": _href(project.id, run.id, "/agents/research", agent_id),
        }
        evidence_pack = _safe_pack(build_agent_evidence_transparency, db, project, run, agent_id=agent_id)
        evidence_summary = dict((evidence_pack or {}).get("summary") or {})
        evidence = {
            "research_activity_count": evidence_summary.get("research_activity_count"),
            "source_count": evidence_summary.get("source_count"),
            "evidence_reference_count": evidence_summary.get("evidence_reference_count"),
            "note": "Evidence content is private; only observable references are shown.",
            "href": _href(project.id, run.id, "/agents/evidence", agent_id),
        }
        memory_pack = _safe_pack(build_agent_memory_transparency, db, project, run, agent_id=agent_id)
        memory_summary = dict((memory_pack or {}).get("summary") or {})
        memory = {
            "memory_stored_count": memory_summary.get("memory_stored_count"),
            "memory_retrieval_count": memory_summary.get("memory_retrieval_count"),
            "memory_used_count": memory_summary.get("memory_used_count"),
            "note": "Memory content is private; only observable metadata is shown.",
            "href": _href(project.id, run.id, "/agents/memory", agent_id),
        }
        execution_pack = _safe_pack(build_agent_execution_transparency, db, project, run, agent_id=agent_id)
        execution_summary = dict((execution_pack or {}).get("summary") or {})
        execution = {
            "execution_count": execution_summary.get("execution_count"),
            "duration_ms": execution_summary.get("duration"),
            "model_call_count": execution_summary.get("model_call_count"),
            "execution_start": execution_summary.get("execution_start"),
            "execution_end": execution_summary.get("execution_end"),
            "href": _href(project.id, run.id, "/agents/execution", agent_id),
        }
        performance_pack = _safe_pack(build_agent_performance_transparency, db, project, run, agent_id=agent_id)
        performance_overview = dict((performance_pack or {}).get("overview") or {})
        performance = {
            "performance_score": performance_overview.get("performance_score"),
            "score_note": (performance_pack or {}).get("score_unavailable") or SCORE_UNAVAILABLE,
            "execution_count": performance_overview.get("execution_count"),
            "model_call_count": performance_overview.get("model_call_count"),
            "activity_count": performance_overview.get("activity_count"),
            "contribution_units": performance_overview.get("contribution_units"),
            "contribution_percentage": performance_overview.get("contribution_percentage"),
            "href": _href(project.id, run.id, "/agents/performance", agent_id),
        }
        trust_pack = _safe_pack(build_agent_trust_transparency, db, project, run, agent_id=agent_id)
        trust_summary = dict((trust_pack or {}).get("summary") or {})
        verification = dict((trust_pack or {}).get("verification") or {})
        run_trust = dict((trust_pack or {}).get("run_trust_gate") or {})
        trust = {
            "trust_score": trust_summary.get("trust_score"),
            "score_note": TRUST_SCORE_UNAVAILABLE,
            "finding_count": trust_summary.get("finding_count", verification.get("finding_count")),
            "ledger_matched": trust_summary.get("verification_count", verification.get("ledger_matched")),
            "supported": trust_summary.get("supported", verification.get("supported")),
            "unsupported": trust_summary.get("unsupported", verification.get("unsupported")),
            "contradicted": trust_summary.get("contradicted", verification.get("contradicted")),
            "referenced_source_count": trust_summary.get("referenced_source_count"),
            "trust_gate_available": run_trust.get("available"),
            "href": _href(project.id, run.id, "/agents/trust", agent_id),
        }
        contribution_pack = _safe_pack(build_agent_contribution_transparency, db, project, run, agent_id=agent_id)
        contribution_summary = dict((contribution_pack or {}).get("summary") or {})
        contribution_inputs = dict((contribution_pack or {}).get("activity_inputs") or {})
        contribution = {
            "contribution_units": contribution_summary.get("units"),
            "contribution_percentage": contribution_summary.get("percentage"),
            "percentage_note": contribution_summary.get("percentage_note"),
            "meaningful_event_count": contribution_summary.get("meaningful_event_count"),
            "evidence_ref_count": contribution_summary.get("evidence_reference_count"),
            "proposal_count": contribution_summary.get("proposal_count"),
            "critique_count": contribution_summary.get("critique_count"),
            "verification": (contribution_pack or {}).get("verification"),
            "note": "Contribution is an observable input to the run; it is not presented as proof of causality.",
            "href": _href(project.id, run.id, "/agents/contribution", agent_id),
        }
        if activity is not None:
            activity["meaningful_event_count"] = contribution_summary.get("meaningful_event_count") or contribution_inputs.get(
                "meaningful_event_count"
            )
        decision_pack = _safe_pack(build_agent_decision_transparency, db, project, run, agent_id=agent_id)
        decision_overview = dict((decision_pack or {}).get("overview") or {})
        impact_card = dict((decision_pack or {}).get("impact") or {})
        influence = decision_overview.get("decision_influence", impact_card.get("decision_influence"))
        decision = {
            "proposal_count": decision_overview.get("proposal_count"),
            "critique_count": decision_overview.get("critique_count"),
            "votes_cast": decision_overview.get("votes_cast"),
            "decision_influence": influence,
            "decision_influence_label": decision_overview.get("decision_influence_label") or _influence_label(influence),
            "note": "Decision influence is shown only when recorded by the existing decision/impact builder. It is not inferred from activity.",
            "href": _href(project.id, run.id, "/agents/decision", agent_id),
        }
        impact_pack = _safe_pack(build_agent_impact_transparency, db, project, run, agent_id=agent_id)
        observable = dict((impact_pack or {}).get("observable_impact") or {})
        impact_influence = dict((impact_pack or {}).get("decision_influence") or {})
        impact = {
            "findings_count": observable.get("findings_count"),
            "proposal_count": observable.get("proposal_count"),
            "critique_count": observable.get("critique_count"),
            "linked_candidate_count": observable.get("linked_candidate_count"),
            "decision_influence": impact_influence.get("decision_influence", influence),
            "decision_influence_label": impact_influence.get("decision_influence_label") or _influence_label(
                impact_influence.get("decision_influence", influence)
            ),
            "note": RELATED_NOTE,
            "href": _href(project.id, run.id, "/agents/impact", agent_id),
        }
        collaboration_pack = _safe_pack(build_agent_collaboration, db, project, run, agent_id=agent_id)
        collab_agent = dict((collaboration_pack or {}).get("selected_agent") or {})
        comms = list((collaboration_pack or {}).get("communications") or [])
        agent_comms = [
            item
            for item in comms
            if item.get("sender_agent_id") == agent_id or item.get("receiver_agent_id") == agent_id
        ]
        orchestrator_count = sum(
            1
            for item in agent_comms
            if item.get("receiver_agent_id") == "orchestrator" or item.get("sender_agent_id") == "orchestrator"
        )
        conversation_pack = _safe_pack(build_agent_conversation_timeline, db, project, run, agent_id=agent_id)
        collaboration = {
            "communication_count": collab_agent.get("communication_total"),
            "peer_count": collab_agent.get("peer_count"),
            "orchestrator_communication_count": orchestrator_count,
            "conversation_count": (conversation_pack or {}).get("total"),
            "note": "Agent communication is based only on persisted MessageBus records.",
            "href": _href(project.id, run.id, "/agents/collaboration", agent_id),
        }
        _safe_pack(build_agent_transparency, db, project, run, agent_id=agent_id)
        replay = build_agent_replay(db, run, agent_id, limit=REPLAY_MAX, offset=0) or {}
        for item in replay.get("timeline") or []:
            row = _timeline_row(item, agent_id)
            if row and _in_range(row.get("timestamp"), start, end):
                timeline.append(row)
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
        if event_id:
            selected_event = next((row for row in timeline if str(row.get("event_id")) == str(event_id)), None)
            if selected_event is None:
                source = pack.get("selected_event") or {}
                selected_event = {
                    "event_id": event_id,
                    "timestamp": source.get("timestamp"),
                    "event_type": source.get("event_type") or source.get("type"),
                    "category": CATEGORY_MAP.get(str(source.get("event_type") or source.get("type") or "")),
                    "title": "Recorded activity",
                    "agent_id": agent_id,
                    "note": EVENT_NOTE,
                    "related_event_id": event_id,
                }

    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), 1000)
    page = timeline[safe_offset : safe_offset + safe_limit]
    empty_state = EMPTY_SELECT if not agent_id else (EMPTY_OVERVIEW if agent_id and not timeline and activity and activity.get("activity_count") in (None, 0) else None)

    return {
        "note": NOTE,
        "privacy_note": PRIVACY_NOTE,
        "event_note": EVENT_NOTE,
        "score_unavailable": SCORE_UNAVAILABLE,
        "trust_score_unavailable": TRUST_SCORE_UNAVAILABLE,
        "live_note": LIVE_NOTE,
        "empty_select": EMPTY_SELECT,
        "empty_overview": EMPTY_OVERVIEW,
        "empty_agents": EMPTY_AGENTS,
        "empty_result": EMPTY_RESULT,
        "project_id": project.id,
        "run": pack.get("run"),
        "status": {
            "state": (pack.get("run") or {}).get("state"),
            "live": live,
            "terminal": terminal,
            "live_note": LIVE_NOTE if live else None,
        },
        "agents": agents_out,
        "selected_agent": selected_card,
        "agent": agent,
        "activity": activity,
        "research": research,
        "evidence": evidence,
        "memory": memory,
        "execution": execution,
        "performance": performance,
        "trust": trust,
        "contribution": contribution,
        "decision": decision,
        "impact": impact,
        "collaboration": collaboration,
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
        "navigation": _navigation(project.id, run.id, agent_id, event_id),
        "live": live,
        "empty_state": empty_state,
        "limit": safe_limit,
        "offset": safe_offset,
        "total": len(timeline),
    }
