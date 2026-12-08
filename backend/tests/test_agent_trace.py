from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from app.models import AgentEvent, AgentSpecRow, Candidate, FinalOutput, ModelCall, Project, Run
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.observability.execution import EXECUTION_EVENT
from app.services.observability.live import AGENT_COMPLETED, AGENT_FAILED, AGENT_STARTED
from app.services.society.persistent_memory import MEMORY_RETRIEVAL_EVENT
from app.services.society.presets import LAUNCH_MARKETING, LAUNCH_RISK
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _project_run(session: Session, *, name: str, state: str = "SYNTHESIZING") -> Run:
    project = Project(name=name)
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="Should we launch?",
        mode="combined",
        profile="fast",
        state=state,
    )
    session.add(run)
    session.commit()
    session.refresh(run)
    return run


def _add_spec(session: Session, run: Run, spec) -> None:
    session.add(AgentSpecRow(run_id=run.id, payload=spec.model_dump(mode="json")))
    session.commit()


def _event(
    session: Session,
    run: Run,
    *,
    agent_id: str,
    event_type: str,
    payload: dict,
    created_at: datetime,
) -> AgentEvent:
    row = AgentEvent(
        run_id=run.id,
        agent_id=agent_id,
        event_type=event_type,
        payload=payload,
        created_at=created_at,
    )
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


def test_valid_trace_lifecycle_memory_comm_conversation_explore_proposal_critique_execution(
    client: TestClient, session: Session
) -> None:
    run = _project_run(session, name="full")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    t0 = datetime(2026, 8, 30, 10, 42, 1, tzinfo=UTC)
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type=AGENT_STARTED,
        payload={"agent_stage": "explore", "role": "domain_expert"},
        created_at=t0,
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type=MEMORY_RETRIEVAL_EVENT,
        payload={
            "memory_count": 3,
            "memory_ids": ["m1", "m2", "m3"],
            "memory_types": ["finding", "insight"],
            "memory_scopes": ["team"],
            "source_types": ["exploration"],
            "formatted": "do-not-show-memory-body",
        },
        created_at=t0 + timedelta(seconds=0),
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type="context_pack",
        payload={
            "chunks": [
                {"source_id": "src-a", "text": "chunk-secret-body"},
                {"source_id": "src-b", "text": "other-body"},
            ]
        },
        created_at=t0 + timedelta(seconds=1),
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type="exploration",
        payload={
            "findings": [
                {"claim": "internal-finding-text", "evidence_refs": ["src-a", "src-b"]},
                {"claim": "second", "evidence_refs": ["src-a"]},
            ],
            "recommendation": "Delay full launch",
            "chain_of_thought": "hidden-reasoning",
        },
        created_at=t0 + timedelta(seconds=3),
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type=COMMUNICATION_EVENT,
        payload={
            "receiver": "launch-orchestrator",
            "message_type": "proposal",
            "message_id": "msg-1",
            "trace_id": "tr-1",
            "payload": {"summary": "Ship a campaign this year."},
        },
        created_at=t0 + timedelta(seconds=3),
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_RISK.id,
        event_type=COMMUNICATION_EVENT,
        payload={
            "receiver": LAUNCH_MARKETING.id,
            "message_type": "note",
            "message_id": "msg-2",
            "payload": {"note": "Watch CAC."},
        },
        created_at=t0 + timedelta(seconds=4),
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type="conversation",
        payload={
            "round": 2,
            "speaker_id": LAUNCH_MARKETING.id,
            "addressed_to": "all",
            "text": "I still prefer a visible campaign.",
        },
        created_at=t0 + timedelta(seconds=5),
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type="proposal",
        payload={"message_id": "msg-1"},
        created_at=t0 + timedelta(seconds=7),
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type="critic",
        payload={"candidate_id": "cand-x", "defects": [{"item": "cost"}]},
        created_at=t0 + timedelta(seconds=8),
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type=EXECUTION_EVENT,
        payload={"status": "ok", "kind": "explore", "duration_ms": 120},
        created_at=t0 + timedelta(seconds=8),
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type=AGENT_COMPLETED,
        payload={"agent_stage": "explore"},
        created_at=t0 + timedelta(seconds=9),
    )
    session.add(
        Candidate(
            run_id=run.id,
            family="controlled_beta",
            body={"proposal_message_id": "msg-1"},
            status="verify",
        )
    )
    session.add(FinalOutput(run_id=run.id, payload={"recommendation": "controlled_beta"}))
    session.commit()

    body = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/trace").json()
    assert body["run_id"] == run.id
    assert body["agent_id"] == LAUNCH_MARKETING.id
    assert body["agent"]["role"] == "domain_expert"
    types = [item["type"] for item in body["timeline"]]
    assert "agent_started" in types
    assert "memory_retrieval" in types
    assert "context_pack" in types
    assert "exploration" in types
    assert "communication_sent" in types
    assert "communication_received" in types
    assert "conversation" in types
    assert "proposal" in types
    assert "critique" in types
    assert "execution" in types
    assert "agent_completed" in types
    assert body["summary"]["communications_sent"] == 1
    assert body["summary"]["communications_received"] == 1
    assert body["summary"]["conversation_turns"] == 1
    assert body["summary"]["proposals"] == 1
    assert body["summary"]["critiques"] == 1
    assert body["summary"]["memory_count"] == 3
    memory = next(item for item in body["timeline"] if item["type"] == "memory_retrieval")
    assert memory["metadata"]["memory_ids"] == ["m1", "m2", "m3"]
    assert "do-not-show-memory-body" not in json.dumps(body)
    assert "chunk-secret-body" not in json.dumps(body)
    assert "internal-finding-text" not in json.dumps(body)
    proposal = next(item for item in body["timeline"] if item["type"] == "proposal")
    assert proposal["metadata"]["decision_influence_proven"] is True
    sent = next(item for item in body["timeline"] if item["type"] == "communication_sent")
    assert "Ship a campaign this year." in (sent["metadata"].get("message") or "")
    convo = next(item for item in body["timeline"] if item["type"] == "conversation")
    assert "visible campaign" in (convo["metadata"].get("text") or "")
    journey = client.get(f"/v1/runs/{run.id}/agent-journey").json()
    ids = [stage["id"] for stage in journey["stages"]]
    assert ids[0] == "question"
    assert "agents_started" in ids
    assert "messages" in ids
    assert "findings" in ids
    assert "meeting" in ids
    assert "proposals_critiques" in ids
    assert "decision" in ids


def test_chronological_ordering(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="order")
    _add_spec(session, run, LAUNCH_MARKETING)
    t0 = datetime(2026, 8, 30, 10, 0, 0, tzinfo=UTC)
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type=AGENT_COMPLETED,
        payload={"agent_stage": "explore"},
        created_at=t0 + timedelta(seconds=5),
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type=AGENT_STARTED,
        payload={"agent_stage": "explore"},
        created_at=t0,
    )
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/trace").json()
    types = [item["type"] for item in body["timeline"]]
    assert types == ["agent_started", "agent_completed"]
    stamps = [item["timestamp"] for item in body["timeline"]]
    assert stamps == sorted(stamps)


def test_agent_and_run_isolation(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="iso")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    t0 = datetime(2026, 8, 30, 10, 0, 0, tzinfo=UTC)
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type="exploration",
        payload={"findings": [{"claim": "only-marketing", "evidence_refs": ["s"]}]},
        created_at=t0,
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_RISK.id,
        event_type="critic",
        payload={"candidate_id": "c1"},
        created_at=t0,
    )
    session.commit()
    marketing = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/trace").json()
    risk = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_RISK.id}/trace").json()
    assert all(item["type"] != "critique" for item in marketing["timeline"])
    assert all(item["type"] != "exploration" for item in risk["timeline"])
    other = _project_run(session, name="other-run")
    _add_spec(session, other, LAUNCH_MARKETING)
    _event(
        session,
        other,
        agent_id=LAUNCH_MARKETING.id,
        event_type="proposal",
        payload={"message_id": "other"},
        created_at=t0,
    )
    session.commit()
    again = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/trace").json()
    assert all(item["type"] != "proposal" for item in again["timeline"])


def test_unknown_run_and_agent_404(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="404")
    _add_spec(session, run, LAUNCH_MARKETING)
    missing_run = client.get(f"/v1/runs/{uuid4()}/agents/{LAUNCH_MARKETING.id}/trace")
    assert missing_run.status_code == 404
    missing_agent = client.get(f"/v1/runs/{run.id}/agents/not-real/trace")
    assert missing_agent.status_code == 404
    missing_journey = client.get(f"/v1/runs/{uuid4()}/agent-journey")
    assert missing_journey.status_code == 404


def test_empty_trace_and_missing_model_note(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="empty")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/trace").json()
    assert body["timeline"] == []
    assert body["summary"]["event_count"] == 0
    assert body["model_note"] == "Model telemetry not available for this agent in this run."
    journey = client.get(f"/v1/runs/{run.id}/agent-journey").json()
    assert journey["stages"][0]["id"] == "question"
    assert all(stage["id"] != "findings" for stage in journey["stages"])


def test_agent_failed_and_attributed_model_call(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="model")
    _add_spec(session, run, LAUNCH_MARKETING)
    t0 = datetime(2026, 8, 30, 10, 0, 0, tzinfo=UTC)
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type=AGENT_FAILED,
        payload={"agent_stage": "explore", "error": "timeout"},
        created_at=t0,
    )
    session.add(
        ModelCall(
            run_id=run.id,
            tier="micro",
            model_alias="aase-micro",
            prompt_tokens=10,
            completion_tokens=4,
            latency_ms=50,
            cost_usd=0.01,
            agent_id=LAUNCH_MARKETING.id,
        )
    )
    session.add(
        ModelCall(
            run_id=run.id,
            tier="micro",
            model_alias="aase-micro",
            prompt_tokens=99,
            completion_tokens=9,
            latency_ms=10,
            cost_usd=0.5,
            agent_id=None,
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/trace").json()
    assert body["model_note"] is None
    assert body["summary"]["model_calls"] == 1
    types = [item["type"] for item in body["timeline"]]
    assert types.count("model_call") == 1
    assert "agent_failed" in types
    call = next(item for item in body["timeline"] if item["type"] == "model_call")
    assert call["metadata"]["input_tokens"] == 10
    assert call["metadata"]["output_tokens"] == 4
    assert call["metadata"]["cost_usd"] == 0.01
    assert "prompt" not in call["metadata"]


def test_no_secrets_or_chain_of_thought(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="sec")
    _add_spec(session, run, LAUNCH_MARKETING)
    t0 = datetime(2026, 8, 30, 10, 0, 0, tzinfo=UTC)
    secret = "sk-" + ("a" * 24)
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type=AGENT_FAILED,
        payload={"error": f"upstream {secret}", "chain_of_thought": "think-step", "api_key": secret},
        created_at=t0,
    )
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/trace").json()
    dumped = json.dumps(body)
    assert secret not in dumped
    assert "[REDACTED_SECRET]" in dumped
    keys: set[str] = set()
    _walk(body, keys)
    assert "chain_of_thought" not in keys
    assert "api_key" not in keys
    assert "prompt" not in keys


def test_cross_project_isolation(client: TestClient, session: Session) -> None:
    run_a = _project_run(session, name="proj-a")
    run_b = _project_run(session, name="proj-b")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_MARKETING)
    t0 = datetime(2026, 8, 30, 10, 0, 0, tzinfo=UTC)
    _event(
        session,
        run_b,
        agent_id=LAUNCH_MARKETING.id,
        event_type="proposal",
        payload={"message_id": "only-b"},
        created_at=t0,
    )
    session.commit()
    body = client.get(f"/v1/runs/{run_a.id}/agents/{LAUNCH_MARKETING.id}/trace").json()
    assert body["timeline"] == []
    other = client.get(f"/v1/runs/{run_b.id}/agents/{LAUNCH_MARKETING.id}/trace").json()
    assert any(item["type"] == "proposal" for item in other["timeline"])


def test_deterministic_response(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="det")
    _add_spec(session, run, LAUNCH_MARKETING)
    t0 = datetime(2026, 8, 30, 10, 0, 0, tzinfo=UTC)
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type="exploration",
        payload={"findings": []},
        created_at=t0,
    )
    session.commit()
    first = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/trace").json()
    second = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/trace").json()
    assert first == second


def test_existing_apis_unchanged(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="compat")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.commit()
    assert client.get(f"/v1/runs/{run.id}/agent-activity").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-performance").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-contribution").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/communications").status_code == 200
    assert client.get(f"/v1/runs/{run.id}").status_code == 200
