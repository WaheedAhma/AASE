"""Observability investigation workspace: compose drill-down and replay. Read-only."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import Project, Run
from app.services.observability.drilldown import (
    DEFAULT_LIMIT,
    MAX_LIMIT,
    DrilldownNotFound,
    build_observability_drilldown,
)
from app.services.observability.replay import build_agent_replay
from app.services.trust_gate.patterns import redact_secrets

INVESTIGATION_NOTE = (
    "Observability Investigation shows recorded system activity and relationships. "
    "It does not measure intelligence, reasoning quality, or agent value."
)
EVENT_NOTE = "Only observable metadata is shown. Hidden reasoning and private content are excluded."


def _timeline_item(item: dict[str, Any]) -> dict[str, Any]:
    title = item.get("title")
    return {
        "event_id": item.get("event_id"),
        "timestamp": item.get("timestamp"),
        "category": item.get("category"),
        "title": redact_secrets(str(title)) if title else None,
        "stage": item.get("stage"),
        "status": item.get("status"),
        "type": item.get("type"),
    }


def _drilldown_href(project_id: str, run_id: str | None, agent_id: str | None, event_id: str | None) -> str:
    path = f"/workspace/{project_id}/observability/drilldown"
    parts: list[str] = []
    if run_id:
        parts.append(f"run={quote(run_id)}")
    if agent_id:
        parts.append(f"agent={quote(agent_id)}")
    if event_id:
        parts.append(f"event={quote(event_id)}")
    return f"{path}?{'&'.join(parts)}" if parts else path


def _related_links(
    pack: dict[str, Any],
    project_id: str,
    *,
    run_id: str | None,
    agent_id: str | None,
    event_id: str | None,
) -> list[dict[str, str]]:
    nav = pack.get("navigation") or {}
    related = pack.get("related") or {}
    links: list[dict[str, str]] = []

    def add(label: str, href: str | None) -> None:
        if href:
            links.append({"label": label, "href": href})

    add("View Project Observatory", nav.get("agent_observatory"))
    add("View Drill-down", _drilldown_href(project_id, run_id, agent_id, event_id))
    if run_id:
        add("View Run Analytics", f"/workspace/{project_id}/runs/{quote(run_id)}/analytics")
        add("View Run Comparison", nav.get("run_comparison"))
    if agent_id:
        add("View Agent Replay", nav.get("agent_replay"))
        add("View Agent Trace", nav.get("agent_trace"))
        add("View Contribution", nav.get("agent_contribution"))
        add("View Impact", nav.get("agent_impact"))
        add("View Performance", nav.get("performance"))
        add("View Memory", nav.get("memory"))
    if related.get("discussion"):
        add("View Discussion", nav.get("agent_discussion"))
    if related.get("communication"):
        add("View Communications", nav.get("communications"))
    if related.get("evidence"):
        add("View Evidence", nav.get("evidence"))
    if related.get("candidate"):
        add("View Candidates", nav.get("candidates"))
    if related.get("memory") and not agent_id:
        add("View Memory", nav.get("memory"))
    if related.get("performance") and not agent_id:
        add("View Performance", nav.get("performance"))

    seen: set[str] = set()
    unique: list[dict[str, str]] = []
    for item in links:
        key = f"{item['label']}|{item['href']}"
        if key in seen:
            continue
        seen.add(key)
        unique.append(item)
    return unique


def _pack(
    db: Session,
    project: Project,
    *,
    run_id: str | None,
    agent_id: str | None,
    event_id: str | None,
    limit: int,
    offset: int,
) -> dict[str, Any]:
    return build_observability_drilldown(
        db,
        project,
        run_id=run_id,
        agent_id=agent_id,
        event_id=event_id,
        limit=limit,
        offset=offset,
    )


def build_observability_investigation(
    db: Session,
    project: Project,
    *,
    run_id: str | None = None,
    agent_id: str | None = None,
    event_id: str | None = None,
    limit: int = DEFAULT_LIMIT,
    offset: int = 0,
) -> dict[str, Any]:
    if (agent_id or event_id) and not run_id:
        raise DrilldownNotFound("run not found")
    if event_id and not agent_id:
        raise DrilldownNotFound("event not found for this agent")

    project_pack = _pack(db, project, run_id=None, agent_id=None, event_id=None, limit=limit, offset=0)
    runs = project_pack.get("runs") or []
    agents: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = []
    focus = project_pack

    if run_id:
        run_pack = _pack(db, project, run_id=run_id, agent_id=None, event_id=None, limit=MAX_LIMIT, offset=0)
        agents = run_pack.get("agents") or []
        focus = run_pack
        if agent_id:
            focus = _pack(
                db,
                project,
                run_id=run_id,
                agent_id=agent_id,
                event_id=event_id,
                limit=limit,
                offset=offset,
            )
            run = db.get(Run, str(run_id))
            if run is None or run.project_id != project.id:
                raise DrilldownNotFound("run not found")
            replay = build_agent_replay(db, run, agent_id, limit=MAX_LIMIT, offset=0)
            if replay is None:
                raise DrilldownNotFound("agent not found for this run")
            timeline = [_timeline_item(item) for item in replay.get("timeline") or []]
            agent = dict(focus["agent"]) if focus.get("agent") else None
            if agent is not None:
                viewpoint = replay.get("viewpoint")
                agent["viewpoint"] = redact_secrets(str(viewpoint)) if viewpoint not in (None, "") else None
                focus = {**focus, "agent": agent}

    agent = focus.get("agent")
    event = focus.get("event")
    selected_run = (focus.get("run") or {}).get("run_id") if focus.get("run") else None
    selected_agent = agent["agent_id"] if agent else None
    selected_event = event.get("event_id") if event else None
    return {
        "note": INVESTIGATION_NOTE,
        "event_note": EVENT_NOTE,
        "level": focus["level"],
        "project": {
            "project_id": project.id,
            "name": project.name,
            "run_count": (project_pack.get("summary") or {}).get("run_count"),
            "selected_run_id": selected_run,
            "selected_agent_id": selected_agent,
            "selected_event_id": selected_event,
        },
        "run": focus.get("run"),
        "agent": agent,
        "event": event,
        "related": focus.get("related"),
        "related_links": _related_links(
            focus,
            project.id,
            run_id=selected_run,
            agent_id=selected_agent,
            event_id=selected_event,
        ),
        "navigation": focus.get("navigation") or {},
        "runs": runs,
        "agents": agents,
        "timeline": timeline,
        "live": focus.get("live", False),
        "contribution_note": focus.get("contribution_note"),
        "impact_note": focus.get("impact_note"),
    }
