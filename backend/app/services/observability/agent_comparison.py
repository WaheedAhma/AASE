"""Read-only observability comparison across agents. Telemetry only; no ranking or scores."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import AgentEvent, Project, Run
from app.services.observability.agent_activity import ActivityNotFound, build_agent_activity_workspace
from app.services.observability.agent_alerts import AlertsNotFound, build_agent_alerts
from app.services.observability.agent_health import HealthNotFound, build_agent_health
from app.services.observability.agent_trust import TrustNotFound, build_agent_trust_transparency
from app.services.trust_gate.patterns import redact_secrets

NOTE = (
    "Observable comparison. These values describe recorded telemetry for the selected agents. "
    "They are not quality scores or rankings."
)
PRIVACY_NOTE = "Only observable comparison metadata is shown. Private reasoning and content are excluded."
DISCLAIMER = "These values describe recorded telemetry. They are not quality scores or rankings."
EMPTY_AGENTS = "No agents are available for comparison."
EMPTY_SECONDARY = "This run does not currently contain observable agent records."
SELECT_TWO = "Select at least two agents to compare."
SCORE_UNAVAILABLE = "Performance score: Not available for this run"
TRUST_UNAVAILABLE = "Trust score: Not available for this run"
PERCENTAGE_UNAVAILABLE = "Contribution percentage is not available until the run has a terminal denominator."
RESULT_AVAILABLE = "Final result available"
RESULT_MISSING = "Final result is not available yet."
LIVE_NOTE = "The run is still in progress. Comparison data may change."
SURFACE = {
    "activity": "/agents/activity",
    "research": "/agents/research",
    "evidence": "/agents/evidence",
    "memory": "/agents/memory",
    "execution": "/agents/execution",
    "performance": "/agents/performance",
    "trust": "/agents/trust",
    "contribution": "/agents/contribution",
    "decision": "/agents/decision",
    "impact": "/agents/impact",
    "collaboration": "/agents/collaboration",
    "health": "/agents/health",
    "alerts": "/agents/alerts",
}


class ComparisonTransparencyNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _redact(value: Any) -> Any:
    if isinstance(value, str):
        return redact_secrets(value)
    return value


def _parse_ids(raw: list[str] | None) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for item in raw or []:
        for part in str(item).split(","):
            aid = part.strip()
            if aid and aid not in seen:
                seen.add(aid)
                out.append(aid)
    return out


def _dom(health: dict[str, Any], name: str) -> dict[str, Any]:
    return next((row for row in health.get("domains") or [] if row.get("name") == name), {}) or {}


def _href(project_id: str, run_id: str, path: str, agent_id: str, event_id: str | None = None) -> str:
    query = [f"agent={quote(agent_id)}"]
    if event_id:
        query.append(f"event={quote(event_id)}")
    return f"/workspace/{project_id}/runs/{quote(run_id)}{path}?{'&'.join(query)}"


def _safe_event(row: AgentEvent) -> dict[str, Any]:
    return {
        "event_id": row.id,
        "agent_id": row.agent_id,
        "timestamp": row.created_at.isoformat() if row.created_at else None,
        "event_type": row.event_type,
        "category": row.event_type,
        "status": None,
        "related_event_id": None,
        "source_id": None,
        "memory_id": None,
        "candidate_id": None,
    }


def build_agent_comparison(
    db: Session,
    project: Project,
    run: Run,
    *,
    agent_ids: list[str] | None = None,
    event_id: str | None = None,
    from_ts: str | None = None,
    to_ts: str | None = None,
    limit: int = 200,
    offset: int = 0,
) -> dict[str, Any]:
    requested = _parse_ids(agent_ids)
    try:
        listing = build_agent_activity_workspace(db, project, run)
    except ActivityNotFound as exc:
        raise ComparisonTransparencyNotFound(exc.detail) from exc
    available = [str(row.get("agent_id")) for row in listing.get("agents") or [] if row.get("agent_id")]
    available_set = set(available)
    if requested:
        for aid in requested:
            if aid not in available_set:
                raise ComparisonTransparencyNotFound("agent not found")
        selected_ids = list(requested)
    else:
        selected_ids = list(available)
    if event_id and not requested:
        raise ComparisonTransparencyNotFound("event not found for this agent")
    selected_event = None
    if event_id:
        event_row = (
            db.query(AgentEvent)
            .filter(AgentEvent.id == event_id, AgentEvent.run_id == run.id)
            .first()
        )
        if event_row is None or event_row.agent_id not in set(selected_ids):
            raise ComparisonTransparencyNotFound("event not found for this agent")
        selected_event = _safe_event(event_row)

    ordered = sorted(selected_ids)
    total_selected = len(ordered)
    start = max(0, offset)
    page_ids = ordered[start : start + min(max(1, limit), 1000)]
    rows: list[dict[str, Any]] = []
    cards = {str(row.get("agent_id")): row for row in listing.get("agents") or []}

    for aid in page_ids:
        try:
            health = build_agent_health(
                db,
                project,
                run,
                agent_id=aid,
                event_id=event_id if selected_event and selected_event.get("agent_id") == aid else None,
                from_ts=from_ts,
                to_ts=to_ts,
                limit=min(max(1, limit), 1000),
                offset=0,
            )
        except HealthNotFound as exc:
            raise ComparisonTransparencyNotFound(exc.detail) from exc
        try:
            alerts = build_agent_alerts(
                db,
                project,
                run,
                agent_id=aid,
                from_ts=from_ts,
                to_ts=to_ts,
                limit=min(max(1, limit), 1000),
                offset=0,
            )
        except AlertsNotFound as exc:
            raise ComparisonTransparencyNotFound(exc.detail) from exc
        try:
            trust_pack = build_agent_trust_transparency(
                db,
                project,
                run,
                agent_id=aid,
                from_ts=from_ts,
                to_ts=to_ts,
                limit=min(max(1, limit), 1000),
                offset=0,
            )
        except TrustNotFound as exc:
            raise ComparisonTransparencyNotFound(exc.detail) from exc
        card = cards.get(aid) or {}
        activity = _dom(health, "activity")
        research = _dom(health, "research")
        evidence = _dom(health, "evidence")
        memory = _dom(health, "memory")
        execution = _dom(health, "execution")
        performance = _dom(health, "performance")
        trust_summary = dict(trust_pack.get("summary") or {})
        verification = dict(trust_pack.get("verification") or {})
        trust_dom = _dom(health, "trust")
        contribution = _dom(health, "contribution")
        decision = _dom(health, "decision")
        impact = _dom(health, "impact")
        collaboration = _dom(health, "collaboration")
        event_for_links = event_id if selected_event and selected_event.get("agent_id") == aid else None
        rows.append(
            {
                "agent_id": aid,
                "role": _redact(card.get("role")) if isinstance(card.get("role"), str) else card.get("role"),
                "viewpoint": _redact(card.get("viewpoint")) if isinstance(card.get("viewpoint"), str) else card.get("viewpoint"),
                "status": card.get("status"),
                "activity": {
                    "event_count": activity.get("record_count"),
                    "meaningful_activity_count": activity.get("meaningful_event_count"),
                    "research_count": activity.get("research_activity_count"),
                    "communication_count": activity.get("communication_count"),
                    "proposal_count": activity.get("proposal_count"),
                    "critique_count": activity.get("critique_count"),
                },
                "research": {
                    "research_count": research.get("record_count"),
                    "source_count": research.get("source_count"),
                    "evidence_reference_count": research.get("evidence_reference_count"),
                },
                "evidence": {
                    "evidence_reference_count": evidence.get("record_count"),
                    "source_count": evidence.get("source_count"),
                },
                "memory": {
                    "stored_count": memory.get("memory_stored_count"),
                    "retrieved_count": memory.get("memory_retrieval_count"),
                    "used_count": memory.get("memory_used_count"),
                },
                "execution": {
                    "execution_count": execution.get("record_count"),
                    "duration_ms": execution.get("duration_ms"),
                    "model_call_count": execution.get("model_call_count"),
                    "start_timestamp": execution.get("first_timestamp"),
                    "end_timestamp": execution.get("last_timestamp"),
                },
                "performance": {
                    "performance_score": performance.get("performance_score"),
                    "status": performance.get("status"),
                    "score_note": SCORE_UNAVAILABLE,
                },
                "trust": {
                    "finding_count": trust_summary.get("finding_count", verification.get("finding_count", trust_dom.get("record_count"))),
                    "ledger_matched": trust_summary.get("verification_count", verification.get("ledger_matched")),
                    "supported": trust_summary.get("supported", verification.get("supported")),
                    "unsupported": trust_summary.get("unsupported", verification.get("unsupported")),
                    "contradicted": trust_summary.get("contradicted", verification.get("contradicted")),
                    "referenced_source_count": trust_summary.get("referenced_source_count"),
                    "trust_score": trust_dom.get("trust_score"),
                    "score_note": TRUST_UNAVAILABLE,
                },
                "contribution": {
                    "contribution_units": contribution.get("contribution_units"),
                    "contribution_percentage": contribution.get("contribution_percentage"),
                    "percentage_note": PERCENTAGE_UNAVAILABLE
                    if contribution.get("contribution_percentage") is None
                    else contribution.get("percentage_note"),
                },
                "decision": {
                    "proposal_count": decision.get("proposal_count"),
                    "critique_count": decision.get("critique_count"),
                    "votes_cast": decision.get("votes_cast"),
                    "decision_influence": decision.get("decision_influence"),
                },
                "impact": {
                    "findings_count": impact.get("findings_count"),
                    "proposal_count": impact.get("proposal_count"),
                    "critique_count": impact.get("critique_count"),
                    "related_candidate_count": impact.get("linked_candidate_count"),
                    "decision_influence": impact.get("decision_influence"),
                },
                "collaboration": {
                    "communication_count": collaboration.get("communication_count"),
                    "peer_count": collaboration.get("peer_count"),
                },
                "health": {
                    "available_domains": health.get("domains_available"),
                    "partial_domains": health.get("domains_partial"),
                    "unavailable_domains": health.get("domains_unavailable"),
                },
                "alerts": {
                    "info_count": alerts.get("info_count"),
                    "warning_count": alerts.get("warning_count"),
                },
                "hrefs": {
                    name: _href(project.id, run.id, path, aid, event_for_links) for name, path in SURFACE.items()
                },
            }
        )

    run_block = dict(listing.get("run") or {})
    live = bool(listing.get("live") or run_block.get("live"))
    try:
        sample = build_agent_health(db, project, run, from_ts=from_ts, to_ts=to_ts, limit=1, offset=0)
        final = sample.get("final_result") or {}
        navigation = sample.get("navigation") or []
        run_status = sample.get("run_status") or run_block.get("state")
    except HealthNotFound as exc:
        raise ComparisonTransparencyNotFound(exc.detail) from exc
    final_available = bool(final.get("available"))
    empty_state = EMPTY_AGENTS if not available else (SELECT_TWO if total_selected == 1 else None)

    return {
        "note": NOTE,
        "privacy_note": PRIVACY_NOTE,
        "disclaimer": DISCLAIMER,
        "empty_state": empty_state,
        "empty_secondary": EMPTY_SECONDARY,
        "select_two": SELECT_TWO,
        "live_note": LIVE_NOTE,
        "project_id": project.id,
        "run_id": run.id,
        "run_status": run_status,
        "run": run_block,
        "agent_ids": ordered,
        "agents": [
            {
                "agent_id": row.get("agent_id"),
                "role": _redact(row.get("role")) if isinstance(row.get("role"), str) else row.get("role"),
                "viewpoint": _redact(row.get("viewpoint")) if isinstance(row.get("viewpoint"), str) else row.get("viewpoint"),
            }
            for row in listing.get("agents") or []
        ],
        "rows": rows,
        "selected_event": selected_event,
        "final_result": {
            "available": final_available,
            "status": RESULT_AVAILABLE if final_available else RESULT_MISSING,
            "href": final.get("href") or f"/workspace/{project.id}/runs/{quote(run.id)}",
            "note": LIVE_NOTE if live else (RESULT_AVAILABLE if final_available else RESULT_MISSING),
        },
        "navigation": navigation,
        "live": live,
        "agent_count": len(available),
        "selected_agent_count": total_selected,
        "final_result_available": final_available,
        "limit": min(max(1, limit), 1000),
        "offset": max(0, offset),
        "total": total_selected,
    }
