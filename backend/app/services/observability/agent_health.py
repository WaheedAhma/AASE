"""Read-only observability health/coverage. Availability states only, no scores."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import Project, Run
from app.services.observability.agent_audit import AuditNotFound, build_agent_audit
from app.services.observability.agent_overview import OverviewNotFound, build_agent_observability_overview
from app.services.observability.agent_unified_timeline import UnifiedTimelineNotFound, build_agent_unified_timeline
from app.services.trust_gate.patterns import redact_secrets

NOTE = (
    "Observability health reports whether persisted telemetry exists for each surface. "
    "It does not measure agent quality, ranking, or success."
)
PRIVACY_NOTE = "Only observable metadata is shown. Private reasoning and content are excluded."
DISCLAIMER = (
    "Telemetry availability describes what was persisted for this run. "
    "It does not measure agent quality or success."
)
UNAVAILABLE_MEANING = "Unavailable means telemetry was not persisted; it does not mean the agent failed."
SELECT_AGENT = "Select an agent to inspect telemetry availability."
EMPTY_TELEMETRY = "No observable telemetry has been persisted for this agent in this run."
LIVE_NOTE = "The run is still in progress. Observability coverage may change."
SCORE_UNAVAILABLE = "Performance score is not available for this run."
PERCENTAGE_UNAVAILABLE = "Contribution percentage is not available until the run has a terminal denominator."
RESULT_AVAILABLE = "Final result is available."
RESULT_MISSING = "Final result is not available yet."


class HealthNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _redact(value: Any) -> Any:
    if isinstance(value, str):
        return redact_secrets(value)
    return value


def _int(value: Any) -> int | None:
    if value is None:
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _has(count: int | None) -> bool:
    return count is not None and count > 0


def _stamps(rows: list[dict[str, Any]]) -> tuple[str | None, str | None]:
    values = [str(row.get("timestamp")) for row in rows if row.get("timestamp")]
    if not values:
        return None, None
    return min(values), max(values)


def _rows_for(timeline: list[dict[str, Any]], *categories: str) -> list[dict[str, Any]]:
    wanted = set(categories)
    return [row for row in timeline if str(row.get("category") or "") in wanted]


def _domain(
    name: str,
    status: str,
    record_count: int | None,
    message: str,
    *,
    first_timestamp: str | None = None,
    last_timestamp: str | None = None,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    row: dict[str, Any] = {
        "name": name,
        "status": status,
        "record_count": record_count,
        "message": _redact(message),
        "first_timestamp": first_timestamp,
        "last_timestamp": last_timestamp,
    }
    if extra:
        for key, value in extra.items():
            row[key] = _redact(value) if isinstance(value, str) else value
    return row


def _presence(count: int | None, *, missing_detail: bool = False) -> tuple[str, int | None]:
    if count is None:
        return "unavailable", None
    if count == 0:
        return "unavailable", 0
    if missing_detail:
        return "partial", count
    return "available", count


def _msg(status: str, available: str, partial: str, unavailable: str) -> str:
    if status == "available":
        return available
    if status == "partial":
        return partial
    return f"{unavailable} {UNAVAILABLE_MEANING}"


def _count_or_len(explicit: int | None, rows: list[dict[str, Any]], *, use_len: bool) -> int | None:
    if explicit is not None:
        return explicit
    if use_len:
        return len(rows)
    return None


def build_agent_health(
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
    try:
        overview = build_agent_observability_overview(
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
    except OverviewNotFound as exc:
        raise HealthNotFound(exc.detail) from exc
    try:
        timeline_pack = build_agent_unified_timeline(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            from_ts=from_ts,
            to_ts=to_ts,
            limit=min(max(1, limit), 1000),
            offset=0,
        )
    except UnifiedTimelineNotFound as exc:
        raise HealthNotFound(exc.detail) from exc
    try:
        audit_pack = build_agent_audit(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            from_ts=from_ts,
            to_ts=to_ts,
            limit=min(max(1, limit), 1000),
            offset=0,
        )
    except AuditNotFound as exc:
        raise HealthNotFound(exc.detail) from exc

    timeline = list(timeline_pack.get("timeline") or [])
    run_block = overview.get("run") or {}
    live = bool(overview.get("live"))
    scoped = bool(agent_id)
    activity = dict(overview.get("activity") or {})
    research = dict(overview.get("research") or {})
    evidence = dict(overview.get("evidence") or {})
    memory = dict(overview.get("memory") or {})
    execution = dict(overview.get("execution") or {})
    performance = dict(overview.get("performance") or {})
    trust = dict(overview.get("trust") or {})
    contribution = dict(overview.get("contribution") or {})
    decision = dict(overview.get("decision") or {})
    impact = dict(overview.get("impact") or {})
    collaboration = dict(overview.get("collaboration") or {})
    final = dict(overview.get("final_result") or {})

    act_rows = _rows_for(timeline, "activity")
    research_rows = _rows_for(timeline, "research")
    evidence_rows = _rows_for(timeline, "evidence")
    memory_rows = _rows_for(timeline, "memory")
    exec_rows = _rows_for(timeline, "execution")
    model_rows = _rows_for(timeline, "model_call")
    collab_rows = _rows_for(timeline, "communication", "conversation")
    decision_rows = _rows_for(timeline, "decision")
    impact_rows = _rows_for(timeline, "impact")
    trust_rows = _rows_for(timeline, "trust")

    activity_count = _count_or_len(_int(activity.get("activity_count")), act_rows, use_len=not scoped)
    research_count = _count_or_len(_int(research.get("research_activity_count")), research_rows, use_len=not scoped)
    evidence_count = _count_or_len(_int(evidence.get("evidence_reference_count")), evidence_rows, use_len=not scoped)
    memory_stored = _int(memory.get("memory_stored_count")) if scoped else len(memory_rows)
    memory_retrieved = _int(memory.get("memory_retrieval_count")) if scoped else None
    memory_used = memory.get("memory_used_count") if scoped else None
    memory_count = None if memory_stored is None and memory_retrieved is None else (memory_stored or 0) + (memory_retrieved or 0)
    execution_count = _count_or_len(_int(execution.get("execution_count")), exec_rows, use_len=not scoped)
    duration = execution.get("duration_ms") if scoped else None
    model_count = _int(execution.get("model_call_count")) if scoped else None
    if model_count is None:
        model_count = len(model_rows)
    contrib_units = _int(contribution.get("contribution_units")) if scoped else len(_rows_for(timeline, "contribution"))
    contrib_pct = contribution.get("contribution_percentage") if scoped else None
    proposal_count = _int(decision.get("proposal_count")) if scoped else sum(
        1 for row in decision_rows if row.get("event_type") == "proposal"
    )
    critique_count = _int(decision.get("critique_count")) if scoped else sum(
        1 for row in decision_rows if row.get("event_type") in {"critique", "critic"}
    )
    decision_count = None if proposal_count is None and critique_count is None else (proposal_count or 0) + (critique_count or 0)
    findings = _int(impact.get("findings_count")) if scoped else (len(impact_rows) or len(research_rows))
    impact_count = findings if findings is not None else decision_count
    comm_count = _int(collaboration.get("communication_count")) if scoped else len(_rows_for(timeline, "communication"))
    convo_count = _int(collaboration.get("conversation_count")) if scoped else len(_rows_for(timeline, "conversation"))
    peer_count = collaboration.get("peer_count") if scoped else None
    collab_count = None if comm_count is None and convo_count is None else (comm_count or 0) + (convo_count or 0)
    timeline_total = _int(timeline_pack.get("total"))
    if timeline_total is None:
        timeline_total = len(timeline)
    audit_total = _int(audit_pack.get("total"))
    first_all, last_all = _stamps(timeline)
    trust_gate = trust.get("trust_gate_available") if scoped else (True if trust_rows else False)
    verification = _int(trust.get("finding_count")) if scoped else (len(trust_rows) if trust_rows else None)

    domains: list[dict[str, Any]] = []

    first, last = _stamps(act_rows)
    status, count = _presence(activity_count)
    domains.append(
        _domain(
            "activity",
            status,
            count,
            _msg(status, "Observable activity records are available.", "Activity telemetry is partial.", "No persisted activity telemetry was recorded."),
            first_timestamp=first,
            last_timestamp=last,
            extra={
                "research_activity_count": _int(activity.get("research_activity_count")) if scoped else len(research_rows),
                "communication_count": _int(activity.get("communication_count")) if scoped else comm_count,
                "proposal_count": _int(activity.get("proposal_count")) if scoped else proposal_count,
                "critique_count": _int(activity.get("critique_count")) if scoped else critique_count,
                "meaningful_event_count": activity.get("meaningful_event_count") if scoped else None,
            },
        )
    )

    first, last = _stamps(research_rows)
    refs = _int(research.get("evidence_reference_count")) if scoped else None
    status, count = _presence(research_count, missing_detail=scoped and _has(research_count) and refs is None)
    domains.append(
        _domain(
            "research",
            status,
            count,
            _msg(status, "Observable research records are available.", "Research activity exists but evidence references are unavailable.", "No persisted research telemetry was recorded."),
            first_timestamp=first,
            last_timestamp=last,
            extra={"source_count": research.get("source_count") if scoped else None, "evidence_reference_count": refs},
        )
    )

    first, last = _stamps(evidence_rows)
    status, count = _presence(evidence_count)
    domains.append(
        _domain(
            "evidence",
            status,
            count,
            _msg(status, "Observable evidence references are available.", "Evidence telemetry is partial.", "No persisted evidence telemetry was recorded."),
            first_timestamp=first,
            last_timestamp=last,
            extra={"source_count": evidence.get("source_count") if scoped else None},
        )
    )

    first, last = _stamps(memory_rows)
    status, count = _presence(memory_count, missing_detail=scoped and _has(memory_stored) and memory_used is None)
    domains.append(
        _domain(
            "memory",
            status,
            count,
            _msg(status, "Observable memory records are available.", "Memory records exist but used-count telemetry is unavailable.", "No persisted memory telemetry was recorded."),
            first_timestamp=first,
            last_timestamp=last,
            extra={
                "memory_stored_count": memory_stored,
                "memory_retrieval_count": memory_retrieved,
                "memory_used_count": memory_used,
            },
        )
    )

    first, last = _stamps(exec_rows)
    status, count = _presence(execution_count, missing_detail=scoped and _has(execution_count) and duration is None)
    domains.append(
        _domain(
            "execution",
            status,
            count,
            _msg(status, "Observable execution records are available.", "Execution events exist but duration is unavailable.", "No persisted execution telemetry was recorded."),
            first_timestamp=first or (execution.get("execution_start") if scoped else None),
            last_timestamp=last or (execution.get("execution_end") if scoped else None),
            extra={"duration_ms": duration, "model_call_count": model_count},
        )
    )

    first, last = _stamps(model_rows)
    status, count = _presence(model_count)
    domains.append(
        _domain(
            "model_calls",
            status,
            count,
            _msg(status, "Attributed model-call telemetry is available.", "Model-call telemetry is partial.", "No attributed model-call telemetry was recorded."),
            first_timestamp=first,
            last_timestamp=last,
        )
    )

    perf_count = _int(performance.get("activity_count")) if scoped else activity_count
    if perf_count is None:
        perf_count = execution_count if execution_count is not None else model_count
    status, count = _presence(perf_count)
    perf_message = SCORE_UNAVAILABLE if status != "unavailable" else _msg(status, "", "", "No persisted performance telemetry was recorded.")
    domains.append(
        _domain(
            "performance",
            status,
            count,
            perf_message,
            extra={
                "performance_score": None,
                "score_note": SCORE_UNAVAILABLE,
                "execution_count": execution_count,
                "model_call_count": model_count,
            },
        )
    )

    first, last = _stamps(trust_rows)
    trust_present = _has(verification) or trust_gate is True or bool(trust_rows)
    trust_status = "unavailable" if not trust_present else ("partial" if scoped and trust_present and trust_gate is not True else "available")
    trust_count = verification if verification is not None else (len(trust_rows) if trust_rows else None)
    domains.append(
        _domain(
            "trust",
            trust_status,
            trust_count if trust_present or trust_count == 0 else None,
            _msg(trust_status, "Observable trust telemetry is available.", "Trust verification exists but trust-gate telemetry is missing.", "No persisted trust telemetry was recorded."),
            first_timestamp=first,
            last_timestamp=last,
            extra={"trust_score": None, "trust_gate_available": trust_gate},
        )
    )

    contrib_status, contrib_count = _presence(contrib_units, missing_detail=scoped and contrib_units is not None and contrib_units > 0 and contrib_pct is None)
    domains.append(
        _domain(
            "contribution",
            contrib_status,
            contrib_count,
            PERCENTAGE_UNAVAILABLE if contrib_status == "partial" else _msg(contrib_status, "Observable contribution records are available.", PERCENTAGE_UNAVAILABLE, "No persisted contribution telemetry was recorded."),
            extra={
                "contribution_units": contrib_units,
                "contribution_percentage": contrib_pct,
                "percentage_note": contribution.get("percentage_note") if scoped else (PERCENTAGE_UNAVAILABLE if contrib_pct is None else None),
            },
        )
    )

    first, last = _stamps(decision_rows)
    influence = decision.get("decision_influence") if scoped else None
    status, count = _presence(decision_count, missing_detail=scoped and _has(decision_count) and influence is None)
    domains.append(
        _domain(
            "decision",
            status,
            count,
            _msg(status, "Observable decision participation records are available.", "Decision activity exists; recorded influence is unavailable.", "No persisted decision telemetry was recorded."),
            first_timestamp=first,
            last_timestamp=last,
            extra={
                "proposal_count": proposal_count,
                "critique_count": critique_count,
                "votes_cast": decision.get("votes_cast") if scoped else None,
                "decision_influence": influence,
            },
        )
    )

    first, last = _stamps(impact_rows or research_rows)
    status, count = _presence(impact_count)
    domains.append(
        _domain(
            "impact",
            status,
            count,
            _msg(status, "Observable impact records are available.", "Observable impact telemetry is partial.", "No persisted impact telemetry was recorded."),
            first_timestamp=first,
            last_timestamp=last,
            extra={
                "findings_count": findings,
                "proposal_count": impact.get("proposal_count") if scoped else proposal_count,
                "critique_count": impact.get("critique_count") if scoped else critique_count,
                "linked_candidate_count": impact.get("linked_candidate_count") if scoped else None,
                "decision_influence": impact.get("decision_influence") if scoped else None,
            },
        )
    )

    first, last = _stamps(collab_rows)
    status, count = _presence(collab_count)
    domains.append(
        _domain(
            "collaboration",
            status,
            count,
            _msg(status, "Observable collaboration records are available.", "Collaboration telemetry is partial.", "No persisted collaboration telemetry was recorded."),
            first_timestamp=first,
            last_timestamp=last,
            extra={"communication_count": comm_count, "peer_count": peer_count, "conversation_count": convo_count},
        )
    )

    status, count = _presence(timeline_total)
    domains.append(
        _domain(
            "timeline",
            status,
            count,
            _msg(status, "Observable timeline records are available.", "Timeline telemetry is partial.", "No persisted timeline telemetry was recorded."),
            first_timestamp=first_all,
            last_timestamp=last_all,
        )
    )

    status, count = _presence(audit_total)
    domains.append(
        _domain(
            "audit",
            status,
            count,
            _msg(status, "Observable audit records are available.", "Audit telemetry is partial.", "No persisted audit telemetry was recorded."),
        )
    )

    final_available = bool(final.get("available"))
    domains.append(
        _domain(
            "final_result",
            "available" if final_available else "unavailable",
            1 if final_available else 0,
            RESULT_AVAILABLE if final_available else RESULT_MISSING,
        )
    )

    coverage = {
        "available": sum(1 for row in domains if row["status"] == "available"),
        "partial": sum(1 for row in domains if row["status"] == "partial"),
        "unavailable": sum(1 for row in domains if row["status"] == "unavailable"),
    }
    nonempty = any(row["status"] != "unavailable" or (row["record_count"] or 0) > 0 for row in domains if row["name"] not in {"final_result"})
    empty_state = SELECT_AGENT if not agent_id else (EMPTY_TELEMETRY if not nonempty else None)

    return {
        "note": NOTE,
        "privacy_note": PRIVACY_NOTE,
        "disclaimer": DISCLAIMER,
        "unavailable_meaning": UNAVAILABLE_MEANING,
        "live_note": LIVE_NOTE,
        "empty_state": empty_state,
        "select_agent": SELECT_AGENT,
        "empty_telemetry": EMPTY_TELEMETRY,
        "project_id": project.id,
        "run_id": run.id,
        "agent_id": agent_id,
        "run_status": (run_block or {}).get("state"),
        "run": run_block,
        "agents": overview.get("agents") or [],
        "domains": domains,
        "coverage": coverage,
        "domains_available": coverage["available"],
        "domains_partial": coverage["partial"],
        "domains_unavailable": coverage["unavailable"],
        "final_result": {
            "available": final_available,
            "status": RESULT_AVAILABLE if final_available else RESULT_MISSING,
            "href": final.get("href"),
            "note": LIVE_NOTE if live else (RESULT_AVAILABLE if final_available else RESULT_MISSING),
        },
        "navigation": overview.get("navigation") or [],
        "live": live,
        "limit": min(max(1, limit), 1000),
        "offset": max(0, offset),
        "total": len(domains),
    }
