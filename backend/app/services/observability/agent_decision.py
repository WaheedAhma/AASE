"""Agent decision influence and final-result transparency. Read-only composition."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from sqlalchemy.orm import Session

from app.models import AgentEvent, Candidate, FinalOutput, JudgeVote, Project, Run
from app.services.observability.comparison import MAX_LIMIT as COMPARISON_MAX, build_run_agent_comparison
from app.services.observability.contribution import build_run_agent_contribution
from app.services.observability.impact import build_run_agent_impact
from app.services.observability.replay import MAX_LIMIT as REPLAY_MAX, build_agent_replay
from app.services.trust_gate.patterns import redact_secrets

NOTE = (
    "Agent decision shows recorded decision participation, contribution, and impact for this run. "
    "It does not measure intelligence, causality, or decision quality."
)
EVENT_NOTE = "Only observable metadata is shown. Hidden reasoning and private content are excluded."
CONTRIBUTION_NOTE = "Observable contribution"
IMPACT_NOTE = "Observable impact"
COMPARISON_NOTE = (
    "Agent comparison is an observational aggregation of persisted run data. "
    "It is not a ranking or intelligence evaluation."
)
RESULT_NOTE = "Related observable decision records"
PARTICIPATION_NOTE = "Recorded decision participation"
CRITIQUE_NOTE = "Observable critique activity"
JUDGE_NOTE = (
    "JudgeVote.judge_id is a judge identity, not proven agent authorship. "
    "Votes do not prove authorship or decision influence."
)
EMPTY_SELECT = "Select an agent to inspect decision participation."
EMPTY_ACTIVITY = "No recorded decision activity for this agent."
EMPTY_PROPOSALS = "No recorded proposals for this agent."
EMPTY_CRITIQUES = "No recorded critiques for this agent."
EMPTY_VOTES = "No recorded voting activity for this agent."
EMPTY_VOTES_RUN = "Voting information is not available for this run."
EMPTY_RESULT = "Final result is not available yet."
EMPTY_AGENTS = "No recorded agents for this run."
LIVE_NOTE = "The run is still in progress. Decision and contribution data may change."
LIVE_RECORDS_NOTE = "Decision records may continue to update while the run is live."
RESULT_AVAILABLE = "Final result available"
TIMELINE_TYPES = frozenset({"proposal", "critique", "vote", "decision", "result", "final_output"})


class DecisionNotFound(Exception):
    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)


def _redact(value: Any) -> Any:
    if isinstance(value, str):
        return redact_secrets(value)
    return value


def _iso(value: Any) -> str | None:
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def _proposal_message_id(payload: dict[str, Any]) -> str | None:
    raw = payload.get("message_id")
    if raw:
        return str(raw)
    nested = payload.get("payload")
    if isinstance(nested, dict) and nested.get("message_id"):
        return str(nested.get("message_id"))
    return None


def _influence_label(value: bool | None) -> str | None:
    if value is True:
        return "Recorded"
    if value is False:
        return "Not recorded"
    return None


def _safe_event(item: dict[str, Any] | None) -> dict[str, Any] | None:
    if not item:
        return None
    return {
        "event_id": item.get("event_id") or item.get("source_event_id"),
        "timestamp": item.get("timestamp"),
        "event_type": item.get("event_type") or item.get("type"),
        "category": item.get("category"),
        "stage": item.get("stage"),
        "status": item.get("status"),
        "title": _redact(item.get("title")) if isinstance(item.get("title"), str) else item.get("title"),
        "source_kind": item.get("source_kind") or item.get("source"),
        "note": EVENT_NOTE,
    }


def _related_links(
    project_id: str,
    run_id: str,
    agent_id: str | None,
    event_id: str | None,
    candidate_id: str | None,
    has_result: bool,
) -> list[dict[str, str]]:
    base = f"/workspace/{project_id}/runs/{quote(run_id)}"
    agents = f"{base}/agents"
    q = f"?agent={quote(agent_id)}" if agent_id else ""
    links: list[dict[str, str]] = [
        {"label": "Performance", "href": f"{agents}/performance"},
        {"label": "Final Run Result", "href": base},
    ]
    if agent_id:
        links = [
            {"label": "Activity", "href": f"{agents}/activity{q}"},
            {"label": "Profile", "href": f"{agents}/profile{q}"},
            {"label": "Transparency", "href": f"{agents}/transparency{q}"},
            {"label": "Collaboration", "href": f"{agents}/collaboration{q}"},
            {"label": "Conversation Timeline", "href": f"{agents}/conversation-timeline{q}"},
            {"label": "Research", "href": f"{agents}/research{q}"},
            {"label": "Memory", "href": f"{agents}/memory{q}"},
            {"label": "Performance", "href": f"{agents}/performance{q}"},
            {"label": "Decision", "href": f"{agents}/decision{q}"},
            {"label": "Contribution", "href": f"{agents}{q}#agent-contribution"},
            {"label": "Impact", "href": f"{agents}{q}#agent-impact"},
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
    if candidate_id and agent_id:
        links.append(
            {
                "label": "View Options",
                "href": f"{base}/candidates",
            }
        )
    if has_result:
        links.append({"label": "View Final Result", "href": base})
    return links


def _safe_candidate(row: Candidate, *, proposal_count: int | None, critique_count: int | None, vote_count: int | None, related_agents: list[str], related_event_ids: list[str], selected: bool | None) -> dict[str, Any]:
    return {
        "candidate_id": row.id,
        "status": row.status,
        "family": _redact(row.family) if isinstance(row.family, str) else row.family,
        "proposal_count": proposal_count,
        "critique_count": critique_count,
        "vote_count": vote_count,
        "related_agents": related_agents,
        "related_event_ids": related_event_ids,
        "final_result_relationship": selected,
        "note": EVENT_NOTE,
    }


def build_agent_decision_transparency(
    db: Session,
    project: Project,
    run: Run,
    *,
    agent_id: str | None = None,
    event_id: str | None = None,
    candidate_id: str | None = None,
) -> dict[str, Any]:
    from app.services.observability.agent_activity import ActivityNotFound, build_agent_activity_workspace

    if run.project_id != project.id:
        raise DecisionNotFound("run not found")
    if event_id and not agent_id:
        raise DecisionNotFound("event not found for this agent")
    if candidate_id and not agent_id:
        raise DecisionNotFound("candidate not found")
    try:
        pack = build_agent_activity_workspace(db, project, run, agent_id=agent_id, event_id=event_id)
    except ActivityNotFound as exc:
        raise DecisionNotFound(exc.detail) from exc

    contrib = build_run_agent_contribution(db, run)
    impact = build_run_agent_impact(db, run)
    comparison = build_run_agent_comparison(db, run, sort_by="agent_id", order="asc", limit=COMPARISON_MAX, offset=0)
    contrib_by = {row["agent_id"]: row for row in contrib.get("agents") or []}
    impact_by = {row["agent_id"]: row for row in impact.get("agents") or []}

    candidates = db.query(Candidate).filter(Candidate.run_id == run.id).all()
    candidate_ids = {row.id for row in candidates}
    if candidate_id and candidate_id not in candidate_ids:
        raise DecisionNotFound("candidate not found")

    votes = db.query(JudgeVote).filter(JudgeVote.run_id == run.id).all()
    vote_available = bool(votes)
    output = (
        db.query(FinalOutput)
        .filter(FinalOutput.run_id == run.id)
        .order_by(FinalOutput.created_at.desc())
        .first()
    )
    has_output = output is not None
    selected_family = None
    if has_output:
        rec = str((output.payload or {}).get("recommendation") or "").strip()
        if rec and rec != "No stable recommendation":
            selected_family = rec

    cand_by_msg: dict[str, Candidate] = {}
    for cand in candidates:
        mid = str((cand.body or {}).get("proposal_message_id") or "")
        if mid:
            cand_by_msg[mid] = cand

    agents_out: list[dict[str, Any]] = []
    for card in pack.get("agents") or []:
        aid = card["agent_id"]
        impact_row = impact_by.get(aid) or {}
        agents_out.append(
            {
                "agent_id": aid,
                "role": _redact(card.get("role")) if isinstance(card.get("role"), str) else card.get("role"),
                "viewpoint": _redact(card.get("viewpoint")) if isinstance(card.get("viewpoint"), str) else card.get("viewpoint"),
                "proposal_count": (impact_row.get("proposals") or {}).get("count"),
                "critique_count": (impact_row.get("critique") or {}).get("count"),
                "votes_cast": (impact_row.get("judging") or {}).get("votes_cast") if vote_available else None,
                "decision_influence": (impact_row.get("decision") or {}).get("decision_influence"),
            }
        )
    agents_out.sort(key=lambda row: str(row["agent_id"]))

    selected = pack.get("selected") or {}
    identity = dict(selected.get("identity") or {})
    selected_agent = next((row for row in agents_out if row["agent_id"] == agent_id), None) if agent_id else None
    selected_event = _safe_event(pack.get("selected_event")) if agent_id else None

    proposals: list[dict[str, Any]] = []
    critiques: list[dict[str, Any]] = []
    vote_records: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = []
    overview = None
    contribution = None
    impact_card = None
    selected_candidate = None
    empty_activity = None
    empty_proposals = None
    empty_critiques = None
    empty_votes = None if vote_available else EMPTY_VOTES_RUN

    if agent_id:
        impact_row = impact_by.get(agent_id) or {}
        contrib_row = contrib_by.get(agent_id) or {}
        decision = dict(impact_row.get("decision") or {})
        judging = dict(impact_row.get("judging") or {})
        influence = decision.get("decision_influence")
        contribution = {
            "contribution_units": contrib_row.get("contribution_units"),
            "contribution_percentage": contrib_row.get("contribution_percentage"),
            "note": CONTRIBUTION_NOTE,
        }
        impact_card = {
            "decision_influence": influence,
            "decision_influence_label": _influence_label(influence),
            "explanation": decision.get("explanation"),
            "linked_candidate_ids": (impact_row.get("proposals") or {}).get("linked_candidate_ids") or [],
            "selected_candidate_ids": decision.get("selected_candidate_ids") or [],
            "note": IMPACT_NOTE,
        }
        overview = {
            "agent_id": agent_id,
            "role": identity.get("role") or (selected_agent or {}).get("role"),
            "viewpoint": identity.get("viewpoint") or (selected_agent or {}).get("viewpoint"),
            "responsibilities": identity.get("responsibilities"),
            "proposal_count": (impact_row.get("proposals") or {}).get("count"),
            "critique_count": (impact_row.get("critique") or {}).get("count"),
            "votes_cast": judging.get("votes_cast") if vote_available else None,
            "decision_influence": influence,
            "decision_influence_label": _influence_label(influence),
            "contribution_units": contrib_row.get("contribution_units"),
            "contribution_percentage": contrib_row.get("contribution_percentage"),
            "run_state": (pack.get("run") or {}).get("state"),
        }

        events = (
            db.query(AgentEvent)
            .filter(AgentEvent.run_id == run.id, AgentEvent.agent_id == agent_id)
            .order_by(AgentEvent.created_at.asc(), AgentEvent.id.asc())
            .all()
        )
        for row in events:
            payload = dict(row.payload or {})
            stamp = _iso(row.created_at)
            if row.event_type == "proposal":
                mid = _proposal_message_id(payload)
                linked = cand_by_msg.get(mid) if mid else None
                item = {
                    "proposal_id": mid or row.id,
                    "event_id": row.id,
                    "timestamp": stamp,
                    "agent_id": agent_id,
                    "status": linked.status if linked else None,
                    "related_event_id": row.id,
                    "candidate_id": linked.id if linked else None,
                    "category": "proposal",
                    "note": EVENT_NOTE,
                }
                proposals.append(item)
                timeline.append(
                    {
                        "timestamp": stamp,
                        "event_type": "proposal",
                        "category": "proposal",
                        "agent_id": agent_id,
                        "event_id": row.id,
                        "candidate_id": linked.id if linked else None,
                    }
                )
            elif row.event_type == "critic":
                cid = str(payload.get("candidate_id") or "") or None
                linked_cid = cid if cid in candidate_ids else None
                item = {
                    "event_id": row.id,
                    "timestamp": stamp,
                    "agent_id": agent_id,
                    "candidate_id": linked_cid,
                    "status": None,
                    "category": "critique",
                    "note": CRITIQUE_NOTE,
                }
                critiques.append(item)
                timeline.append(
                    {
                        "timestamp": stamp,
                        "event_type": "critique",
                        "category": "critique",
                        "agent_id": agent_id,
                        "event_id": row.id,
                        "candidate_id": item["candidate_id"],
                    }
                )

        if vote_available:
            for vote in votes:
                if vote.judge_id != agent_id:
                    continue
                vote_records.append(
                    {
                        "vote_id": vote.id,
                        "agent_id": agent_id,
                        "candidate_id": vote.winner_candidate_id,
                        "related_candidate_id": vote.loser_candidate_id,
                        "timestamp": None,
                        "note": JUDGE_NOTE,
                    }
                )
            empty_votes = None if vote_records else EMPTY_VOTES

        replay = build_agent_replay(db, run, agent_id, limit=REPLAY_MAX, offset=0) or {}
        for item in replay.get("timeline") or []:
            kind = str(item.get("type") or "")
            if kind not in TIMELINE_TYPES:
                continue
            if kind in {"proposal", "critique"}:
                continue
            meta = dict(item.get("metadata") or {})
            timeline.append(
                {
                    "timestamp": item.get("timestamp"),
                    "event_type": kind,
                    "category": item.get("category") or kind,
                    "agent_id": agent_id,
                    "event_id": item.get("event_id") or item.get("source_event_id"),
                    "candidate_id": meta.get("candidate_id"),
                }
            )

        if has_output and output is not None:
            timeline.append(
                {
                    "timestamp": _iso(output.created_at),
                    "event_type": "result",
                    "category": "result",
                    "agent_id": None,
                    "event_id": output.id,
                    "candidate_id": None,
                }
            )

        timeline.sort(key=lambda row: (str(row.get("timestamp") or ""), str(row.get("event_id") or "")))

        if not proposals and not critiques and not vote_records:
            empty_activity = EMPTY_ACTIVITY
        if not proposals:
            empty_proposals = EMPTY_PROPOSALS
        if not critiques:
            empty_critiques = EMPTY_CRITIQUES

        if candidate_id:
            cand = next((row for row in candidates if row.id == candidate_id), None)
            if cand is None:
                raise DecisionNotFound("candidate not found")
            related_events = [item["event_id"] for item in proposals + critiques if item.get("candidate_id") == candidate_id]
            related_agents = sorted(
                {
                    str(item.get("agent_id"))
                    for item in proposals + critiques + vote_records
                    if item.get("candidate_id") == candidate_id and item.get("agent_id")
                }
            )
            vote_count = sum(1 for vote in votes if vote.winner_candidate_id == candidate_id or vote.loser_candidate_id == candidate_id) if vote_available else None
            critique_n = sum(1 for item in critiques if item.get("candidate_id") == candidate_id)
            proposal_n = sum(1 for item in proposals if item.get("candidate_id") == candidate_id)
            selected_match = bool(selected_family and cand.family == selected_family) if (pack.get("run") or {}).get("terminal") and has_output else None
            selected_candidate = _safe_candidate(
                cand,
                proposal_count=proposal_n,
                critique_count=critique_n,
                vote_count=vote_count,
                related_agents=related_agents,
                related_event_ids=related_events,
                selected=selected_match,
            )

    comparison_rows: list[dict[str, Any]] = []
    for row in comparison.get("agents") or []:
        aid = row.get("agent_id")
        activity = dict(row.get("activity") or {})
        contrib_block = dict(row.get("contribution") or {})
        impact_block = dict(row.get("impact") or {})
        judging = dict((impact_by.get(aid) or {}).get("judging") or {})
        comparison_rows.append(
            {
                "agent_id": aid,
                "role": _redact(row.get("role")) if isinstance(row.get("role"), str) else row.get("role"),
                "proposal_count": activity.get("proposal_count"),
                "critique_count": activity.get("critique_count"),
                "votes_cast": judging.get("votes_cast") if vote_available else None,
                "contribution_units": contrib_block.get("units"),
                "contribution_percentage": contrib_block.get("percentage"),
                "decision_influence": impact_block.get("decision_influence"),
            }
        )

    empty_state = None if agent_id else EMPTY_SELECT
    if agent_id and not agents_out:
        empty_state = EMPTY_AGENTS

    live = bool(pack.get("live"))
    final_status = RESULT_AVAILABLE if has_output else EMPTY_RESULT
    if live and not has_output:
        final_status = EMPTY_RESULT

    return {
        "note": NOTE,
        "event_note": EVENT_NOTE,
        "contribution_note": CONTRIBUTION_NOTE,
        "impact_note": IMPACT_NOTE,
        "comparison_note": COMPARISON_NOTE,
        "result_note": RESULT_NOTE,
        "participation_note": PARTICIPATION_NOTE,
        "critique_note": CRITIQUE_NOTE,
        "judge_note": JUDGE_NOTE,
        "live_note": LIVE_NOTE,
        "live_records_note": LIVE_RECORDS_NOTE,
        "empty_select": EMPTY_SELECT,
        "empty_activity": EMPTY_ACTIVITY,
        "empty_proposals": EMPTY_PROPOSALS,
        "empty_critiques": EMPTY_CRITIQUES,
        "empty_votes": EMPTY_VOTES,
        "empty_votes_run": EMPTY_VOTES_RUN,
        "empty_result": EMPTY_RESULT,
        "empty_agents": EMPTY_AGENTS,
        "project_id": project.id,
        "run": pack.get("run"),
        "agents": agents_out,
        "selected_agent": selected_agent,
        "overview": overview,
        "proposals": proposals,
        "critiques": critiques,
        "votes": vote_records,
        "timeline": timeline,
        "contribution": contribution,
        "impact": impact_card,
        "comparison": comparison_rows,
        "selected_event": selected_event,
        "selected_candidate": selected_candidate,
        "final_result": {
            "available": has_output,
            "status": final_status,
            "href": f"/workspace/{project.id}/runs/{run.id}",
            "note": RESULT_NOTE,
            "output_id": output.id if output is not None else None,
            "recorded_at": _iso(output.created_at) if output is not None else None,
        },
        "related_links": _related_links(
            project.id,
            run.id,
            agent_id,
            (selected_event or {}).get("event_id") if selected_event else None,
            candidate_id,
            has_output,
        ),
        "live": live,
        "empty_state": empty_state,
        "empty_activity_state": empty_activity,
        "empty_proposals_state": empty_proposals,
        "empty_critiques_state": empty_critiques,
        "empty_votes_state": empty_votes,
        "identity": identity or None,
        "vote_telemetry_available": vote_available,
    }
