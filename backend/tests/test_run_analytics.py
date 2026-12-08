from __future__ import annotations

import json
from datetime import UTC, datetime
from uuid import uuid4

from app.models import (
    AgentEvent,
    AgentMemory,
    AgentSpecRow,
    Candidate,
    FinalOutput,
    ModelCall,
    Project,
    Run,
)
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.observability.execution import EXECUTION_EVENT
from app.services.observability.live import AGENT_COMPLETED, AGENT_STARTED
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


def _walk(obj, keys: set[str]) -> None:
    if isinstance(obj, dict):
        keys.update(str(k).lower() for k in obj)
        for value in obj.values():
            _walk(value, keys)
    elif isinstance(obj, list):
        for item in obj:
            _walk(item, keys)


def test_valid_run_analytics(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="ok")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "Demand is up", "evidence_refs": ["s1"]}]},
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/analytics").json()
    assert body["run_id"] == run.id
    assert body["project_id"] == run.project_id
    assert body["terminal"] is True
    assert "not an evaluation" in body["note"].lower()
    assert body["overview"]["agent_count"] == 1
    assert body["overview"]["activity_events"] == 1
    assert any(item["type"] == "exploration" for item in body["timeline"])


def test_empty_run_and_unknown_404(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="empty")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/analytics").json()
    assert body["overview"]["activity_events"] == 0
    assert body["overview"]["communications"] == 0
    assert body["overview"]["model_calls"] == 0
    assert body["overview"]["model_tokens"] is None
    assert body["overview"]["execution_count"] is None
    assert body["overview"]["execution_duration_ms"] is None
    assert body["decision"]["unavailable"] is True
    assert body["decision"]["recommendation"] is None
    assert body["timeline"] == []
    explore = next(row for row in body["stages"] if row["stage"] == "explore")
    assert explore["occurred"] is False
    assert explore["event_count"] == 0
    assert explore["first_timestamp"] is None
    assert client.get(f"/v1/runs/{uuid4()}/analytics").status_code == 404


def test_run_and_cross_project_isolation(client: TestClient, session: Session) -> None:
    run_a = _project_run(session, name="ia")
    run_b = _project_run(session, name="ib")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run_a.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "only-a", "evidence_refs": ["a1"]}]},
        )
    )
    session.add(
        AgentEvent(
            run_id=run_b.id,
            agent_id=LAUNCH_RISK.id,
            event_type="conversation",
            payload={"text": "only-b"},
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run_a.id}/analytics").json()
    ids = {row["agent_id"] for row in body["agents"]}
    assert LAUNCH_MARKETING.id in ids
    assert LAUNCH_RISK.id not in ids
    types = {item["type"] for item in body["timeline"]}
    assert "exploration" in types
    assert "conversation" not in types
    dumped = json.dumps(body)
    assert "only-a" not in dumped
    assert "only-b" not in dumped


def test_deterministic_timeline_and_stages(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="order")
    _add_spec(session, run, LAUNCH_MARKETING)
    stamp = datetime(2026, 1, 1, 15, 20, 31, tzinfo=UTC)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="conversation",
            payload={"text": "meeting"},
            created_at=stamp,
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "x", "evidence_refs": ["1"]}]},
            created_at=stamp,
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="proposal",
            payload={"message_id": "p1"},
            created_at=datetime(2026, 1, 1, 15, 20, 40, tzinfo=UTC),
        )
    )
    session.commit()
    first = client.get(f"/v1/runs/{run.id}/analytics").json()
    second = client.get(f"/v1/runs/{run.id}/analytics").json()
    assert first == second
    keys = [(row["timestamp"], row["type"], row["event_id"]) for row in first["timeline"]]
    assert keys == sorted(keys)
    by_stage = {row["stage"]: row for row in first["stages"]}
    assert by_stage["explore"]["occurred"] is True
    assert by_stage["explore"]["event_count"] >= 1
    assert by_stage["meeting"]["occurred"] is True
    assert by_stage["decision"]["occurred"] is True
    assert by_stage["synthesis"]["occurred"] is False


def test_counts_memory_model_execution_evidence_candidates(
    client: TestClient, session: Session
) -> None:
    run = _project_run(session, name="counts")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentMemory(
            project_id=run.project_id,
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            memory_scope="team",
            memory_type="finding",
            content="secret-memory-body",
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=MEMORY_RETRIEVAL_EVENT,
            payload={"memory_count": 1, "memory_ids": ["m1"]},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=COMMUNICATION_EVENT,
            payload={"receiver": "orchestrator"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=EXECUTION_EVENT,
            payload={"kind": "exploration", "duration_ms": 12, "status": "success"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "x", "evidence_refs": ["e1", "e2"]}]},
        )
    )
    session.add(
        ModelCall(
            run_id=run.id,
            tier="micro",
            model_alias="aase-micro",
            prompt_tokens=3,
            completion_tokens=1,
            latency_ms=9,
            agent_id=LAUNCH_MARKETING.id,
        )
    )
    session.add(Candidate(run_id=run.id, family="controlled_beta", body={"proposal_message_id": "p1"}))
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/analytics").json()
    assert body["overview"]["agent_count"] == 1
    assert body["overview"]["communications"] == 1
    assert body["overview"]["memory_stored"] == 1
    assert body["overview"]["memory_used"] == 1
    assert body["overview"]["model_calls"] == 1
    assert body["overview"]["execution_count"] == 1
    assert body["overview"]["execution_duration_ms"] == 12
    assert body["overview"]["evidence_ref_count"] == 2
    assert body["overview"]["candidate_count"] == 1
    assert body["data_availability"]["execution"] is True
    assert body["data_availability"]["model_usage"] is True
    perf = client.get(f"/v1/runs/{run.id}/agent-performance").json()["summary"]
    assert body["overview"]["communications"] == perf["total_communications"]
    assert body["overview"]["model_calls"] == perf["total_model_calls"]
    comparison = client.get(f"/v1/runs/{run.id}/agent-comparison").json()
    card = comparison["agents"][0]
    summary = next(row for row in body["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    assert summary["activity_count"] == card["activity"]["activity_count"]
    assert summary["contribution_units"] == card["contribution"]["units"]
    assert "secret-memory-body" not in json.dumps(body)


def test_live_and_terminal_decision(client: TestClient, session: Session) -> None:
    live = _project_run(session, name="live", state="EXPLORING")
    _add_spec(session, live, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=live.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="proposal",
            payload={"message_id": "msg-1"},
        )
    )
    session.add(Candidate(run_id=live.id, family="controlled_beta", body={"proposal_message_id": "msg-1"}))
    session.commit()
    live_body = client.get(f"/v1/runs/{live.id}/analytics").json()
    assert live_body["terminal"] is False
    assert live_body["agents"][0]["contribution_percentage"] is None
    assert live_body["agents"][0]["decision_influence"] is None
    assert live_body["decision"]["selected_candidate_count"] is None
    assert live_body["decision"]["unavailable"] is True

    done = _project_run(session, name="done")
    _add_spec(session, done, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=done.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="proposal",
            payload={"message_id": "msg-1"},
        )
    )
    session.add(Candidate(run_id=done.id, family="controlled_beta", body={"proposal_message_id": "msg-1"}))
    session.add(FinalOutput(run_id=done.id, payload={"recommendation": "controlled_beta"}))
    session.commit()
    term = client.get(f"/v1/runs/{done.id}/analytics").json()
    assert term["terminal"] is True
    assert term["decision"]["recommendation"] == "controlled_beta"
    assert term["decision"]["unavailable"] is False
    assert term["decision"]["candidate_count"] == 1
    assert term["decision"]["selected_candidate_count"] == 1
    assert any(item["type"] == "final_output" for item in term["timeline"])
    by_stage = {row["stage"]: row for row in term["stages"]}
    assert by_stage["synthesis"]["occurred"] is True
    impact = client.get(f"/v1/runs/{done.id}/agent-impact").json()
    assert term["agents"][0]["decision_influence"] == impact["agents"][0]["decision"]["decision_influence"]


def test_lifecycle_duration_and_no_fabricated_events(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="life")
    _add_spec(session, run, LAUNCH_MARKETING)
    start = datetime(2026, 1, 1, 15, 0, 0, tzinfo=UTC)
    end = datetime(2026, 1, 1, 15, 0, 2, tzinfo=UTC)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=AGENT_STARTED,
            payload={"agent_stage": "explore"},
            created_at=start,
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=AGENT_COMPLETED,
            payload={"agent_stage": "explore"},
            created_at=end,
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/analytics").json()
    assert body["durations"]["run_duration_ms"] == 2000
    assert body["overview"]["completed_agents"] == 1
    types = {item["type"] for item in body["timeline"]}
    assert types <= {
        "agent_started",
        "agent_completed",
        "agent_failed",
        "memory_retrieval",
        "context_pack",
        "exploration",
        "communication",
        "conversation",
        "proposal",
        "critique",
        "execution",
        "model_call",
        "candidate",
        "final_output",
    }
    assert "predicted" not in types


def test_secrets_not_exposed_and_existing_apis(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="sec")
    _add_spec(session, run, LAUNCH_MARKETING)
    secret = "sk-" + ("c" * 24)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={
                "findings": [{"claim": f"hidden {secret}", "evidence_refs": [secret]}],
                "chain_of_thought": "think",
                "chunks": [{"text": "pdf-bytes"}],
                "system_prompt": "never leak",
            },
        )
    )
    session.add(
        AgentMemory(
            project_id=run.project_id,
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            memory_scope="team",
            memory_type="finding",
            content=f"memory {secret}",
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/analytics").json()
    dumped = json.dumps(body)
    assert secret not in dumped
    assert "never leak" not in dumped
    assert "pdf-bytes" not in dumped
    assert "memory sk-" not in dumped
    keys: set[str] = set()
    _walk(body, keys)
    assert "chain_of_thought" not in keys
    assert "system_prompt" not in keys
    assert "overall_score" not in keys
    assert "best_agent" not in keys
    assert client.get(f"/v1/runs/{run.id}/agent-comparison").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-impact").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-contribution").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/discussion").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-activity").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/trace").status_code == 200
