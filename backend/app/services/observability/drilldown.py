"""Project observability drill-down: compose existing builders. Read-only, not a ranking."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import Project, Run
from app.services.observability.comparison import build_agent_comparison, build_run_agent_comparison
from app.services.observability.impact import build_agent_impact
from app.services.observability.project_overview import build_project_overview
from app.services.observability.project_run_history import _record
from app.services.observability.replay import build_agent_replay
from app.services.observability.run_comparison import _run_metrics
from app.services.trust_gate.patterns import redact_secrets

DRILLDOWN_NOTE = (
    "Observability shows recorded system activity and relationships. "
    "It does not measure intelligence, reasoning quality, or agent value."
)
EVENT_NOTE = "Only observable metadata is shown. Hidden reasoning and private content are excluded."
CONTRIBUTION_NOTE = "Contribution reflects recorded activity using the existing project formula."
IMPACT_NOTE = "Impact reflects recorded evidence and persisted proposal relationships."
DEFAULT_LIMIT = 50
MAX_LIMIT = 200
_META_DROP = frozenset(
    {
        "formatted",
        "findings",
        "chunks",
        "content",
        "text",
        "prompt",
        "system_prompt",
        "messages",
        "chain_of_thought",
        "reasoning",
        "cot",
        "hidden",
        "api_key",
        "authorization",
        "secret",
        "password",
        "token",
        "message",
        "excerpt",
    }
)


class DrilldownNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _safe_meta(metadata: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, value in (metadata or {}).items():
        if str(key).lower() in _META_DROP:
            continue
        if isinstance(value, str):
            out[str(key)] = redact_secrets(value)
        else:
            out[str(key)] = value
    return out


def _as_ids(value: Any) -> list[str]:
    if value is None or value == "":
        return []
    if isinstance(value, list):
        return [str(item) for item in value if item not in (None, "")]
    return [str(value)]


def _nav(project_id: str, run_id: str | None = None, agent_id: str | None = None) -> dict[str, str | None]:
    base = f"/workspace/{project_id}"
    agent_q = f"?agent={quote(agent_id)}" if agent_id else ""
    history_q = f"?agent={quote(agent_id)}" if agent_id else ""
    run_base = f"{base}/runs/{run_id}" if run_id else None
    agents = f"{run_base}/agents" if run_base else None
    return {
        "project_observability": f"{base}/observability",
        "run_analytics": f"{base}/runs/analytics",
        "run_history": f"{base}/runs/history",
        "run_comparison": f"{run_base}/compare" if run_base else None,
        "agent_observatory": f"{base}/agents/observatory",
        "agent_history": f"{base}/agents/history{history_q}",
        "agent_trends": f"{base}/agents/trends{history_q}",
        "agent_replay": f"{agents}/replay{agent_q}" if agents else None,
        "agent_trace": f"{agents}{agent_q}#agent-trace" if agents else None,
        "agent_discussion": f"{agents}/discussion{agent_q}" if agents else None,
        "agent_impact": f"{agents}{agent_q}#agent-impact" if agents else None,
        "agent_contribution": f"{agents}{agent_q}#agent-contribution" if agents else None,
        "performance": f"{agents}{agent_q}#agent-performance" if agents else None,
        "memory": f"{agents}{agent_q}#agent-memory" if agents else None,
        "communications": f"{agents}/communications" if agents else None,
        "agent_workspace": agents,
        "evidence": f"{run_base}/evidence" if run_base else None,
        "candidates": f"{run_base}/candidates" if run_base else None,
        "agent_comparison": f"{agents}/comparison{agent_q}" if agents else None,
    }


def _run_card(db: Session, run: Run) -> dict[str, Any]:
    row = _record(_run_metrics(db, run))
    return {
        "run_id": row["run_id"],
        "state": row["state"],
        "question": redact_secrets(str(row["question"])) if row.get("question") else None,
        "started_at": row.get("started_at"),
        "completed_at": row.get("completed_at"),
        "duration": row.get("duration"),
        "live": row.get("live", False),
        "terminal": row.get("terminal", False),
        "agent_count": row.get("agent_count", 0),
        "activity_count": row.get("activity_count", 0),
        "communications": row.get("communication_count", 0),
        "conversations": row.get("conversation_count", 0),
        "explorations": row.get("exploration_count", 0),
        "proposals": row.get("proposal_count", 0),
        "critiques": row.get("critique_count", 0),
        "memory_used": row.get("memory_used", 0),
        "memory_stored": row.get("memory_stored", 0),
        "model_calls": row.get("model_calls", 0),
        "model_tokens": row.get("model_tokens"),
        "execution_count": row.get("execution_count"),
        "execution_duration": row.get("execution_duration"),
        "evidence_refs": row.get("evidence_refs"),
        "candidate_count": row.get("candidate_count", 0),
    }


def _agent_card(row: dict[str, Any]) -> dict[str, Any]:
    execution = row.get("execution")
    model = row.get("model") or {}
    memory = row.get("memory") or {}
    contrib = row.get("contribution") or {}
    impact = row.get("impact") or {}
    activity = row.get("activity") or {}
    comm = row.get("communications") or {}
    return {
        "agent_id": row["agent_id"],
        "role": row.get("role"),
        "memory_scope": row.get("memory_scope"),
        "activity_count": activity.get("activity_count", 0),
        "communications": (comm.get("sent") or 0) + (comm.get("received") or 0),
        "communications_sent": comm.get("sent", 0),
        "communications_received": comm.get("received", 0),
        "memory_stored": memory.get("stored_count", 0),
        "memory_used": memory.get("used_in_run", 0),
        "model_calls": model.get("calls", 0),
        "model_tokens": model.get("total_tokens"),
        "model_cost": model.get("cost_usd"),
        "model_latency": model.get("latency_ms"),
        "execution_count": None if execution is None else execution.get("count"),
        "execution_duration": None if execution is None else execution.get("duration_ms"),
        "evidence_refs": impact.get("evidence_ref_count"),
        "contribution_units": contrib.get("units", 0),
        "contribution_percentage": contrib.get("percentage"),
        "decision_influence": impact.get("decision_influence"),
        "linked_candidate_ids": (impact.get("linked_candidate_ids") or [])
        if isinstance(impact.get("linked_candidate_ids"), list)
        else [],
    }


def _event_card(item: dict[str, Any], run_id: str, agent_id: str, role: str | None) -> dict[str, Any]:
    meta = _safe_meta(dict(item.get("metadata") or {}))
    related_ids: list[str] = []
    for key in ("evidence_refs", "memory_ids", "candidate_ids", "candidate_id", "message_id"):
        related_ids.extend(_as_ids(meta.get(key)))
    return {
        "event_id": item.get("event_id"),
        "type": item.get("type"),
        "stage": item.get("stage"),
        "timestamp": item.get("timestamp"),
        "status": item.get("status"),
        "title": redact_secrets(str(item["title"])) if item.get("title") else None,
        "source_kind": item.get("source"),
        "source_event_id": item.get("event_id"),
        "agent_id": agent_id,
        "role": role,
        "run_id": run_id,
        "related_ids": sorted(set(related_ids)),
        "metadata": meta,
    }


def _related(item: dict[str, Any], agent: dict[str, Any]) -> dict[str, Any]:
    kind = str(item.get("type") or "")
    meta = item.get("metadata") or {}
    notes: list[str] = []
    evidence = _as_ids(meta.get("evidence_refs"))
    memory = _as_ids(meta.get("memory_ids"))
    candidates = _as_ids(meta.get("candidate_id") or meta.get("candidate_ids"))
    linked = list(agent.get("linked_candidate_ids") or [])
    influence = agent.get("decision_influence")
    if kind == "proposal" and linked:
        candidates = list(dict.fromkeys(candidates + linked))
    if kind == "exploration":
        if evidence:
            notes.append("Evidence references recorded")
        elif meta.get("evidence_ref_count") == 0:
            notes.append("Evidence references recorded")
    if kind in {"proposal", "candidate"} and candidates:
        if influence is True:
            notes.append("A proposal from this agent is linked to the selected candidate")
        else:
            notes.append("Linked to recorded candidate")
    if kind == "model_call":
        notes.append("Model telemetry recorded")
    if kind == "execution":
        notes.append("Execution telemetry recorded")
    communication = kind in {"communication_sent", "communication_received", "communication"}
    discussion = communication or kind == "conversation"
    performance = kind in {"model_call", "execution"}
    memory_link = kind == "memory_retrieval" and bool(memory)
    return {
        "evidence": evidence or None,
        "candidate": candidates or None,
        "communication": communication or None,
        "memory": memory or None,
        "performance": True if performance else None,
        "discussion": True if discussion else None,
        "notes": notes,
    }


def _project_summary(overview: dict[str, Any]) -> dict[str, Any]:
    summary = overview["summary"]
    return {
        "activity_count": summary["activity_count"],
        "communications": summary["communications"],
        "memory_used": summary["memory_used"],
        "model_calls": summary["model_calls"],
        "model_tokens": summary.get("model_tokens"),
        "execution_count": summary.get("execution_count"),
        "execution_duration": summary.get("execution_duration"),
        "evidence_refs": summary.get("evidence_refs"),
        "contribution_units": None,
        "contribution_percentage": None,
        "decision_influence": None,
        "agent_count": summary["agent_count"],
        "run_count": summary["total_runs"],
        "candidate_count": summary["candidate_count"],
    }


def _run_summary(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "activity_count": row["activity_count"],
        "communications": row["communications"],
        "memory_used": row["memory_used"],
        "model_calls": row["model_calls"],
        "model_tokens": row.get("model_tokens"),
        "execution_count": row.get("execution_count"),
        "execution_duration": row.get("execution_duration"),
        "evidence_refs": row.get("evidence_refs"),
        "contribution_units": None,
        "contribution_percentage": None,
        "decision_influence": None,
        "agent_count": row["agent_count"],
        "run_count": 1,
        "candidate_count": row["candidate_count"],
    }


def _agent_summary(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "activity_count": row["activity_count"],
        "communications": row["communications"],
        "memory_used": row["memory_used"],
        "model_calls": row["model_calls"],
        "model_tokens": row.get("model_tokens"),
        "execution_count": row.get("execution_count"),
        "execution_duration": row.get("execution_duration"),
        "evidence_refs": row.get("evidence_refs"),
        "contribution_units": row["contribution_units"],
        "contribution_percentage": row.get("contribution_percentage"),
        "decision_influence": row.get("decision_influence"),
        "agent_count": 1,
        "run_count": 1,
        "candidate_count": None,
    }


def build_observability_drilldown(
    db: Session,
    project: Project,
    *,
    run_id: str | None = None,
    agent_id: str | None = None,
    event_id: str | None = None,
    limit: int = DEFAULT_LIMIT,
    offset: int = 0,
) -> dict[str, Any]:
    safe_limit = min(max(1, limit), MAX_LIMIT)
    safe_offset = max(0, offset)
    run: Run | None = None
    if run_id:
        run = db.get(Run, str(run_id))
        if run is None or run.project_id != project.id:
            raise DrilldownNotFound("run not found")

    if run is None:
        overview = build_project_overview(db, project, run_limit=safe_limit, agent_limit=safe_limit)
        runs = overview["runs"]
        return {
            "note": DRILLDOWN_NOTE,
            "level": "project",
            "project": {"project_id": project.id, "name": project.name},
            "run": None,
            "agent": None,
            "event": None,
            "navigation": _nav(project.id),
            "summary": _project_summary(overview),
            "related": None,
            "runs": [
                {
                    "run_id": row["run_id"],
                    "question": row.get("question"),
                    "state": row.get("state"),
                    "started_at": row.get("started_at"),
                    "live": row.get("live", False),
                }
                for row in runs
            ],
            "agents": [],
            "events": [],
            "live": overview.get("live", False),
            "limit": safe_limit,
            "offset": safe_offset,
            "filtered_count": overview.get("filtered_run_count", len(runs)),
            "contribution_note": CONTRIBUTION_NOTE,
            "impact_note": IMPACT_NOTE,
            "event_note": EVENT_NOTE,
        }

    run_card = _run_card(db, run)
    comparison = build_run_agent_comparison(
        db, run, sort_by="agent_id", order="asc", limit=MAX_LIMIT, offset=0
    )
    agent_rows = [_agent_card(row) for row in comparison.get("agents") or []]
    agent_rows.sort(key=lambda row: row["agent_id"])
    live = bool(run_card.get("live"))

    if not agent_id:
        page = agent_rows[safe_offset : safe_offset + safe_limit]
        return {
            "note": DRILLDOWN_NOTE,
            "level": "run",
            "project": {"project_id": project.id, "name": project.name},
            "run": run_card,
            "agent": None,
            "event": None,
            "navigation": _nav(project.id, run.id),
            "summary": _run_summary(run_card),
            "related": None,
            "runs": [
                {
                    "run_id": run_card["run_id"],
                    "question": run_card.get("question"),
                    "state": run_card.get("state"),
                    "started_at": run_card.get("started_at"),
                    "live": live,
                }
            ],
            "agents": page,
            "events": [],
            "live": live,
            "limit": safe_limit,
            "offset": safe_offset,
            "filtered_count": len(agent_rows),
            "contribution_note": CONTRIBUTION_NOTE,
            "impact_note": IMPACT_NOTE,
            "event_note": EVENT_NOTE,
        }

    selected = next((row for row in agent_rows if row["agent_id"] == agent_id), None)
    pack = build_agent_comparison(db, run, agent_id)
    replay = build_agent_replay(db, run, agent_id, limit=MAX_LIMIT, offset=0)
    if selected is None or pack is None or replay is None:
        raise DrilldownNotFound("agent not found for this run")
    agent_card = _agent_card(pack["agent"])
    impact_pack = build_agent_impact(db, run, agent_id)
    if impact_pack is not None:
        proposals = (impact_pack.get("agent") or {}).get("proposals") or {}
        agent_card["linked_candidate_ids"] = list(proposals.get("linked_candidate_ids") or [])
        decision = (impact_pack.get("agent") or {}).get("decision") or {}
        agent_card["decision_influence"] = decision.get("decision_influence")
    events = [_event_card(item, run.id, agent_id, agent_card.get("role")) for item in replay.get("timeline") or []]
    event_page = events[safe_offset : safe_offset + safe_limit]

    event_card = None
    related = None
    level = "agent"
    if event_id:
        match_item = next(
            (item for item in (replay.get("timeline") or []) if str(item.get("event_id")) == str(event_id)),
            None,
        )
        if match_item is None:
            raise DrilldownNotFound("event not found for this agent")
        event_card = _event_card(match_item, run.id, agent_id, agent_card.get("role"))
        related = _related(match_item, agent_card)
        level = "event"

    return {
        "note": DRILLDOWN_NOTE,
        "level": level,
        "project": {"project_id": project.id, "name": project.name},
        "run": run_card,
        "agent": agent_card,
        "event": event_card,
        "navigation": _nav(project.id, run.id, agent_id),
        "summary": _agent_summary(agent_card),
        "related": related,
        "runs": [
            {
                "run_id": run_card["run_id"],
                "question": run_card.get("question"),
                "state": run_card.get("state"),
                "started_at": run_card.get("started_at"),
                "live": live,
            }
        ],
        "agents": [agent_card],
        "events": event_page if event_card is None else [event_card],
        "live": live,
        "limit": safe_limit,
        "offset": safe_offset,
        "filtered_count": 1 if event_card is not None else len(events),
        "contribution_note": CONTRIBUTION_NOTE,
        "impact_note": IMPACT_NOTE,
        "event_note": EVENT_NOTE,
    }
