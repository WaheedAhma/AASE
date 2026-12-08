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


def _replay(client: TestClient, run_id: str, agent_id: str, **params):
    return client.get(f"/v1/runs/{run_id}/agents/{agent_id}/replay", params=params)


def _seed_full(session: Session, run: Run) -> datetime:
    t0 = datetime(2026, 8, 30, 10, 42, 1, tzinfo=UTC)
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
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
            "system_prompt": "never leak prompt",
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
    return t0


def test_valid_replay_lifecycle_and_sources(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="full")
    _seed_full(session, run)
    body = _replay(client, run.id, LAUNCH_MARKETING.id).json()
    assert body["run_id"] == run.id
    assert body["agent_id"] == LAUNCH_MARKETING.id
    assert body["role"] == "domain_expert"
    types = [item["type"] for item in body["timeline"]]
    for expected in (
        "agent_started",
        "memory_retrieval",
        "context_pack",
        "exploration",
        "communication_sent",
        "communication_received",
        "conversation",
        "proposal",
        "critique",
        "execution",
        "agent_completed",
    ):
        assert expected in types
    assert body["summary"]["communication_events"] == 2
    assert body["summary"]["conversation_events"] == 1
    assert body["summary"]["proposal_events"] == 1
    assert body["summary"]["critique_events"] == 1
    assert body["summary"]["memory_retrieval_events"] == 1
    assert body["summary"]["execution_events"] == 1
    started = next(item for item in body["timeline"] if item["type"] == "agent_started")
    assert started["status"] == "active"
    assert started["stage"] == "explore"
    memory = next(item for item in body["timeline"] if item["type"] == "memory_retrieval")
    assert memory["metadata"]["memory_ids"] == ["m1", "m2", "m3"]
    assert "formatted" not in memory["metadata"]
    context = next(item for item in body["timeline"] if item["type"] == "context_pack")
    assert context["metadata"]["context_chunk_count"] == 2
    explore = next(item for item in body["timeline"] if item["type"] == "exploration")
    assert explore["metadata"]["finding_count"] == 2
    assert explore["metadata"]["evidence_ref_count"] == 2
    sent = next(item for item in body["timeline"] if item["type"] == "communication_sent")
    assert sent["metadata"]["receiver"] == "launch-orchestrator"
    received = next(item for item in body["timeline"] if item["type"] == "communication_received")
    assert received["metadata"]["sender_agent_id"] == LAUNCH_RISK.id
    proposal = next(item for item in body["timeline"] if item["type"] == "proposal")
    assert proposal["metadata"]["decision_influence_proven"] is True
    execution = next(item for item in body["timeline"] if item["type"] == "execution")
    assert execution["status"] == "ok"
    assert execution["metadata"]["duration_ms"] == 120
    journey = {row["id"]: row["occurred"] for row in body["journey"]}
    assert journey["explore"] is True
    assert journey["meeting"] is True
    assert journey["decision"] is True
    assert journey["synthesis"] is True


def test_chronological_and_deterministic_ordering(client: TestClient, session: Session) -> None:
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
    first = _replay(client, run.id, LAUNCH_MARKETING.id).json()
    second = _replay(client, run.id, LAUNCH_MARKETING.id).json()
    assert first == second
    types = [item["type"] for item in first["timeline"]]
    assert types == ["agent_started", "agent_completed"]
    stamps = [item["timestamp"] for item in first["timeline"]]
    assert stamps == sorted(stamps)


def test_run_agent_and_project_isolation(client: TestClient, session: Session) -> None:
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
    marketing = _replay(client, run.id, LAUNCH_MARKETING.id).json()
    risk = _replay(client, run.id, LAUNCH_RISK.id).json()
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
    again = _replay(client, run.id, LAUNCH_MARKETING.id).json()
    assert all(item["type"] != "proposal" for item in again["timeline"])
    run_b = _project_run(session, name="proj-b")
    _add_spec(session, run_b, LAUNCH_MARKETING)
    _event(
        session,
        run_b,
        agent_id=LAUNCH_MARKETING.id,
        event_type="proposal",
        payload={"message_id": "only-b"},
        created_at=t0,
    )
    session.commit()
    isolated = _replay(client, run.id, LAUNCH_MARKETING.id).json()
    dumped = json.dumps(isolated)
    assert "only-b" not in dumped
    assert run_b.id not in dumped


def test_unknown_run_and_agent_404(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="404")
    _add_spec(session, run, LAUNCH_MARKETING)
    assert _replay(client, str(uuid4()), LAUNCH_MARKETING.id).status_code == 404
    assert _replay(client, run.id, "not-real").status_code == 404


def test_empty_timeline_null_vs_zero(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="empty", state="EXPLORING")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.commit()
    body = _replay(client, run.id, LAUNCH_MARKETING.id).json()
    assert body["timeline"] == []
    assert body["summary"]["total_events"] == 0
    assert body["summary"]["model_calls"] == 0
    assert body["summary"]["execution_events"] == 0
    assert body["summary"]["first_event_at"] is None
    assert body["summary"]["last_event_at"] is None
    journey = {row["id"]: row["occurred"] for row in body["journey"]}
    assert journey["explore"] is False
    assert journey["synthesis"] is False


def test_filters_pagination_and_model_call(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="filter")
    t0 = datetime(2026, 8, 30, 10, 0, 0, tzinfo=UTC)
    _add_spec(session, run, LAUNCH_MARKETING)
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type=AGENT_STARTED,
        payload={"agent_stage": "explore"},
        created_at=t0,
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type="conversation",
        payload={"round": 1, "text": "hello"},
        created_at=t0 + timedelta(seconds=2),
    )
    _event(
        session,
        run,
        agent_id=LAUNCH_MARKETING.id,
        event_type=AGENT_FAILED,
        payload={"agent_stage": "explore", "error": "timeout"},
        created_at=t0 + timedelta(seconds=4),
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
    session.commit()
    stage = _replay(client, run.id, LAUNCH_MARKETING.id, stage="explore").json()
    assert stage["filtered_count"] == 2
    assert all(item["stage"] == "explore" for item in stage["timeline"])
    typed = _replay(client, run.id, LAUNCH_MARKETING.id, event_type="conversation").json()
    assert [item["type"] for item in typed["timeline"]] == ["conversation"]
    paged = _replay(client, run.id, LAUNCH_MARKETING.id, limit=1, offset=0).json()
    assert len(paged["timeline"]) == 1
    assert paged["filtered_count"] >= 3
    second = _replay(client, run.id, LAUNCH_MARKETING.id, limit=1, offset=1).json()
    assert second["timeline"][0]["event_id"] != paged["timeline"][0]["event_id"]
    bounded = _replay(
        client,
        run.id,
        LAUNCH_MARKETING.id,
        **{"from": (t0 + timedelta(seconds=1)).isoformat(), "to": (t0 + timedelta(seconds=3)).isoformat()},
    ).json()
    assert [item["type"] for item in bounded["timeline"]] == ["conversation"]
    body = _replay(client, run.id, LAUNCH_MARKETING.id).json()
    call = next(item for item in body["timeline"] if item["type"] == "model_call")
    assert call["metadata"]["input_tokens"] == 10
    assert "prompt" not in call["metadata"]
    assert body["summary"]["model_calls"] == 1
    failed = next(item for item in body["timeline"] if item["type"] == "agent_failed")
    assert failed["status"] == "failed"


def test_redaction_and_existing_apis(client: TestClient, session: Session) -> None:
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
    body = _replay(client, run.id, LAUNCH_MARKETING.id).json()
    dumped = json.dumps(body)
    assert secret not in dumped
    assert "[REDACTED_SECRET]" in dumped
    assert "never leak prompt" not in dumped
    assert "do-not-show-memory-body" not in dumped
    assert "chunk-secret-body" not in dumped
    assert "hidden-reasoning" not in dumped
    keys: set[str] = set()
    _walk(body, keys)
    assert "chain_of_thought" not in keys
    assert "system_prompt" not in keys
    assert "prompt" not in keys
    convo = next((item for item in body["timeline"] if item["type"] == "conversation"), None)
    if convo:
        assert "text" not in convo["metadata"]
    assert client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/trace").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-activity").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-performance").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-contribution").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-impact").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-comparison").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/analytics").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/discussion").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/agents/history").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/agents/observatory").status_code == 200
