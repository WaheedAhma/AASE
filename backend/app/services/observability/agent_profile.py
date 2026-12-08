"""Agent profile observatory: compose transparency and persisted spec metadata. Read-only."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.models import AgentSpecRow, ModelCall, Project, Run
from app.schemas.contracts import AgentSpec
from app.services.observability.agent_transparency import (
    PROMPT_NOTE,
    TransparencyNotFound,
    build_agent_transparency,
)
from app.services.observability.comparison import build_run_agent_comparison
from app.services.trust_gate.patterns import redact_secrets

PROFILE_NOTE = (
    "Agent profile shows recorded identity, configuration metadata, and activity for this agent. "
    "It does not measure intelligence, reasoning quality, or agent value."
)
EVENT_NOTE = "Only observable metadata is shown. Hidden reasoning and private content are excluded."


class ProfileNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _redact_text(value: Any) -> str | None:
    if value in (None, ""):
        return None
    return redact_secrets(str(value))


def _spec_payload(db: Session, run: Run, agent_id: str) -> dict[str, Any]:
    for stored in db.query(AgentSpecRow).filter(AgentSpecRow.run_id == run.id).all():
        body = dict(stored.payload or {})
        if str(body.get("id") or "") != agent_id:
            continue
        try:
            parsed = AgentSpec.model_validate(body)
            return {
                "model_tier": parsed.model_tier,
                "model_family": parsed.model_family,
                "capabilities": [redact_secrets(item) for item in parsed.allowed_tools],
                "responsibilities": _redact_text(parsed.objective),
            }
        except ValidationError:
            tools = body.get("allowed_tools")
            return {
                "model_tier": body.get("model_tier"),
                "model_family": body.get("model_family"),
                "capabilities": [redact_secrets(str(item)) for item in tools] if isinstance(tools, list) else [],
                "responsibilities": _redact_text(body.get("objective")),
            }
    return {
        "model_tier": None,
        "model_family": None,
        "capabilities": [],
        "responsibilities": None,
    }


def _model_identifier(db: Session, run: Run, agent_id: str) -> str | None:
    row = (
        db.query(ModelCall)
        .filter(ModelCall.run_id == run.id, ModelCall.agent_id == agent_id)
        .order_by(ModelCall.created_at.asc(), ModelCall.id.asc())
        .first()
    )
    if row is None or not row.model_alias:
        return None
    return redact_secrets(str(row.model_alias))


def _related_links(project_id: str, run_id: str, agent_id: str) -> list[dict[str, str]]:
    base = f"/workspace/{project_id}/runs/{quote(run_id)}"
    agents = f"{base}/agents"
    q = f"?agent={quote(agent_id)}"
    return [
        {"label": "Agent Activity", "href": f"{agents}/activity{q}"},
        {"label": "Agent Transparency", "href": f"{agents}/transparency{q}"},
        {"label": "Agent Replay", "href": f"{agents}/replay{q}"},
        {"label": "Agent Trace", "href": f"{agents}{q}#agent-trace"},
        {"label": "View Agent Memory", "href": f"{agents}/memory{q}"},
        {"label": "Communications", "href": f"{agents}/communications"},
        {"label": "Discussion", "href": f"{agents}/discussion{q}"},
        {"label": "Performance", "href": f"{agents}/performance{q}"},
        {"label": "Decision", "href": f"{agents}/decision{q}"},
        {"label": "Contribution", "href": f"{agents}{q}#agent-contribution"},
        {"label": "Impact", "href": f"{agents}{q}#agent-impact"},
        {"label": "Run Analytics", "href": f"{base}/analytics"},
        {"label": "Run Comparison", "href": f"{base}/compare"},
        {"label": "Final Run Result", "href": base},
        {"label": "Project Observatory", "href": f"/workspace/{project_id}/agents/observatory"},
        {"label": "Drill-down", "href": f"/workspace/{project_id}/observability/drilldown?run={quote(run_id)}&agent={quote(agent_id)}"},
    ]


def build_agent_profile(
    db: Session,
    project: Project,
    run: Run,
    agent_id: str,
    *,
    event_id: str | None = None,
) -> dict[str, Any]:
    try:
        pack = build_agent_transparency(db, project, run, agent_id=agent_id, event_id=event_id)
    except TransparencyNotFound as exc:
        raise ProfileNotFound(exc.detail) from exc
    selected = pack.get("selected")
    if selected is None:
        raise ProfileNotFound("agent not found")
    identity = selected["identity"]
    spec = _spec_payload(db, run, agent_id)
    comparison = build_run_agent_comparison(db, run, agent_id=agent_id, limit=1, offset=0)
    row = (comparison.get("agents") or [None])[0] or {}
    activity = row.get("activity") or {}
    comm = selected.get("communications") or {}
    memory = selected.get("memory") or {}
    performance = selected.get("performance") or {}
    contrib = selected.get("contribution") or {}
    impact = selected.get("impact") or {}
    items = comm.get("items") or []
    comm_ids = [item.get("communication_id") for item in items if item.get("communication_id")]
    memory_ids = [item.get("memory_id") for item in (memory.get("records") or []) if item.get("memory_id")]
    retrieval_ids: list[str] = []
    for item in memory.get("retrievals") or []:
        if item.get("memory_id"):
            retrieval_ids.append(str(item["memory_id"]))
        for mid in item.get("memory_ids") or []:
            if mid:
                retrieval_ids.append(str(mid))
    graph = pack.get("communication_graph") or {}
    peer = any(
        edge.get("from") == agent_id or edge.get("to") == agent_id for edge in (graph.get("edges") or [])
    )
    event = pack.get("selected_event")
    return {
        "note": PROFILE_NOTE,
        "prompt_note": PROMPT_NOTE,
        "event_note": EVENT_NOTE,
        "contribution_note": pack.get("contribution_note"),
        "impact_note": pack.get("impact_note"),
        "project_id": project.id,
        "run": pack.get("run"),
        "identity": {
            "project_id": project.id,
            "run_id": run.id,
            "agent_id": agent_id,
            "role": _redact_text(identity.get("role")),
            "viewpoint": identity.get("viewpoint"),
            "responsibilities": spec.get("responsibilities") or selected.get("configuration", {}).get("responsibilities"),
            "status": identity.get("status"),
            "memory_scope": identity.get("memory_scope"),
        },
        "configuration": {
            "model": _redact_text(spec.get("model_tier")),
            "provider": None,
            "model_identifier": _model_identifier(db, run, agent_id),
            "temperature": None,
            "memory_scope": identity.get("memory_scope"),
            "capabilities": spec.get("capabilities") or [],
            "configuration_status": "Configured",
            "prompt_status": "Configured",
            "prompt_note": PROMPT_NOTE,
        },
        "activity": {
            "activity_count": selected.get("activity_count", 0),
            "communications_sent": comm.get("sent", 0),
            "communications_received": comm.get("received", 0),
            "memory_stored": memory.get("stored", 0),
            "memory_used": memory.get("used", 0),
            "model_calls": performance.get("model_calls", 0),
            "execution_count": performance.get("execution_count"),
            "execution_duration": performance.get("execution_duration"),
            "evidence_refs": impact.get("evidence_refs"),
            "proposal_count": activity.get("proposal_count", 0),
            "critique_count": activity.get("critique_count", 0),
        },
        "contribution": {
            "units": contrib.get("units", 0),
            "percentage": contrib.get("percentage"),
            "decision_influence": impact.get("decision_influence"),
        },
        "impact": {
            "findings": impact.get("findings", 0),
            "evidence_refs": impact.get("evidence_refs"),
            "proposals": impact.get("proposals", 0),
            "linked_candidates": impact.get("linked_candidates", 0),
            "decision_influence": impact.get("decision_influence"),
        },
        "memory": {
            "memory_scope": memory.get("memory_scope"),
            "stored": memory.get("stored", 0),
            "used": memory.get("used", 0),
            "retrieval_count": len(memory.get("retrievals") or []),
            "memory_ids": sorted(set(memory_ids + retrieval_ids)),
        },
        "communications": {
            "sent": comm.get("sent", 0),
            "received": comm.get("received", 0),
            "total": (comm.get("sent") or 0) + (comm.get("received") or 0),
            "communication_ids": comm_ids,
            "peer_communication": peer,
        },
        "event": event,
        "timeline": selected.get("timeline") or [],
        "related_links": _related_links(project.id, run.id, agent_id),
        "live": pack.get("live", False),
    }
