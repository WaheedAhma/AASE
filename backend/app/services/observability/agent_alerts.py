"""Read-only observability alerts. Observable conditions only; no scores or inference."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import Project, Run
from app.services.observability.agent_health import HealthNotFound, build_agent_health
from app.services.observability.agent_trust import TrustNotFound, build_agent_trust_transparency
from app.services.trust_gate.patterns import redact_secrets

NOTE = (
    "Agent alerts list observable telemetry conditions that may require attention. "
    "They do not measure agent quality, ranking, reliability, or failure."
)
PRIVACY_NOTE = "Only observable alert metadata is shown. Private reasoning and content are excluded."
EMPTY = "No observable alerts for this run."
EMPTY_SECONDARY = "Available telemetry does not currently expose any attention-worthy conditions."
SELECT_AGENT = "Select an agent to inspect observable alerts."
LIVE_NOTE = "The run is still in progress; final-result telemetry may change."
DURATION_UNAVAILABLE = "Execution duration is not available for this telemetry."
MODEL_WITHOUT_EXEC = "Model-call telemetry exists without persisted execution metadata."
SCORE_UNAVAILABLE = "Performance score is not available for this run."
PERFORMANCE_PARTIAL = "Performance telemetry is only partially available for this run."
RESEARCH_INCOMPLETE = "Research activity exists but source or evidence metadata is incomplete."
MEMORY_USED_UNAVAILABLE = "Memory records exist but retrieval or use metadata is unavailable."
TRUST_GATE_UNAVAILABLE = "Trust-gate telemetry is not available for this run."
VERIFICATION_UNAVAILABLE = "Verification information is not available for this run."
TRUST_GATE_ATTENTION = "Trust-gate state requires attention"
PERCENTAGE_UNAVAILABLE = "Contribution percentage is not available until the run has a terminal denominator."
INFLUENCE_UNAVAILABLE = "Decision influence is not available for this run."
COLLAB_INCOMPLETE = "Communication activity exists but peer relationship metadata is incomplete."
RESULT_LIVE = "The run is still in progress; final-result telemetry may change."
RESULT_MISSING = "Final result is not available yet."
RESULT_TERMINAL_MISSING = "The run is terminal and final-result telemetry was not persisted."

ALERT_DOMAINS = frozenset(
    {
        "activity",
        "research",
        "evidence",
        "memory",
        "execution",
        "performance",
        "trust",
        "contribution",
        "decision",
        "impact",
        "collaboration",
        "result",
    }
)
ALERT_SEVERITIES = frozenset({"info", "warning"})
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
    "result": "",
}


class AlertsNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


class AlertsValidationError(Exception):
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


def _attention_flag(value: Any) -> bool:
    if value is True:
        return True
    if isinstance(value, (int, float)) and value > 0:
        return True
    return False


def _domain_map(health: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {str(row.get("name")): row for row in health.get("domains") or [] if row.get("name")}


def _href(project_id: str, run_id: str, category: str, agent_id: str | None, event_id: str | None) -> str | None:
    path = SURFACE.get(category)
    if path is None:
        return None
    base = f"/workspace/{project_id}/runs/{quote(run_id)}"
    if not path:
        return base
    query: list[str] = []
    if agent_id:
        query.append(f"agent={quote(agent_id)}")
    if event_id and agent_id:
        query.append(f"event={quote(event_id)}")
    suffix = f"?{'&'.join(query)}" if query else ""
    return f"{base}{path}{suffix}"


def _alert(
    *,
    alert_type: str,
    category: str,
    severity: str,
    title: str,
    message: str,
    agent_id: str | None,
    timestamp: str | None = None,
    event_id: str | None = None,
    source_id: str | None = None,
    memory_id: str | None = None,
    candidate_id: str | None = None,
    related_event_id: str | None = None,
    status: str | None = None,
    href: str | None = None,
) -> dict[str, Any]:
    stable = f"{category}:{alert_type}:{agent_id or 'run'}:{event_id or ''}"
    return {
        "id": _redact(stable),
        "alert_type": alert_type,
        "agent_id": agent_id,
        "category": category,
        "severity": severity,
        "title": _redact(title),
        "message": _redact(message),
        "timestamp": timestamp,
        "event_id": event_id,
        "source_id": source_id,
        "memory_id": memory_id,
        "candidate_id": candidate_id,
        "related_event_id": related_event_id or event_id,
        "status": status,
        "href": href,
    }


def _in_range(timestamp: str | None, from_ts: str | None, to_ts: str | None) -> bool:
    if not timestamp:
        return True
    if from_ts and timestamp < from_ts:
        return False
    if to_ts and timestamp > to_ts:
        return False
    return True


def build_agent_alerts(
    db: Session,
    project: Project,
    run: Run,
    *,
    agent_id: str | None = None,
    event_id: str | None = None,
    from_ts: str | None = None,
    to_ts: str | None = None,
    severity: str | None = None,
    domain: str | None = None,
    limit: int = 200,
    offset: int = 0,
) -> dict[str, Any]:
    if severity is not None and severity not in ALERT_SEVERITIES:
        raise AlertsValidationError("unknown severity")
    if domain is not None and domain not in ALERT_DOMAINS:
        raise AlertsValidationError("unknown domain")
    try:
        health = build_agent_health(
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
    except HealthNotFound as exc:
        raise AlertsNotFound(exc.detail) from exc
    trust_pack: dict[str, Any] = {}
    try:
        trust_pack = build_agent_trust_transparency(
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
    except TrustNotFound as exc:
        raise AlertsNotFound(exc.detail) from exc

    domains = _domain_map(health)
    run_block = dict(health.get("run") or {})
    live = bool(health.get("live"))
    terminal = bool(run_block.get("terminal"))
    final_available = bool((health.get("final_result") or {}).get("available"))
    scoped = bool(agent_id)
    collected: dict[tuple[str, str, str], dict[str, Any]] = {}

    def add(row: dict[str, Any]) -> None:
        key = (str(row["category"]), str(row.get("event_id") or ""), str(row.get("alert_type") or ""))
        if key not in collected:
            collected[key] = row

    def stamp(*rows: dict[str, Any]) -> str | None:
        values = [str(row.get("last_timestamp") or row.get("first_timestamp") or row.get("timestamp") or "") for row in rows]
        values = [item for item in values if item]
        return max(values) if values else None

    research = domains.get("research") or {}
    evidence = domains.get("evidence") or {}
    memory = domains.get("memory") or {}
    execution = domains.get("execution") or {}
    model_calls = domains.get("model_calls") or {}
    performance = domains.get("performance") or {}
    trust = domains.get("trust") or {}
    contribution = domains.get("contribution") or {}
    decision = domains.get("decision") or {}
    impact = domains.get("impact") or {}
    collaboration = domains.get("collaboration") or {}
    href_agent = agent_id

    if scoped and research.get("status") == "partial":
        add(
            _alert(
                alert_type="research_incomplete",
                category="research",
                severity="info",
                title="Research metadata is incomplete",
                message=RESEARCH_INCOMPLETE,
                agent_id=agent_id,
                timestamp=stamp(research),
                status=research.get("status"),
                href=_href(project.id, run.id, "research", href_agent, event_id),
            )
        )
    if scoped and evidence.get("status") == "partial":
        add(
            _alert(
                alert_type="evidence_incomplete",
                category="evidence",
                severity="info",
                title="Evidence metadata is incomplete",
                message=RESEARCH_INCOMPLETE,
                agent_id=agent_id,
                timestamp=stamp(evidence),
                status=evidence.get("status"),
                href=_href(project.id, run.id, "evidence", href_agent, event_id),
            )
        )
    if scoped and memory.get("status") == "partial":
        add(
            _alert(
                alert_type="memory_use_unavailable",
                category="memory",
                severity="info",
                title="Memory use metadata is unavailable",
                message=MEMORY_USED_UNAVAILABLE,
                agent_id=agent_id,
                timestamp=stamp(memory),
                status=memory.get("status"),
                href=_href(project.id, run.id, "memory", href_agent, event_id),
            )
        )
        used = memory.get("memory_used_count")
        if used is None:
            collected[("memory", "", "memory_use_unavailable")]["memory_used_count"] = None
    if scoped and execution.get("status") == "partial":
        add(
            _alert(
                alert_type="execution_duration",
                category="execution",
                severity="info",
                title="Execution duration is not available",
                message=DURATION_UNAVAILABLE,
                agent_id=agent_id,
                timestamp=stamp(execution),
                status=execution.get("status"),
                href=_href(project.id, run.id, "execution", href_agent, event_id),
            )
        )
    model_count = _int(model_calls.get("record_count") if model_calls else execution.get("model_call_count"))
    exec_count = _int(execution.get("record_count"))
    if scoped and _has(model_count) and not _has(exec_count):
        add(
            _alert(
                alert_type="model_calls_without_execution",
                category="execution",
                severity="info",
                title="Execution metadata is incomplete",
                message=MODEL_WITHOUT_EXEC,
                agent_id=agent_id,
                timestamp=stamp(model_calls, execution),
                status="partial",
                href=_href(project.id, run.id, "execution", href_agent, event_id),
            )
        )
    if scoped and performance.get("status") in {"available", "partial"}:
        alert_type = "performance_partial" if performance.get("status") == "partial" else "performance_score"
        add(
            _alert(
                alert_type=alert_type,
                category="performance",
                severity="info",
                title="Performance score is not available",
                message=PERFORMANCE_PARTIAL if performance.get("status") == "partial" else SCORE_UNAVAILABLE,
                agent_id=agent_id,
                timestamp=stamp(performance, execution),
                status=performance.get("status"),
                href=_href(project.id, run.id, "performance", href_agent, event_id),
            )
        )
    if scoped and contribution.get("status") == "partial":
        add(
            _alert(
                alert_type="contribution_percentage",
                category="contribution",
                severity="info",
                title="Contribution percentage is not available yet",
                message=PERCENTAGE_UNAVAILABLE,
                agent_id=agent_id,
                timestamp=stamp(contribution),
                status=contribution.get("status"),
                href=_href(project.id, run.id, "contribution", href_agent, event_id),
            )
        )
        collected[("contribution", "", "contribution_percentage")]["contribution_percentage"] = contribution.get(
            "contribution_percentage"
        )
        collected[("contribution", "", "contribution_percentage")]["contribution_units"] = contribution.get("contribution_units")
    if scoped and decision.get("status") == "partial":
        add(
            _alert(
                alert_type="decision_influence",
                category="decision",
                severity="info",
                title="Decision influence is not available",
                message=INFLUENCE_UNAVAILABLE,
                agent_id=agent_id,
                timestamp=stamp(decision),
                status=decision.get("status"),
                href=_href(project.id, run.id, "decision", href_agent, event_id),
            )
        )
        collected[("decision", "", "decision_influence")]["decision_influence"] = decision.get("decision_influence")
    if scoped and impact.get("status") in {"available", "partial"} and impact.get("decision_influence") is None and _has(
        _int(impact.get("record_count"))
    ):
        add(
            _alert(
                alert_type="impact_influence",
                category="impact",
                severity="info",
                title="Decision influence is not available",
                message=INFLUENCE_UNAVAILABLE,
                agent_id=agent_id,
                timestamp=stamp(impact),
                status=impact.get("status"),
                href=_href(project.id, run.id, "impact", href_agent, event_id),
            )
        )
        collected[("impact", "", "impact_influence")]["decision_influence"] = None
    comm_count = _int(collaboration.get("communication_count") if collaboration else collaboration.get("record_count"))
    peer_count = collaboration.get("peer_count") if "peer_count" in collaboration else None
    if scoped and (_has(comm_count) or _has(_int(collaboration.get("record_count")))) and peer_count is None:
        add(
            _alert(
                alert_type="collaboration_peers",
                category="collaboration",
                severity="info",
                title="Peer relationship metadata is incomplete",
                message=COLLAB_INCOMPLETE,
                agent_id=agent_id,
                timestamp=stamp(collaboration),
                status="partial",
                href=_href(project.id, run.id, "collaboration", href_agent, event_id),
            )
        )
        collected[("collaboration", "", "collaboration_peers")]["peer_count"] = None

    run_trust = dict(trust_pack.get("run_trust_gate") or {})
    trust_ts = run_trust.get("timestamp") or stamp(trust)
    trust_event = run_trust.get("event_id")
    if scoped and trust.get("status") == "partial" and run_trust.get("available") is not True:
        add(
            _alert(
                alert_type="trust_gate_unavailable",
                category="trust",
                severity="info",
                title="Trust-gate telemetry is not available",
                message=TRUST_GATE_UNAVAILABLE,
                agent_id=agent_id,
                timestamp=trust_ts,
                event_id=trust_event,
                status="partial",
                href=_href(project.id, run.id, "trust", href_agent, trust_event),
            )
        )
    verification = dict(trust_pack.get("verification") or {})
    if scoped and trust.get("status") in {"available", "partial"} and not verification and not trust.get("finding_count"):
        add(
            _alert(
                alert_type="verification_unavailable",
                category="trust",
                severity="info",
                title="Verification information is not available",
                message=VERIFICATION_UNAVAILABLE,
                agent_id=agent_id,
                timestamp=trust_ts,
                status=trust.get("status"),
                href=_href(project.id, run.id, "trust", href_agent, event_id),
            )
        )
    if run_trust.get("available") and (_attention_flag(run_trust.get("rejected")) or _attention_flag(run_trust.get("quarantined"))):
        add(
            _alert(
                alert_type="trust_gate_attention",
                category="trust",
                severity="warning",
                title=TRUST_GATE_ATTENTION,
                message=TRUST_GATE_ATTENTION,
                agent_id=agent_id,
                timestamp=trust_ts,
                event_id=trust_event,
                status="warning",
                href=_href(project.id, run.id, "trust", href_agent, trust_event),
            )
        )

    if live and not final_available:
        add(
            _alert(
                alert_type="final_result_live",
                category="result",
                severity="info",
                title="Final result is not available yet",
                message=RESULT_LIVE,
                agent_id=agent_id,
                timestamp=run_block.get("started_at"),
                status="unavailable",
                href=_href(project.id, run.id, "result", href_agent, None),
            )
        )
    elif terminal and not final_available:
        add(
            _alert(
                alert_type="final_result_missing",
                category="result",
                severity="warning",
                title="Final result is not available",
                message=RESULT_TERMINAL_MISSING,
                agent_id=agent_id,
                timestamp=run_block.get("completed_at") or run_block.get("started_at"),
                status="unavailable",
                href=_href(project.id, run.id, "result", href_agent, None),
            )
        )

    alerts = list(collected.values())
    if event_id:
        alerts = [row for row in alerts if row.get("event_id") in (None, event_id)]
    if severity:
        alerts = [row for row in alerts if row.get("severity") == severity]
    if domain:
        alerts = [row for row in alerts if row.get("category") == domain]
    alerts = [row for row in alerts if _in_range(row.get("timestamp"), from_ts, to_ts)]

    warnings = sorted(
        [row for row in alerts if row.get("severity") == "warning"],
        key=lambda row: (row.get("timestamp") or "", row.get("id") or ""),
        reverse=True,
    )
    infos = sorted(
        [row for row in alerts if row.get("severity") != "warning"],
        key=lambda row: (row.get("timestamp") or "", row.get("id") or ""),
        reverse=True,
    )
    ordered = warnings + infos
    total = len(ordered)
    start = max(0, offset)
    page = ordered[start : start + min(max(1, limit), 1000)]
    selected = next((row for row in page if event_id and row.get("event_id") == event_id), page[0] if page and event_id else None)
    info_count = sum(1 for row in ordered if row.get("severity") == "info")
    warning_count = sum(1 for row in ordered if row.get("severity") == "warning")
    domains_with = sorted({str(row.get("category")) for row in ordered if row.get("category")})
    empty_state = EMPTY if agent_id and total == 0 else (SELECT_AGENT if not agent_id and total == 0 else (EMPTY if total == 0 else None))

    return {
        "note": NOTE,
        "privacy_note": PRIVACY_NOTE,
        "empty_state": empty_state,
        "empty_secondary": EMPTY_SECONDARY,
        "select_agent": SELECT_AGENT,
        "live_note": LIVE_NOTE,
        "project_id": project.id,
        "run_id": run.id,
        "agent_id": agent_id,
        "run_status": health.get("run_status") or run_block.get("state"),
        "run": run_block,
        "agents": health.get("agents") or [],
        "alerts": page,
        "selected": selected,
        "filters": {
            "severity": severity,
            "domain": domain,
            "from": from_ts,
            "to": to_ts,
        },
        "available_severities": ["warning", "info"],
        "available_domains": sorted(ALERT_DOMAINS),
        "final_result": health.get("final_result"),
        "navigation": health.get("navigation") or [],
        "live": live,
        "limit": min(max(1, limit), 1000),
        "offset": max(0, offset),
        "total": total,
        "info_count": info_count,
        "warning_count": warning_count,
        "domains_with_alerts": domains_with,
    }
