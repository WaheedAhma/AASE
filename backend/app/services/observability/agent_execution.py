"""Agent execution and runtime transparency. Read-only composition of persisted records."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import FinalOutput, ModelCall, Project, Run
from app.services.observability.communications import build_run_communications
from app.services.observability.comparison import MAX_LIMIT as COMPARISON_MAX, build_run_agent_comparison
from app.services.observability.execution import EXECUTION_EVENT
from app.services.observability.performance import build_run_agent_performance
from app.services.observability.replay import MAX_LIMIT as REPLAY_MAX, build_agent_replay
from app.services.trust_gate.patterns import redact_secrets

NOTE = (
    "Agent execution shows recorded runtime and model-call metadata for this run. "
    "It does not measure intelligence, reasoning quality, or execution quality."
)
EVENT_NOTE = "Only observable execution metadata is shown."
MODEL_NOTE = "Model-call details are limited to observable metadata."
PRIVACY_NOTE = "Private reasoning and content are not shown."
EMPTY_SELECT = "Select an agent to inspect execution activity."
EMPTY_EXECUTION = "No recorded execution activity for this agent."
EMPTY_MODEL = "No recorded model calls for this agent."
EMPTY_RESEARCH = "No recorded research execution for this agent."
EMPTY_COMM = "No recorded communication activity for this agent."
EMPTY_AGENTS = "No recorded agents for this run."
EMPTY_RESULT = "Final result is not available yet."
RESULT_AVAILABLE = "Final result available"
LIVE_NOTE = "The run is still in progress. Execution data may change."
CATEGORY_MAP = {
    EXECUTION_EVENT: "execution",
    "model_call": "model_call",
    "exploration": "research",
    "context_pack": "research",
    "communication": "communication",
    "communication_sent": "communication",
    "communication_received": "communication",
    "conversation": "conversation",
    "memory_retrieval": "memory",
    "proposal": "decision",
    "critique": "decision",
    "critic": "decision",
    "final_output": "result",
    "result": "result",
}
TITLES = {
    "execution": "Execution",
    "model_call": "Model call",
    "research": "Research activity",
    "communication": "Communication",
    "conversation": "Conversation",
    "memory": "Memory",
    "decision": "Decision",
    "result": "Result",
}


class ExecutionNotFound(Exception):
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
            {"label": "Research", "href": f"{agents}/research{q}"},
            {"label": "Evidence & Data", "href": f"{agents}/evidence{q}"},
            {"label": "Memory", "href": f"{agents}/memory{q}"},
            {"label": "Decision", "href": f"{agents}/decision{q}"},
            {"label": "Collaboration", "href": f"{agents}/collaboration{q}"},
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
    meta = dict(item.get("metadata") or {})
    return {
        "timestamp": item.get("timestamp"),
        "category": category,
        "event_type": event_type,
        "title": TITLES.get(category, "Recorded activity"),
        "event_id": str(event_id),
        "agent_id": agent_id,
        "status": item.get("status") or meta.get("status"),
        "duration_ms": meta.get("duration_ms") if category == "execution" else None,
        "related_event_id": str(event_id),
        "evidence_reference_count": meta.get("evidence_ref_count") if category == "research" else None,
        "source_reference_count": meta.get("context_source_count") if category == "research" else None,
    }


def build_agent_execution_transparency(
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
        raise ExecutionNotFound("run not found")
    if event_id and not agent_id:
        raise ExecutionNotFound("event not found for this agent")
    try:
        pack = build_agent_activity_workspace(db, project, run, agent_id=agent_id, event_id=event_id)
    except ActivityNotFound as exc:
        raise ExecutionNotFound(exc.detail) from exc

    perf = build_run_agent_performance(db, run)
    perf_by = {row["agent_id"]: row for row in perf.get("agents") or []}
    comparison = build_run_agent_comparison(db, run, sort_by="agent_id", order="asc", limit=COMPARISON_MAX, offset=0)
    result_row = db.query(FinalOutput).filter(FinalOutput.run_id == run.id).first()
    start = _parse_ts(from_ts)
    end = _parse_ts(to_ts)
    live = bool((pack.get("run") or {}).get("live"))
    terminal = bool((pack.get("run") or {}).get("terminal"))
    base = f"/workspace/{project.id}/runs/{quote(run.id)}"

    agents_out: list[dict[str, Any]] = []
    for card in pack.get("agents") or []:
        aid = card["agent_id"]
        performance = perf_by.get(aid) or {}
        execution = dict(performance.get("execution") or {})
        model = dict(performance.get("model") or {})
        agents_out.append(
            {
                "agent_id": aid,
                "role": _redact(card.get("role")) if isinstance(card.get("role"), str) else card.get("role"),
                "viewpoint": _redact(card.get("viewpoint")) if isinstance(card.get("viewpoint"), str) else card.get("viewpoint"),
                "execution_count": execution.get("runs"),
                "model_call_count": model.get("calls"),
                "duration_ms": execution.get("duration_ms"),
            }
        )
    agents_out.sort(key=lambda row: str(row["agent_id"]))
    selected_card = next((row for row in agents_out if row["agent_id"] == agent_id), None) if agent_id else None

    executions: list[dict[str, Any]] = []
    model_calls: list[dict[str, Any]] = []
    research: list[dict[str, Any]] = []
    communications: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = []
    summary = None
    selected_event = None

    if agent_id:
        replay = build_agent_replay(db, run, agent_id, limit=REPLAY_MAX, offset=0) or {}
        for item in replay.get("timeline") or []:
            row = _timeline_row(item, agent_id)
            if not row:
                continue
            if not _in_range(row.get("timestamp"), start, end):
                continue
            timeline.append(row)
            if row["category"] == "execution":
                executions.append(
                    {
                        "event_id": row["event_id"],
                        "timestamp": row.get("timestamp"),
                        "agent_id": agent_id,
                        "status": row.get("status"),
                        "duration_ms": row.get("duration_ms"),
                        "event_type": EXECUTION_EVENT,
                    }
                )
            elif row["category"] == "research":
                research.append(
                    {
                        "event_id": row["event_id"],
                        "timestamp": row.get("timestamp"),
                        "event_type": row.get("event_type"),
                        "title": row.get("title"),
                        "evidence_reference_count": row.get("evidence_reference_count"),
                        "source_reference_count": row.get("source_reference_count"),
                        "related_event_id": row.get("event_id"),
                    }
                )
        calls = (
            db.query(ModelCall)
            .filter(ModelCall.run_id == run.id, ModelCall.agent_id == agent_id)
            .order_by(ModelCall.created_at.asc(), ModelCall.id.asc())
            .all()
        )
        seen_calls = {str(row.get("event_id")) for row in timeline if row.get("category") == "model_call"}
        for row in calls:
            stamp = _iso(row.created_at)
            if not _in_range(stamp, start, end):
                continue
            model_calls.append(
                {
                    "model_call_id": row.id,
                    "agent_id": row.agent_id,
                    "timestamp": stamp,
                    "model": _redact(row.model_alias) if row.model_alias else None,
                    "related_event_id": None,
                }
            )
            if row.id not in seen_calls:
                timeline.append(
                    {
                        "timestamp": stamp,
                        "category": "model_call",
                        "event_type": "model_call",
                        "title": TITLES["model_call"],
                        "event_id": row.id,
                        "agent_id": agent_id,
                        "status": None,
                        "duration_ms": None,
                        "related_event_id": row.id,
                        "evidence_reference_count": None,
                        "source_reference_count": None,
                    }
                )
                seen_calls.add(row.id)
        raw_comms = build_run_communications(db, run).get("communications") or []
        for item in raw_comms:
            sender = item.get("sender_agent_id")
            receiver = item.get("receiver_agent_id") or item.get("receiver")
            if sender != agent_id and receiver != agent_id:
                continue
            safe = _safe_comm(item)
            if not _in_range(safe.get("timestamp"), start, end):
                continue
            communications.append(safe)
        seen_ids = {str(row.get("event_id")) for row in timeline}
        if result_row is not None and result_row.id not in seen_ids:
            stamp = _iso(result_row.created_at)
            if _in_range(stamp, start, end):
                timeline.append(
                    {
                        "timestamp": stamp,
                        "category": "result",
                        "event_type": "result",
                        "title": TITLES["result"],
                        "event_id": result_row.id,
                        "agent_id": None,
                        "status": None,
                        "duration_ms": None,
                        "related_event_id": result_row.id,
                        "evidence_reference_count": None,
                        "source_reference_count": None,
                    }
                )
        timeline.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("event_id") or "")))
        executions.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("event_id") or "")))
        model_calls.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("model_call_id") or "")))
        research.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("event_id") or "")))
        communications.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("communication_id") or "")))
        performance = perf_by.get(agent_id) or {}
        execution = dict(performance.get("execution") or {})
        model = dict(performance.get("model") or {})
        summary = {
            "execution_count": execution.get("runs"),
            "execution_start": executions[0].get("timestamp") if executions else None,
            "execution_end": executions[-1].get("timestamp") if executions else None,
            "duration": execution.get("duration_ms"),
            "event_count": performance.get("activity_count"),
            "model_call_count": model.get("calls"),
            "research_count": (
                (performance.get("exploration_count") or 0) + (performance.get("context_pack_count") or 0)
                if performance
                else None
            ),
            "communication_count": (
                (performance.get("communications_sent") or 0) + (performance.get("communications_received") or 0)
                if performance
                else None
            ),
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
                        str((pack.get("selected_event") or {}).get("event_type") or (pack.get("selected_event") or {}).get("type") or ""),
                    ),
                    "title": TITLES.get(
                        CATEGORY_MAP.get(
                            str(
                                (pack.get("selected_event") or {}).get("event_type")
                                or (pack.get("selected_event") or {}).get("type")
                                or ""
                            ),
                            "",
                        ),
                        "Recorded activity",
                    ),
                    "agent_id": agent_id,
                    "note": EVENT_NOTE,
                }

    safe_offset = max(0, offset)
    safe_limit = min(max(1, limit), 1000)
    page = timeline[safe_offset : safe_offset + safe_limit]
    empty_state = EMPTY_SELECT if not agent_id else (EMPTY_EXECUTION if agent_id and not executions else None)
    comparison_rows = []
    for row in comparison.get("agents") or []:
        execution = row.get("execution")
        model = dict(row.get("model") or {})
        comparison_rows.append(
            {
                "agent_id": row.get("agent_id"),
                "role": _redact(row.get("role")) if isinstance(row.get("role"), str) else row.get("role"),
                "execution_count": None if execution is None else execution.get("count"),
                "model_calls": model.get("calls"),
            }
        )

    return {
        "note": NOTE,
        "event_note": EVENT_NOTE,
        "model_note": MODEL_NOTE,
        "privacy_note": PRIVACY_NOTE,
        "live_note": LIVE_NOTE,
        "empty_select": EMPTY_SELECT,
        "empty_execution": EMPTY_EXECUTION,
        "empty_model": EMPTY_MODEL,
        "empty_research": EMPTY_RESEARCH,
        "empty_communication": EMPTY_COMM,
        "empty_agents": EMPTY_AGENTS,
        "empty_result": EMPTY_RESULT,
        "project_id": project.id,
        "run": pack.get("run"),
        "agents": agents_out,
        "selected_agent": selected_card,
        "summary": summary,
        "executions": executions,
        "model_calls": model_calls,
        "research_activities": research,
        "communications": communications,
        "timeline": page,
        "comparison": comparison_rows,
        "selected_event": selected_event,
        "final_result": {
            "available": result_row is not None,
            "status": RESULT_AVAILABLE if result_row is not None else EMPTY_RESULT,
            "href": base,
            "note": LIVE_NOTE if live and not terminal else (RESULT_AVAILABLE if result_row is not None else EMPTY_RESULT),
            "output_id": result_row.id if result_row is not None else None,
            "recorded_at": _iso(result_row.created_at) if result_row is not None else None,
        },
        "related_links": _related_links(
            project.id,
            run.id,
            agent_id,
            event_id,
            result_row is not None,
        ),
        "live": live,
        "empty_state": empty_state,
        "limit": safe_limit,
        "offset": safe_offset,
        "total": len(timeline),
    }
