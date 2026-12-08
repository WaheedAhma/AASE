"""Agent collaboration observatory: persisted MessageBus routing metadata. Read-only."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import Project, Run
from app.services.observability.communications import build_run_communications

COLLABORATION_NOTE = (
    "Agent collaboration shows persisted MessageBus routing between agents on this run. "
    "It does not measure intelligence, reasoning quality, or communication quality."
)
COMM_NOTE = "Message content is private; only observable routing metadata is shown."
GRAPH_NOTE = "Agent communication is based only on persisted MessageBus records."
EMPTY_GRAPH = "No recorded agent-to-agent communication."
EMPTY_AGENTS = "No participating agents recorded for this run."
EMPTY_COMMS = "No recorded communications for this run."


class CollaborationNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _safe_comm(item: dict[str, Any]) -> dict[str, Any]:
    communication_id = item.get("message_id") or item.get("communication_id") or item.get("event_id")
    receiver = item.get("receiver_agent_id") or item.get("receiver")
    return {
        "communication_id": str(communication_id) if communication_id not in (None, "") else None,
        "timestamp": item.get("timestamp"),
        "sender_agent_id": item.get("sender_agent_id"),
        "receiver_agent_id": receiver,
        "communication_type": item.get("message_type") or item.get("communication_type"),
        "related_event_id": item.get("event_id") or item.get("related_event_id"),
        "source_kind": "messagebus",
        "source_event_id": item.get("event_id") or item.get("source_event_id"),
    }


def _peer_edges(agent_ids: set[str], communications: list[dict[str, Any]]) -> list[dict[str, Any]]:
    counts: dict[tuple[str, str], int] = {}
    samples: dict[tuple[str, str], dict[str, Any]] = {}
    for item in communications:
        sender = str(item.get("sender_agent_id") or "")
        receiver = str(item.get("receiver_agent_id") or "")
        if sender not in agent_ids or receiver not in agent_ids or sender == receiver:
            continue
        key = (sender, receiver)
        counts[key] = counts.get(key, 0) + 1
        samples.setdefault(key, item)
    edges: list[dict[str, Any]] = []
    for sender, receiver in sorted(counts):
        sample = samples[(sender, receiver)]
        edges.append(
            {
                "sender_agent_id": sender,
                "receiver_agent_id": receiver,
                "count": counts[(sender, receiver)],
                "communication_id": sample.get("communication_id"),
                "communication_type": sample.get("communication_type"),
                "timestamp": sample.get("timestamp"),
                "related_event_id": sample.get("related_event_id"),
            }
        )
    return edges


def _peer_partners(agent_id: str, edges: list[dict[str, Any]]) -> set[str]:
    partners: set[str] = set()
    for edge in edges:
        if edge["sender_agent_id"] == agent_id:
            partners.add(edge["receiver_agent_id"])
        if edge["receiver_agent_id"] == agent_id:
            partners.add(edge["sender_agent_id"])
    return partners


def _related_links(project_id: str, run_id: str, agent_id: str | None, event_id: str | None) -> list[dict[str, str]]:
    base = f"/workspace/{project_id}/runs/{quote(run_id)}"
    agents = f"{base}/agents"
    q = f"?agent={quote(agent_id)}" if agent_id else ""
    event_q = f"{q}&event={quote(event_id)}" if agent_id and event_id else q
    links = [
        {"label": "Agent Activity", "href": f"{agents}/activity{q}"},
        {"label": "Agent Profile", "href": f"{agents}/profile{q}" if agent_id else f"{agents}/profile"},
        {"label": "Agent Transparency", "href": f"{agents}/transparency{q}"},
        {"label": "Communications", "href": f"{agents}/communications"},
        {"label": "Discussion", "href": f"{agents}/discussion{q}"},
        {"label": "Run Analytics", "href": f"{base}/analytics"},
        {"label": "Run Comparison", "href": f"{base}/compare"},
        {"label": "Investigation", "href": f"/workspace/{project_id}/observability/investigation?run={quote(run_id)}"},
        {"label": "Drill-down", "href": f"/workspace/{project_id}/observability/drilldown?run={quote(run_id)}"},
        {"label": "Project Observatory", "href": f"/workspace/{project_id}/agents/observatory"},
        {"label": "Final Run Result", "href": base},
    ]
    if agent_id:
        links = [
            {"label": "View Agent Activity", "href": f"{agents}/activity{q}"},
            {"label": "View Agent Profile", "href": f"{agents}/profile{q}"},
            {"label": "View Agent Transparency", "href": f"{agents}/transparency{q}"},
            {"label": "Agent Replay", "href": f"{agents}/replay{event_q}"},
            {"label": "Agent Trace", "href": f"{agents}{q}#agent-trace"},
            {"label": "Discussion", "href": f"{agents}/discussion{q}"},
            {"label": "Communications", "href": f"{agents}/communications"},
            {"label": "Memory", "href": f"{agents}{q}#agent-memory"},
            {"label": "Performance", "href": f"{agents}/performance{q}"},
            {"label": "Decision", "href": f"{agents}/decision{q}"},
            {"label": "Contribution", "href": f"{agents}{q}#agent-contribution"},
            {"label": "Impact", "href": f"{agents}{q}#agent-impact"},
            {"label": "Run Analytics", "href": f"{base}/analytics"},
            {"label": "Run Comparison", "href": f"{base}/compare"},
            {"label": "Investigation", "href": f"/workspace/{project_id}/observability/investigation?run={quote(run_id)}&agent={quote(agent_id)}"},
            {"label": "Drill-down", "href": f"/workspace/{project_id}/observability/drilldown?run={quote(run_id)}&agent={quote(agent_id)}"},
            {"label": "Project Observatory", "href": f"/workspace/{project_id}/agents/observatory"},
            {"label": "Final Run Result", "href": base},
        ]
        if event_id:
            links.insert(
                3,
                {"label": "Inspect Event", "href": f"{agents}/replay?agent={quote(agent_id)}&event={quote(event_id)}"},
            )
    return links


def build_agent_collaboration(
    db: Session,
    project: Project,
    run: Run,
    *,
    agent_id: str | None = None,
    communication_id: str | None = None,
    event_id: str | None = None,
) -> dict[str, Any]:
    from app.services.observability.agent_activity import ActivityNotFound, build_agent_activity_workspace
    from app.services.observability.comparison import MAX_LIMIT as COMPARISON_MAX, build_run_agent_comparison

    if run.project_id != project.id:
        raise CollaborationNotFound("run not found")
    if event_id and not agent_id:
        raise CollaborationNotFound("event not found for this agent")
    try:
        pack = build_agent_activity_workspace(db, project, run, agent_id=agent_id, event_id=event_id)
    except ActivityNotFound as exc:
        raise CollaborationNotFound(exc.detail) from exc

    comparison = build_run_agent_comparison(
        db, run, sort_by="agent_id", order="asc", limit=COMPARISON_MAX, offset=0
    )
    comparison_rows = {row["agent_id"]: row for row in comparison.get("agents") or []}
    agent_ids = {row["agent_id"] for row in pack.get("agents") or []}
    raw = build_run_communications(db, run)
    communications = [_safe_comm(item) for item in raw.get("communications") or []]
    communications.sort(
        key=lambda row: (
            str(row.get("timestamp") or ""),
            str(row.get("communication_id") or ""),
            str(row.get("sender_agent_id") or ""),
        )
    )
    edges = _peer_edges(agent_ids, communications)

    selected_communication: dict[str, Any] | None = None
    if communication_id:
        match = next(
            (item for item in communications if str(item.get("communication_id") or "") == str(communication_id)),
            None,
        )
        if match is None:
            raise CollaborationNotFound("communication not found")
        if agent_id and match.get("sender_agent_id") != agent_id and match.get("receiver_agent_id") != agent_id:
            raise CollaborationNotFound("communication not found")
        selected_communication = {
            **match,
            "note": COMM_NOTE,
        }

    agents_out: list[dict[str, Any]] = []
    for row in pack.get("agents") or []:
        aid = row["agent_id"]
        comm = (comparison_rows.get(aid) or {}).get("communications") or {}
        sent = comm.get("sent")
        received = comm.get("received")
        total = None if sent is None and received is None else (sent or 0) + (received or 0)
        agents_out.append(
            {
                "agent_id": aid,
                "role": row.get("role"),
                "viewpoint": row.get("viewpoint"),
                "activity_count": row.get("activity_count", 0),
                "communication_sent": sent,
                "communication_received": received,
                "communication_total": total,
                "peer_count": len(_peer_partners(aid, edges)),
                "memory_stored": row.get("memory_stored", 0),
                "memory_used": row.get("memory_used", 0),
                "model_calls": row.get("model_calls", 0),
                "execution_count": row.get("execution_count"),
                "contribution_units": row.get("contribution_units", 0),
                "contribution_percentage": row.get("contribution_percentage"),
                "decision_influence": row.get("decision_influence"),
            }
        )
    agents_out.sort(key=lambda row: str(row["agent_id"]))

    selected_agent = next((row for row in agents_out if row["agent_id"] == agent_id), None) if agent_id else None
    inspect_event = (selected_communication or {}).get("related_event_id") or event_id
    related = _related_links(project.id, run.id, agent_id, inspect_event if selected_communication or event_id else None)

    return {
        "note": COLLABORATION_NOTE,
        "communication_note": COMM_NOTE,
        "graph_note": GRAPH_NOTE,
        "empty_graph": EMPTY_GRAPH,
        "empty_agents": EMPTY_AGENTS,
        "empty_communications": EMPTY_COMMS,
        "project_id": project.id,
        "run": pack.get("run"),
        "agents": agents_out,
        "selected_agent": selected_agent,
        "communications": communications,
        "collaboration": {
            "note": EMPTY_GRAPH if not edges else GRAPH_NOTE,
            "nodes": [{"agent_id": aid} for aid in sorted(agent_ids)],
            "edges": edges,
        },
        "selected_communication": selected_communication,
        "selected_event": pack.get("selected_event"),
        "related_links": related,
        "live": pack.get("live", False),
    }
