"""Agent trust and reliability transparency. Read-only composition of persisted records."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import EvidenceSource, FinalOutput, Project, Run, RunEvent
from app.services.observability.communications import build_run_communications
from app.services.observability.contribution import build_run_agent_contribution
from app.services.observability.execution import EXECUTION_EVENT
from app.services.observability.replay import MAX_LIMIT as REPLAY_MAX, build_agent_replay
from app.services.trust_gate.patterns import redact_secrets

NOTE = (
    "Agent trust and reliability shows recorded trust-gate and verification metadata for this run. "
    "It does not measure intelligence, honesty, or agent quality."
)
EVENT_NOTE = "Only observable trust and reliability metadata is shown."
PRIVACY_NOTE = "Private reasoning and hidden evaluation details are not shown."
EVIDENCE_NOTE = "Evidence content is private; only observable references are shown."
RELATED_NOTE = "Related observable record"
RUN_TRUST_NOTE = "Run-level trust-gate telemetry. It is not attributed to a single agent."
EMPTY_SELECT = "Select an agent to inspect trust and reliability activity."
EMPTY_TRUST = "No recorded trust activity for this agent."
EMPTY_VALIDATION = "No recorded validation activity for this agent."
EMPTY_VERIFICATION = "No recorded verification activity for this agent."
EMPTY_AGENTS = "No recorded agents for this run."
EMPTY_RESULT = "Final result is not available yet."
RESULT_AVAILABLE = "Final result available"
LIVE_NOTE = "The run is still in progress. Trust and reliability data may change."
DECISION_TYPES = frozenset({"proposal", "critique", "critic"})
CATEGORY_MAP = {
    EXECUTION_EVENT: "execution",
    "proposal": "decision",
    "critique": "decision",
    "critic": "decision",
    "final_output": "result",
    "result": "result",
    "trust_gate": "trust",
}
TITLES = {
    "execution": "Execution",
    "decision": "Related decision record",
    "result": "Result",
    "trust": "Trust-gate activity",
    "verification": "Verification",
    "validation": "Validation",
    "reliability": "Reliability",
}


class TrustNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _redact(value: Any) -> Any:
    if isinstance(value, str):
        return redact_secrets(value)
    return value


def _safe_id(value: Any) -> str | None:
    if value in (None, ""):
        return None
    text = redact_secrets(str(value))
    return text or None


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
            {"label": "Execution", "href": f"{agents}/execution{q}"},
            {"label": "Research", "href": f"{agents}/research{q}"},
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


def _run_trust_gate(db: Session, run: Run) -> dict[str, Any]:
    row = (
        db.query(RunEvent)
        .filter(RunEvent.run_id == run.id, RunEvent.stage == "trust_gate")
        .order_by(RunEvent.created_at.desc(), RunEvent.id.desc())
        .first()
    )
    if row is None:
        return {
            "scope": "run",
            "available": False,
            "event_id": None,
            "timestamp": None,
            "trusted": None,
            "quarantined": None,
            "rejected": None,
            "deduplicated": None,
            "snapshot_version": None,
            "note": RUN_TRUST_NOTE,
        }
    payload = dict(row.payload or {})
    return {
        "scope": "run",
        "available": True,
        "event_id": row.id,
        "timestamp": _iso(row.created_at),
        "trusted": payload.get("trusted"),
        "quarantined": payload.get("quarantined"),
        "rejected": payload.get("rejected"),
        "deduplicated": payload.get("deduplicated"),
        "snapshot_version": payload.get("snapshot_version") or run.snapshot_version,
        "note": RUN_TRUST_NOTE,
    }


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
        "scope": "agent",
        "note": RELATED_NOTE,
        "related_event_id": str(event_id),
    }


def build_agent_trust_transparency(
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
        raise TrustNotFound("run not found")
    if event_id and not agent_id:
        raise TrustNotFound("event not found for this agent")
    try:
        pack = build_agent_activity_workspace(db, project, run, agent_id=agent_id, event_id=event_id)
    except ActivityNotFound as exc:
        raise TrustNotFound(exc.detail) from exc

    contrib = build_run_agent_contribution(db, run)
    contrib_by = {row["agent_id"]: row for row in contrib.get("agents") or []}
    result_row = db.query(FinalOutput).filter(FinalOutput.run_id == run.id).first()
    run_trust = _run_trust_gate(db, run)
    start = _parse_ts(from_ts)
    end = _parse_ts(to_ts)
    live = bool((pack.get("run") or {}).get("live"))
    terminal = bool((pack.get("run") or {}).get("terminal"))
    base = f"/workspace/{project.id}/runs/{quote(run.id)}"

    agents_out: list[dict[str, Any]] = []
    for card in pack.get("agents") or []:
        aid = card["agent_id"]
        verification = dict((contrib_by.get(aid) or {}).get("contribution", {}).get("verification") or {})
        agents_out.append(
            {
                "agent_id": aid,
                "role": _redact(card.get("role")) if isinstance(card.get("role"), str) else card.get("role"),
                "viewpoint": _redact(card.get("viewpoint")) if isinstance(card.get("viewpoint"), str) else card.get("viewpoint"),
                "trust_score": None,
                "ledger_matched": verification.get("ledger_matched"),
            }
        )
    agents_out.sort(key=lambda row: str(row["agent_id"]))
    selected_card = next((row for row in agents_out if row["agent_id"] == agent_id), None) if agent_id else None

    sources: list[dict[str, Any]] = []
    verification: dict[str, Any] | None = None
    validations: list[dict[str, Any]] = []
    decisions: list[dict[str, Any]] = []
    communications: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = []
    summary = None
    selected_event = None

    if agent_id:
        replay = build_agent_replay(db, run, agent_id, limit=REPLAY_MAX, offset=0) or {}
        source_ids: list[str] = []
        seen_sources: set[str] = set()
        for item in replay.get("timeline") or []:
            event_type = str(item.get("type") or "")
            row = _timeline_row(item, agent_id)
            if row and _in_range(row.get("timestamp"), start, end):
                timeline.append(row)
                if event_type in DECISION_TYPES:
                    decisions.append(
                        {
                            "event_id": row["event_id"],
                            "timestamp": row.get("timestamp"),
                            "event_type": event_type,
                            "note": RELATED_NOTE,
                        }
                    )
            if event_type == "context_pack":
                meta = dict(item.get("metadata") or {})
                for sid in meta.get("source_ids") or []:
                    text = _safe_id(sid)
                    if text and text not in seen_sources:
                        seen_sources.add(text)
                        source_ids.append(text)
        if source_ids:
            rows = (
                db.query(EvidenceSource)
                .filter(EvidenceSource.run_id == run.id, EvidenceSource.id.in_(source_ids))
                .order_by(EvidenceSource.created_at.asc(), EvidenceSource.id.asc())
                .all()
            )
            for row in rows:
                stamp = _iso(row.created_at)
                if not _in_range(stamp, start, end):
                    continue
                sources.append(
                    {
                        "source_id": row.id,
                        "trust_status": row.trust_status,
                        "source_class": row.source_class,
                        "timestamp": stamp,
                        "note": EVIDENCE_NOTE,
                    }
                )
        contrib_card = contrib_by.get(agent_id) or {}
        raw_ver = dict((contrib_card.get("contribution") or {}).get("verification") or {})
        verification = {
            "finding_count": raw_ver.get("finding_count"),
            "ledger_matched": raw_ver.get("ledger_matched"),
            "supported": raw_ver.get("supported"),
            "unsupported": raw_ver.get("unsupported"),
            "contradicted": raw_ver.get("contradicted"),
        }
        related_ids = {str(item.get("event_id")) for item in timeline if item.get("event_id")}
        for item in build_run_communications(db, run).get("communications") or []:
            related = str(item.get("event_id") or item.get("related_event_id") or "")
            sender = item.get("sender_agent_id")
            receiver = item.get("receiver_agent_id") or item.get("receiver")
            if related and related in related_ids and (sender == agent_id or receiver == agent_id):
                safe = _safe_comm(item)
                if _in_range(safe.get("timestamp"), start, end):
                    communications.append(safe)
        if run_trust.get("available") and run_trust.get("event_id"):
            stamp = run_trust.get("timestamp")
            if _in_range(stamp, start, end):
                timeline.append(
                    {
                        "timestamp": stamp,
                        "category": "trust",
                        "event_type": "trust_gate",
                        "title": TITLES["trust"],
                        "event_id": run_trust.get("event_id"),
                        "agent_id": None,
                        "scope": "run",
                        "note": RUN_TRUST_NOTE,
                        "related_event_id": run_trust.get("event_id"),
                    }
                )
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
                        "scope": "run",
                        "note": RELATED_NOTE,
                        "related_event_id": result_row.id,
                    }
                )
        timeline.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("event_id") or "")))
        decisions.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("event_id") or "")))
        communications.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("communication_id") or "")))
        has_context_pack = any(str(item.get("type") or "") == "context_pack" for item in replay.get("timeline") or [])
        summary = {
            "trust_score": None,
            "trust_status": None,
            "reliability_status": None,
            "verification_count": verification.get("ledger_matched"),
            "validation_count": None,
            "supported": verification.get("supported"),
            "unsupported": verification.get("unsupported"),
            "contradicted": verification.get("contradicted"),
            "finding_count": verification.get("finding_count"),
            "referenced_source_count": len(sources) if has_context_pack else None,
        }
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
                    "scope": "agent",
                    "note": EVENT_NOTE,
                    "related_event_id": event_id,
                }

    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), 1000)
    page = timeline[safe_offset : safe_offset + safe_limit]
    has_agent_trust = bool(sources) or (verification or {}).get("ledger_matched") is not None
    empty_state = EMPTY_SELECT if not agent_id else (EMPTY_TRUST if agent_id and not has_agent_trust else None)

    return {
        "note": NOTE,
        "event_note": EVENT_NOTE,
        "privacy_note": PRIVACY_NOTE,
        "evidence_note": EVIDENCE_NOTE,
        "related_note": RELATED_NOTE,
        "live_note": LIVE_NOTE,
        "empty_select": EMPTY_SELECT,
        "empty_trust": EMPTY_TRUST,
        "empty_validation": EMPTY_VALIDATION,
        "empty_verification": EMPTY_VERIFICATION,
        "empty_agents": EMPTY_AGENTS,
        "empty_result": EMPTY_RESULT,
        "project_id": project.id,
        "run": pack.get("run"),
        "agents": agents_out,
        "selected_agent": selected_card,
        "summary": summary,
        "run_trust_gate": run_trust,
        "verification": verification,
        "validations": validations,
        "referenced_sources": sources,
        "decision_relationships": decisions,
        "communications": communications,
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
