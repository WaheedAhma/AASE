"""Read-only single-agent observability detail. Composition only; no new scores."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import Project, Run
from app.services.observability.agent_alerts import AlertsNotFound, build_agent_alerts
from app.services.observability.agent_health import HealthNotFound, build_agent_health
from app.services.observability.agent_overview import OverviewNotFound, build_agent_observability_overview
from app.services.observability.agent_unified_timeline import (
    UnifiedTimelineNotFound,
    build_agent_unified_timeline,
)
from app.services.trust_gate.patterns import redact_secrets

NOTE = (
    "Agent observability detail composes recorded metadata from existing observability surfaces. "
    "It does not measure intelligence, ranking, or causal responsibility."
)
PRIVACY_NOTE = "Only observable agent metadata is shown."
PRIVACY_SECONDARY = "Private reasoning and content are excluded."
LIVE_NOTE = "The run is still in progress. Agent observability data may change."
EMPTY_SELECT = "Select an agent to inspect agent observability detail."
EMPTY_DETAIL = "No recorded observability activity for this agent."
RESULT_AVAILABLE = "Final result available"
RESULT_MISSING = "Final result is not available yet."
SCORE_UNAVAILABLE = "Performance score: Not available for this run"
TRUST_SCORE_UNAVAILABLE = "Trust score: Not available for this run"
PERCENTAGE_UNAVAILABLE = "Contribution percentage is not available until the run has a terminal denominator."
EVIDENCE_NOTE = "Evidence content is private; only observable references are shown."
MEMORY_NOTE = "Memory content is private; only observable metadata is shown."
CONTRIBUTION_NOTE = (
    "Contribution is an observable input to the run; it is not presented as proof of causality."
)
DECISION_NOTE = (
    "Decision influence is shown only when recorded by the existing decision/impact builder. "
    "It is not inferred from activity."
)
NO_CAUSAL = "Observable metadata is not presented as proof that any agent caused a decision."


class DetailNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _redact(value: Any) -> Any:
    if isinstance(value, str):
        return redact_secrets(value)
    return value


def _redact_tree(value: Any) -> Any:
    if isinstance(value, str):
        return redact_secrets(value)
    if isinstance(value, dict):
        return {str(key): _redact_tree(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_redact_tree(item) for item in value]
    return value


def _pick(*values: Any) -> Any:
    for value in values:
        if value is not None:
            return value
    return None


def _href(project_id: str, run_id: str, path: str, agent_id: str, event_id: str | None = None) -> str:
    query = f"?agent={quote(agent_id)}"
    if event_id:
        query += f"&event={quote(str(event_id))}"
    return f"/workspace/{project_id}/runs/{quote(run_id)}{path}{query}"


def _navigation(project_id: str, run_id: str, agent_id: str, event_id: str | None) -> list[dict[str, str]]:
    agents = f"/workspace/{project_id}/runs/{quote(run_id)}/agents"
    q = f"?agent={quote(agent_id)}"
    event_q = f"{q}&event={quote(str(event_id))}" if event_id else q
    return [
        {"label": "Observability Overview", "href": f"{agents}/overview{q}"},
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
        {"label": "Unified Timeline", "href": f"{agents}/timeline{event_q}"},
        {"label": "Search", "href": f"{agents}/search{q}"},
        {"label": "Audit", "href": f"{agents}/audit{q}"},
        {"label": "Health", "href": f"{agents}/health{q}"},
        {"label": "Alerts", "href": f"{agents}/alerts{q}"},
        {"label": "Comparison", "href": f"{agents}/comparison{q}"},
        {"label": "Profile", "href": f"{agents}/profile{q}"},
        {"label": "Final Run Result", "href": f"/workspace/{project_id}/runs/{quote(run_id)}"},
    ]


def _domain(health: dict[str, Any] | None, name: str) -> dict[str, Any]:
    return next((row for row in (health or {}).get("domains") or [] if row.get("name") == name), {}) or {}


def build_agent_detail(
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
    if run.project_id != project.id:
        raise DetailNotFound("run not found")
    if event_id and not agent_id:
        raise DetailNotFound("event not found for this agent")
    if not agent_id:
        raise DetailNotFound("agent not found")

    try:
        overview = build_agent_observability_overview(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
        )
    except OverviewNotFound as exc:
        raise DetailNotFound(exc.detail) from exc

    try:
        timeline_pack = build_agent_unified_timeline(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            from_ts=from_ts,
            to_ts=to_ts,
            limit=limit,
            offset=offset,
        )
    except UnifiedTimelineNotFound as exc:
        raise DetailNotFound(exc.detail) from exc

    try:
        health = build_agent_health(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
        )
    except HealthNotFound as exc:
        raise DetailNotFound(exc.detail) from exc

    try:
        alerts = build_agent_alerts(
            db,
            project,
            run,
            agent_id=agent_id,
        )
    except AlertsNotFound as exc:
        raise DetailNotFound(exc.detail) from exc

    row: dict[str, Any] = {}
    identity = dict(overview.get("agent") or {})
    ov_activity = dict(overview.get("activity") or {})
    ov_research = dict(overview.get("research") or {})
    ov_evidence = dict(overview.get("evidence") or {})
    ov_memory = dict(overview.get("memory") or {})
    ov_execution = dict(overview.get("execution") or {})
    ov_performance = dict(overview.get("performance") or {})
    ov_trust = dict(overview.get("trust") or {})
    ov_contribution = dict(overview.get("contribution") or {})
    ov_decision = dict(overview.get("decision") or {})
    ov_impact = dict(overview.get("impact") or {})
    ov_collab = dict(overview.get("collaboration") or {})
    cmp_activity = dict(row.get("activity") or {})
    cmp_research = dict(row.get("research") or {})
    cmp_evidence = dict(row.get("evidence") or {})
    cmp_memory = dict(row.get("memory") or {})
    cmp_execution = dict(row.get("execution") or {})
    cmp_performance = dict(row.get("performance") or {})
    cmp_trust = dict(row.get("trust") or {})
    cmp_contribution = dict(row.get("contribution") or {})
    cmp_decision = dict(row.get("decision") or {})
    cmp_impact = dict(row.get("impact") or {})
    cmp_collab = dict(row.get("collaboration") or {})
    cmp_health = dict(row.get("health") or {})
    cmp_alerts = dict(row.get("alerts") or {})
    memory_domain = _domain(health, "memory")
    live = bool(overview.get("live") or timeline_pack.get("live"))
    run_pack = dict(overview.get("run") or timeline_pack.get("run") or {})
    ov_result = dict(overview.get("final_result") or {})
    available = bool(ov_result.get("available"))
    timeline = [_redact_tree(item) for item in timeline_pack.get("timeline") or []]
    selected_event = _redact_tree(timeline_pack.get("selected_event")) if timeline_pack.get("selected_event") else None
    conversation_count = ov_collab.get("conversation_count")

    agent = {
        "id": agent_id,
        "agent_id": agent_id,
        "role": _redact(identity.get("role")),
        "viewpoint": _redact(identity.get("viewpoint")),
        "responsibilities": _redact(identity.get("responsibilities")),
        "status": identity.get("status"),
    }
    activity = {
        "event_count": _pick(cmp_activity.get("event_count"), ov_activity.get("activity_count")),
        "meaningful_event_count": _pick(
            ov_activity.get("meaningful_event_count"), cmp_activity.get("meaningful_activity_count")
        ),
        "research_count": _pick(cmp_activity.get("research_count"), ov_activity.get("research_activity_count")),
        "communication_count": _pick(cmp_activity.get("communication_count"), ov_activity.get("communication_count")),
        "proposal_count": _pick(cmp_activity.get("proposal_count"), ov_activity.get("proposal_count")),
        "critique_count": _pick(cmp_activity.get("critique_count"), ov_activity.get("critique_count")),
        "href": ov_activity.get("href") or _href(project.id, run.id, "/agents/activity", agent_id, event_id),
    }
    execution = {
        "execution_count": _pick(cmp_execution.get("execution_count"), ov_execution.get("execution_count")),
        "duration_ms": _pick(cmp_execution.get("duration_ms"), ov_execution.get("duration_ms")),
        "model_call_count": _pick(cmp_execution.get("model_call_count"), ov_execution.get("model_call_count")),
        "start": _pick(cmp_execution.get("start_timestamp"), ov_execution.get("execution_start")),
        "end": _pick(cmp_execution.get("end_timestamp"), ov_execution.get("execution_end")),
        "href": ov_execution.get("href") or _href(project.id, run.id, "/agents/execution", agent_id),
    }
    research = {
        "research_activity_count": _pick(
            ov_research.get("research_activity_count"), cmp_research.get("research_count")
        ),
        "source_count": _pick(ov_research.get("source_count"), cmp_research.get("source_count")),
        "evidence_reference_count": _pick(
            ov_research.get("evidence_reference_count"), cmp_research.get("evidence_reference_count")
        ),
        "href": ov_research.get("href") or _href(project.id, run.id, "/agents/research", agent_id),
    }
    evidence = {
        "evidence_reference_count": _pick(
            ov_evidence.get("evidence_reference_count"), cmp_evidence.get("evidence_reference_count")
        ),
        "note": ov_evidence.get("note") or EVIDENCE_NOTE,
        "href": ov_evidence.get("href") or _href(project.id, run.id, "/agents/evidence", agent_id),
    }
    stored_count = _pick(ov_memory.get("memory_stored_count"), cmp_memory.get("stored_count"))
    memory_used_count = _pick(ov_memory.get("memory_used_count"), cmp_memory.get("used_count"))
    memory = {
        "stored_count": stored_count,
        "memory_used_count": memory_used_count,
        "availability": memory_domain.get("status"),
        "note": ov_memory.get("note") or MEMORY_NOTE,
        "href": ov_memory.get("href") or _href(project.id, run.id, "/agents/memory", agent_id),
    }
    performance = {
        "performance_score": _pick(ov_performance.get("performance_score"), cmp_performance.get("performance_score")),
        "score_note": ov_performance.get("score_note") or SCORE_UNAVAILABLE,
        "execution_count": ov_performance.get("execution_count"),
        "model_call_count": ov_performance.get("model_call_count"),
        "activity_count": ov_performance.get("activity_count"),
        "contribution_units": ov_performance.get("contribution_units"),
        "contribution_percentage": ov_performance.get("contribution_percentage"),
        "href": ov_performance.get("href") or _href(project.id, run.id, "/agents/performance", agent_id),
    }
    trust = {
        "finding_count": _pick(ov_trust.get("finding_count"), cmp_trust.get("finding_count")),
        "ledger_matched": _pick(ov_trust.get("ledger_matched"), cmp_trust.get("ledger_matched")),
        "supported": _pick(ov_trust.get("supported"), cmp_trust.get("supported")),
        "unsupported": _pick(ov_trust.get("unsupported"), cmp_trust.get("unsupported")),
        "contradicted": _pick(ov_trust.get("contradicted"), cmp_trust.get("contradicted")),
        "referenced_source_count": _pick(
            ov_trust.get("referenced_source_count"), cmp_trust.get("referenced_source_count")
        ),
        "trust_gate_available": ov_trust.get("trust_gate_available"),
        "trust_score": _pick(ov_trust.get("trust_score"), cmp_trust.get("trust_score")),
        "score_note": ov_trust.get("score_note") or TRUST_SCORE_UNAVAILABLE,
        "href": ov_trust.get("href") or _href(project.id, run.id, "/agents/trust", agent_id),
    }
    contribution = {
        "contribution_units": _pick(ov_contribution.get("contribution_units"), cmp_contribution.get("contribution_units")),
        "contribution_percentage": _pick(
            ov_contribution.get("contribution_percentage"), cmp_contribution.get("contribution_percentage")
        ),
        "percentage_note": ov_contribution.get("percentage_note") or cmp_contribution.get("percentage_note"),
        "meaningful_event_count": ov_contribution.get("meaningful_event_count"),
        "evidence_ref_count": ov_contribution.get("evidence_ref_count"),
        "proposal_count": ov_contribution.get("proposal_count"),
        "critique_count": ov_contribution.get("critique_count"),
        "verification": ov_contribution.get("verification"),
        "note": ov_contribution.get("note") or CONTRIBUTION_NOTE,
        "href": ov_contribution.get("href") or _href(project.id, run.id, "/agents/contribution", agent_id),
    }
    if contribution.get("contribution_percentage") is None and contribution.get("percentage_note") is None:
        contribution["percentage_note"] = PERCENTAGE_UNAVAILABLE
    decision = {
        "proposal_count": _pick(ov_decision.get("proposal_count"), cmp_decision.get("proposal_count")),
        "critique_count": _pick(ov_decision.get("critique_count"), cmp_decision.get("critique_count")),
        "votes_cast": _pick(ov_decision.get("votes_cast"), cmp_decision.get("votes_cast")),
        "decision_influence": _pick(ov_decision.get("decision_influence"), cmp_decision.get("decision_influence")),
        "decision_influence_label": ov_decision.get("decision_influence_label"),
        "note": ov_decision.get("note") or DECISION_NOTE,
        "href": ov_decision.get("href") or _href(project.id, run.id, "/agents/decision", agent_id),
    }
    impact = {
        "findings_count": _pick(ov_impact.get("findings_count"), cmp_impact.get("findings_count")),
        "proposal_count": _pick(ov_impact.get("proposal_count"), cmp_impact.get("proposal_count")),
        "critique_count": _pick(ov_impact.get("critique_count"), cmp_impact.get("critique_count")),
        "candidate_count": _pick(ov_impact.get("linked_candidate_count"), cmp_impact.get("related_candidate_count")),
        "linked_candidate_count": ov_impact.get("linked_candidate_count"),
        "decision_influence": _pick(ov_impact.get("decision_influence"), cmp_impact.get("decision_influence")),
        "decision_influence_label": ov_impact.get("decision_influence_label"),
        "note": ov_impact.get("note") or NO_CAUSAL,
        "href": ov_impact.get("href") or _href(project.id, run.id, "/agents/impact", agent_id),
    }
    collaboration = {
        "communication_count": _pick(ov_collab.get("communication_count"), cmp_collab.get("communication_count")),
        "peer_count": _pick(ov_collab.get("peer_count"), cmp_collab.get("peer_count")),
        "orchestrator_communication_count": ov_collab.get("orchestrator_communication_count"),
        "conversation_count": conversation_count,
        "conversation_available": conversation_count is not None,
        "note": ov_collab.get("note"),
        "href": ov_collab.get("href") or _href(project.id, run.id, "/agents/collaboration", agent_id),
    }
    health_out = {
        "domains_available": _pick(health.get("domains_available"), cmp_health.get("available_domains")),
        "domains_partial": _pick(health.get("domains_partial"), cmp_health.get("partial_domains")),
        "domains_unavailable": _pick(health.get("domains_unavailable"), cmp_health.get("unavailable_domains")),
        "href": _href(project.id, run.id, "/agents/health", agent_id),
    }
    info_count = _pick(alerts.get("info_count"), cmp_alerts.get("info_count"))
    warning_count = _pick(alerts.get("warning_count"), cmp_alerts.get("warning_count"))
    alerts_out = {
        "info_count": info_count,
        "warning_count": warning_count,
        "available": info_count is not None or warning_count is not None,
        "href": _href(project.id, run.id, "/agents/alerts", agent_id),
    }
    result_href = ov_result.get("href") or f"/workspace/{project.id}/runs/{quote(run.id)}"
    final_result = {
        "available": available,
        "status": RESULT_AVAILABLE if available else RESULT_MISSING,
        "href": result_href,
        "note": LIVE_NOTE if live else (RESULT_AVAILABLE if available else RESULT_MISSING),
    }
    empty_state = EMPTY_DETAIL if not timeline and activity.get("event_count") in (None, 0) else None

    return _redact_tree(
        {
            "note": NOTE,
            "privacy_note": PRIVACY_NOTE,
            "privacy_secondary": PRIVACY_SECONDARY,
            "causal_note": NO_CAUSAL,
            "live_note": LIVE_NOTE,
            "empty_select": EMPTY_SELECT,
            "empty_detail": EMPTY_DETAIL,
            "score_unavailable": SCORE_UNAVAILABLE,
            "trust_score_unavailable": TRUST_SCORE_UNAVAILABLE,
            "project_id": project.id,
            "run_id": run.id,
            "agent": agent,
            "run_status": run.state,
            "run": run_pack,
            "activity": activity,
            "execution": execution,
            "research": research,
            "evidence": evidence,
            "memory": memory,
            "performance": performance,
            "trust": trust,
            "contribution": contribution,
            "decision": decision,
            "impact": impact,
            "collaboration": collaboration,
            "health": health_out,
            "alerts": alerts_out,
            "timeline": timeline,
            "selected_event": selected_event,
            "final_result": final_result,
            "navigation": _navigation(project.id, run.id, agent_id, event_id),
            "live": live,
            "empty_state": empty_state,
            "limit": timeline_pack.get("limit"),
            "offset": timeline_pack.get("offset"),
            "total": timeline_pack.get("total"),
        }
    )
