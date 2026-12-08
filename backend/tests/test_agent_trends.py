from __future__ import annotations

import json
from datetime import UTC, datetime
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Candidate, FinalOutput, ModelCall, Project, Run
from app.services.observability.execution import EXECUTION_EVENT
from app.services.society.persistent_memory import MEMORY_RETRIEVAL_EVENT
from app.services.society.presets import LAUNCH_MARKETING, LAUNCH_RISK
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _project(session: Session, name: str) -> Project:
    project = Project(name=name)
    session.add(project)
    session.commit()
    session.refresh(project)
    return project


def _run(session: Session, project: Project, *, state: str = "SYNTHESIZING", query: str = "Should we launch?", created_at=None) -> Run:
    run = Run(project_id=project.id, query=query, mode="combined", profile="fast", state=state)
    if created_at is not None:
        run.created_at = created_at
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


def _trends(client: TestClient, project_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/agents/trends", params=params)


def test_valid_agent_multiple_runs_and_deltas(client: TestClient, session: Session) -> None:
    project = _project(session, "trends")
    older = _run(session, project, created_at=datetime(2026, 1, 1, tzinfo=UTC), query="First")
    newer = _run(session, project, created_at=datetime(2026, 2, 1, tzinfo=UTC), query="Second")
    _add_spec(session, older, LAUNCH_MARKETING)
    _add_spec(session, newer, LAUNCH_MARKETING)
    for _ in range(5):
        session.add(
            AgentEvent(
                run_id=older.id,
                agent_id=LAUNCH_MARKETING.id,
                event_type="conversation",
                payload={"text": "a"},
            )
        )
    for _ in range(8):
        session.add(
            AgentEvent(
                run_id=newer.id,
                agent_id=LAUNCH_MARKETING.id,
                event_type="conversation",
                payload={"text": "b"},
            )
        )
    session.commit()
    body = _trends(client, project.id, agent_id=LAUNCH_MARKETING.id).json()
    assert body["project_id"] == project.id
    assert body["agent"]["agent_id"] == LAUNCH_MARKETING.id
    assert [row["run_id"] for row in body["runs"]] == [newer.id, older.id]
    newer_row = body["runs"][0]
    older_row = body["runs"][1]
    assert older_row["activity_count"] == 5
    assert newer_row["activity_count"] == 8
    assert newer_row["changes"]["activity_count"]["delta"] == 3
    assert newer_row["changes"]["activity_count"]["percentage_change"] == 60.0
    assert older_row["changes"]["activity_count"]["available"] is False


def test_zero_previous_percentage_null(client: TestClient, session: Session) -> None:
    project = _project(session, "zero-prev")
    empty = _run(session, project, created_at=datetime(2026, 1, 1, tzinfo=UTC))
    busy = _run(session, project, created_at=datetime(2026, 1, 2, tzinfo=UTC))
    _add_spec(session, empty, LAUNCH_MARKETING)
    _add_spec(session, busy, LAUNCH_MARKETING)
    for _ in range(8):
        session.add(
            AgentEvent(
                run_id=busy.id,
                agent_id=LAUNCH_MARKETING.id,
                event_type="conversation",
                payload={},
            )
        )
    session.commit()
    body = _trends(client, project.id, agent_id=LAUNCH_MARKETING.id).json()
    busy_row = next(row for row in body["runs"] if row["run_id"] == busy.id)
    assert busy_row["changes"]["activity_count"]["delta"] == 8
    assert busy_row["changes"]["activity_count"]["percentage_change"] is None


def test_unknown_and_isolation(client: TestClient, session: Session) -> None:
    a = _project(session, "pa")
    b = _project(session, "pb")
    run_a = _run(session, a, query="only-a")
    run_b = _run(session, b, query="only-b")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_RISK)
    session.commit()
    assert _trends(client, str(uuid4()), agent_id=LAUNCH_MARKETING.id).status_code == 404
    assert _trends(client, a.id, agent_id="not-real").status_code == 404
    body = _trends(client, a.id, agent_id=LAUNCH_MARKETING.id).json()
    dumped = json.dumps(body)
    assert "only-b" not in dumped
    assert run_b.id not in dumped
    assert LAUNCH_RISK.id not in dumped


def test_null_vs_zero_and_live(client: TestClient, session: Session) -> None:
    project = _project(session, "nulls")
    empty = _run(session, project, created_at=datetime(2026, 1, 1, tzinfo=UTC))
    live = _run(session, project, state="EXPLORING", created_at=datetime(2026, 1, 2, tzinfo=UTC))
    _add_spec(session, empty, LAUNCH_MARKETING)
    _add_spec(session, live, LAUNCH_MARKETING)
    session.commit()
    body = _trends(client, project.id, agent_id=LAUNCH_MARKETING.id).json()
    empty_row = next(row for row in body["runs"] if row["run_id"] == empty.id)
    live_row = next(row for row in body["runs"] if row["run_id"] == live.id)
    assert empty_row["model_calls"] == 0
    assert empty_row["model_tokens"] is None
    assert empty_row["model_cost"] is None
    assert empty_row["model_latency"] is None
    assert empty_row["execution_count"] is None
    assert empty_row["execution_duration"] is None
    assert empty_row["evidence_ref_count"] is None
    assert live_row["live"] is True
    assert live_row["contribution_percentage"] is None
    assert live_row["decision_influence"] is None
    assert live_row["changes"]["contribution_percentage"]["available"] is False


def test_metrics_reuse_sort_and_existing_apis(client: TestClient, session: Session) -> None:
    project = _project(session, "reuse")
    done = _run(session, project)
    _add_spec(session, done, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=done.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "x", "evidence_refs": ["e1"]}]},
        )
    )
    session.add(
        AgentEvent(
            run_id=done.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=MEMORY_RETRIEVAL_EVENT,
            payload={"memory_count": 1, "memory_ids": ["m1"]},
        )
    )
    session.add(
        AgentEvent(
            run_id=done.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=EXECUTION_EVENT,
            payload={"duration_ms": 20, "status": "ok"},
        )
    )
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
    session.add(
        AgentMemory(
            project_id=project.id,
            run_id=done.id,
            agent_id=LAUNCH_MARKETING.id,
            memory_scope="team",
            memory_type="finding",
            content="secret-memory-body",
        )
    )
    session.add(
        ModelCall(
            run_id=done.id,
            tier="micro",
            model_alias="aase-micro",
            prompt_tokens=4,
            completion_tokens=2,
            latency_ms=9,
            cost_usd=0.1,
            agent_id=LAUNCH_MARKETING.id,
        )
    )
    session.commit()
    body = _trends(client, project.id, agent_id=LAUNCH_MARKETING.id).json()
    row = body["runs"][0]
    contrib = client.get(f"/v1/runs/{done.id}/agents/{LAUNCH_MARKETING.id}/contribution").json()
    impact = client.get(f"/v1/runs/{done.id}/agents/{LAUNCH_MARKETING.id}/impact").json()
    perf = client.get(f"/v1/runs/{done.id}/agents/{LAUNCH_MARKETING.id}/performance").json()["agent"]
    assert row["contribution_units"] == contrib["agent"]["contribution_units"]
    assert row["contribution_percentage"] == contrib["agent"]["contribution_percentage"]
    assert row["decision_influence"] == impact["agent"]["decision"]["decision_influence"]
    assert row["model_calls"] == perf["model"]["calls"]
    assert row["memory_stored"] == 1
    assert row["memory_used"] == 1
    fallback = _trends(client, project.id, agent_id=LAUNCH_MARKETING.id, sort_by="intelligence").json()
    assert fallback["sort_by"] == "started_at"
    assert fallback["order"] == "desc"
    first = _trends(client, project.id, agent_id=LAUNCH_MARKETING.id).json()
    second = _trends(client, project.id, agent_id=LAUNCH_MARKETING.id).json()
    assert first == second
    dumped = json.dumps(body)
    assert "secret-memory-body" not in dumped
    keys: set[str] = set()
    _walk(body, keys)
    assert "chain_of_thought" not in keys
    assert "system_prompt" not in keys
    assert client.get(f"/v1/projects/{project.id}/agents/history").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/agents/observatory").status_code == 200
    assert client.get(f"/v1/runs/{done.id}/agent-comparison").status_code == 200
    assert client.get(f"/v1/runs/{done.id}/analytics").status_code == 200
    assert client.get(f"/v1/runs/{done.id}/agents/{LAUNCH_MARKETING.id}/trace").status_code == 200
    assert client.get(f"/v1/runs/{done.id}/discussion").status_code == 200
    assert client.get(f"/v1/runs/{done.id}/agents/{LAUNCH_MARKETING.id}/replay").status_code == 200
