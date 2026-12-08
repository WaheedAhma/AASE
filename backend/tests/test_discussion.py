from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from app.models import AgentEvent, AgentSpecRow, Project, Run
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.society.presets import LAUNCH_MARKETING, LAUNCH_RISK
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _project_run(session: Session, *, name: str) -> Run:
    project = Project(name=name)
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="Should we launch?",
        mode="combined",
        profile="fast",
        state="SYNTHESIZING",
    )
    session.add(run)
    session.commit()
    session.refresh(run)
    return run


def _add_spec(session: Session, run: Run, spec) -> None:
    session.add(AgentSpecRow(run_id=run.id, payload=spec.model_dump(mode="json")))
    session.commit()


def _event(session: Session, run: Run, **kwargs) -> AgentEvent:
    row = AgentEvent(run_id=run.id, **kwargs)
    session.add(row)
    session.flush()
    return row


def _walk(obj, keys: set[str]) -> None:
    if isinstance(obj, dict):
        keys.update(str(k).lower() for k in obj)
        for value in obj.values():
            _walk(value, keys)
    elif isinstance(obj, list):
        for item in obj:
            _walk(item, keys)


def test_valid_discussion_chronological_and_types(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="disc")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    t0 = datetime(2026, 8, 30, 10, 0, 0, tzinfo=UTC)
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type=COMMUNICATION_EVENT,
        payload={
            "receiver": "launch-orchestrator",
            "message_type": "note",
            "message_id": "m1",
            "payload": {"summary": "Demand is rising among younger buyers."},
        },
        created_at=t0,
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type="conversation",
        payload={
            "round": 1,
            "speaker_id": LAUNCH_MARKETING.id,
            "speaker_role": "domain_expert",
            "text": "Position around health and convenience.",
            "addressed_to": "all_agents",
        },
        created_at=t0 + timedelta(seconds=2),
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type="proposal",
        payload={"receiver": "orchestrator", "payload": {"summary": "Controlled beta this year.", "family": "beta"}},
        created_at=t0 + timedelta(seconds=4),
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_RISK.id,
        event_type="critic",
        payload={
            "candidate_id": "cand-1",
            "critic_id": LAUNCH_RISK.id,
            "defects": [{"item": "budget_resources", "defect": "Spend cap is unclear."}],
        },
        created_at=t0 + timedelta(seconds=6),
    )
    _event(
        session,
        run,
        agent_id="launch-orchestrator",
        event_type="conversation",
        payload={
            "round": "final",
            "speaker_id": "launch-orchestrator",
            "speaker_role": "orchestrator",
            "text": "Compare both positioning strategies.",
            "addressed_to": "all",
            "kind": "consensus",
        },
        created_at=t0 + timedelta(seconds=8),
    )
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/discussion").json()
    types = [item["type"] for item in body["items"]]
    assert types == ["communication", "conversation", "proposal", "critique", "consensus"]
    stamps = [item["timestamp"] for item in body["items"]]
    assert stamps == sorted(stamps)
    assert body["summary"]["event_count"] == 5
    assert body["summary"]["conversations"] == 1
    assert body["summary"]["communications"] == 1
    assert body["summary"]["proposals"] == 1
    assert body["summary"]["critiques"] == 1
    assert body["summary"]["consensus"] == 1
    assert body["items"][0]["message"] == "Demand is rising among younger buyers."
    assert body["items"][0]["receiver_agent_id"] == "launch-orchestrator"
    assert body["items"][1]["receiver_agent_id"] is None
    ids = [item["event_id"] for item in body["items"]]
    assert len(ids) == len(set(ids))
    marketing = next(row for row in body["participation"] if row["agent_id"] == LAUNCH_MARKETING.id)
    assert marketing["messages"] == 3


def test_agent_type_stage_filters_and_pagination(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="filt")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    t0 = datetime(2026, 8, 30, 10, 0, 0, tzinfo=UTC)
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type="conversation",
        payload={"text": "hello", "round": 1, "addressed_to": "all_agents"},
        created_at=t0,
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_RISK.id,
        event_type=COMMUNICATION_EVENT,
        payload={"receiver": LAUNCH_MARKETING.id, "payload": {"note": "Watch CAC."}},
        created_at=t0 + timedelta(seconds=1),
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_RISK.id,
        event_type="conversation",
        payload={"text": "risk-only", "round": 2, "addressed_to": "all_agents"},
        created_at=t0 + timedelta(seconds=2),
    )
    session.commit()
    agent_body = client.get(
        f"/v1/runs/{run.id}/discussion",
        params={"agent_id": LAUNCH_MARKETING.id},
    ).json()
    assert agent_body["filtered_count"] == 2
    assert agent_body["summary"]["event_count"] == 3
    typed = client.get(f"/v1/runs/{run.id}/discussion", params={"type": "communication"}).json()
    assert typed["filtered_count"] == 1
    assert typed["items"][0]["type"] == "communication"
    staged = client.get(f"/v1/runs/{run.id}/discussion", params={"stage": "meeting"}).json()
    assert staged["filtered_count"] == 2
    assert all(item["stage"] == "meeting" for item in staged["items"])
    page = client.get(f"/v1/runs/{run.id}/discussion", params={"limit": 1, "offset": 1}).json()
    assert len(page["items"]) == 1
    assert page["items"][0]["type"] == "communication"


def test_empty_and_unknown_run(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="empty")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/discussion").json()
    assert body["items"] == []
    assert body["summary"]["event_count"] == 0
    assert client.get(f"/v1/runs/{uuid4()}/discussion").status_code == 404


def test_run_isolation_and_no_leakage(client: TestClient, session: Session) -> None:
    run_a = _project_run(session, name="a")
    run_b = _project_run(session, name="b")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_MARKETING)
    secret = "sk-" + ("b" * 24)
    t0 = datetime(2026, 8, 30, 10, 0, 0, tzinfo=UTC)
    _event(
        session,
        run_a,
        agent_id=LAUNCH_MARKETING.id,
        event_type="conversation",
        payload={
            "text": f"Speak only {secret}",
            "chain_of_thought": "hidden-steps",
            "formatted": "memory-body",
            "chunks": [{"text": "pdf-bytes"}],
        },
        created_at=t0,
    )
    _event(
        session,
        run_b,
        agent_id=LAUNCH_MARKETING.id,
        event_type="conversation",
        payload={"text": "only-b"},
        created_at=t0,
    )
    session.commit()
    body = client.get(f"/v1/runs/{run_a.id}/discussion").json()
    dumped = json.dumps(body)
    assert secret not in dumped
    assert "[REDACTED_SECRET]" in dumped
    assert "only-b" not in dumped
    assert "memory-body" not in dumped
    assert "pdf-bytes" not in dumped
    keys: set[str] = set()
    _walk(body, keys)
    assert "chain_of_thought" not in keys
    assert "formatted" not in keys
    assert "chunks" not in keys
    other = client.get(f"/v1/runs/{run_b.id}/discussion").json()
    assert other["items"][0]["message"] == "only-b"


def test_existing_apis_unchanged(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="compat")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="conversation",
            payload={"text": "hi", "speaker_id": LAUNCH_MARKETING.id, "speaker_role": "domain_expert", "round": 1},
        )
    )
    session.commit()
    convo = client.get(f"/v1/runs/{run.id}/conversation").json()
    assert "turns" in convo
    assert client.get(f"/v1/runs/{run.id}/communications").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-activity").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/trace").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-performance").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-contribution").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/memory").status_code == 200
