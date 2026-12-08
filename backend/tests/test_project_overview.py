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


def _overview(client: TestClient, project_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/observability", params=params)


def test_valid_overview_summary_runs_agents_activity_trends(client: TestClient, session: Session) -> None:
    project = _project(session, "ov")
    older = _run(session, project, created_at=datetime(2026, 1, 1, tzinfo=UTC), query="First")
    newer = _run(session, project, created_at=datetime(2026, 2, 1, tzinfo=UTC), query="Second")
    _add_spec(session, older, LAUNCH_MARKETING)
    _add_spec(session, newer, LAUNCH_MARKETING)
    _add_spec(session, newer, LAUNCH_RISK)
    for _ in range(5):
        session.add(AgentEvent(run_id=older.id, agent_id=LAUNCH_MARKETING.id, event_type="conversation", payload={}))
    for _ in range(8):
        session.add(AgentEvent(run_id=newer.id, agent_id=LAUNCH_MARKETING.id, event_type="conversation", payload={}))
    session.commit()
    body = _overview(client, project.id).json()
    assert body["project_id"] == project.id
    assert body["summary"]["total_runs"] == 2
    assert body["summary"]["completed_runs"] == 2
    assert body["summary"]["activity_count"] == 13
    assert body["summary"]["conversations"] == 13
    assert body["summary"]["agent_count"] >= 2
    assert [row["run_id"] for row in body["runs"]] == [newer.id, older.id]
    agent_ids = [row["agent_id"] for row in body["agents"]]
    assert agent_ids == sorted(agent_ids)
    assert LAUNCH_MARKETING.id in agent_ids
    newer_row = next(row for row in body["runs"] if row["run_id"] == newer.id)
    assert newer_row["changes"]["activity"]["delta"] == 3
    assert newer_row["changes"]["activity"]["percentage_change"] == 60.0
    assert any(item["category"] == "Conversation" for item in body["activity"])
    assert body["state_distribution"].get("SYNTHESIZING") == 2
    assert body["trends"]["activity"]["latest_delta"] == 3
    assert "candidate_count" in body["trends"]
    limited = _overview(client, project.id, run_limit=1, agent_limit=1).json()
    assert len(limited["runs"]) == 1
    assert len(limited["agents"]) == 1
    first = _overview(client, project.id).json()
    second = _overview(client, project.id).json()
    assert first == second


def test_unknown_isolation_nulls_filters_and_redaction(client: TestClient, session: Session) -> None:
    a = _project(session, "pa")
    b = _project(session, "pb")
    empty = _run(session, a, created_at=datetime(2026, 1, 1, tzinfo=UTC), query="empty")
    busy = _run(session, a, created_at=datetime(2026, 1, 2, tzinfo=UTC), query="busy")
    failed = _run(session, a, state="FAILED", created_at=datetime(2026, 1, 20, tzinfo=UTC), query="failed-a")
    other = _run(session, b, query="secret-other-project")
    for run in (empty, busy, failed):
        _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, other, LAUNCH_RISK)
    for _ in range(8):
        session.add(AgentEvent(run_id=busy.id, agent_id=LAUNCH_MARKETING.id, event_type="conversation", payload={}))
    session.commit()
    assert _overview(client, str(uuid4())).status_code == 404
    body = _overview(client, a.id).json()
    dumped = json.dumps(body)
    assert "secret-other-project" not in dumped
    assert other.id not in dumped
    empty_row = next(row for row in body["runs"] if row["run_id"] == empty.id)
    busy_row = next(row for row in body["runs"] if row["run_id"] == busy.id)
    assert empty_row["model_calls"] == 0
    assert empty_row["model_tokens"] is None
    assert empty_row["execution_count"] is None
    assert empty_row["evidence_refs"] is None
    assert busy_row["changes"]["activity"]["delta"] == 8
    assert busy_row["changes"]["activity"]["percentage_change"] is None
    assert body["summary"]["execution_count"] is None
    failed_only = _overview(client, a.id, state="failed").json()
    assert [row["run_id"] for row in failed_only["runs"]] == [failed.id]
    dated = _overview(client, a.id, **{"from": "2026-01-15", "to": "2026-01-31"}).json()
    assert [row["run_id"] for row in dated["runs"]] == [failed.id]


def test_telemetry_redaction_and_regression(client: TestClient, session: Session) -> None:
    secret = "sk-" + ("c" * 24)
    project = _project(session, "sec")
    run = _run(session, project, query=f"token {secret}")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "x", "evidence_refs": ["e1"]}]},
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
            event_type=EXECUTION_EVENT,
            payload={"duration_ms": 20, "status": "ok"},
        )
    )
    session.add(Candidate(run_id=run.id, family="controlled_beta", body={"proposal_message_id": "msg-1"}))
    session.add(FinalOutput(run_id=run.id, payload={"recommendation": "controlled_beta"}))
    session.add(
        AgentMemory(
            project_id=project.id,
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            memory_scope="team",
            memory_type="finding",
            content="secret-memory-body",
        )
    )
    session.add(
        ModelCall(
            run_id=run.id,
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
    body = _overview(client, project.id).json()
    dumped = json.dumps(body)
    assert secret not in dumped
    assert "secret-memory-body" not in dumped
    keys: set[str] = set()
    _walk(body, keys)
    assert "chain_of_thought" not in keys
    assert "system_prompt" not in keys
    dumped_l = dumped.lower()
    assert "intelligence_score" not in dumped_l
    assert "quality_score" not in dumped_l
    assert "best agent" not in dumped_l
    assert body["summary"]["model_calls"] == 1
    assert body["summary"]["model_tokens"] == 6
    agent = next(row for row in body["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    assert agent["contribution_units"] >= 0
    assert agent["model_calls"] == 1
    assert client.get(f"/v1/projects/{project.id}/runs/analytics").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/runs/history").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/agents/history").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/agents/observatory").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/agents/trends").status_code == 200
    other = _run(session, project, query="b")
    _add_spec(session, other, LAUNCH_MARKETING)
    session.commit()
    assert client.get(f"/v1/runs/{run.id}/compare/{other.id}").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/analytics").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-comparison").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/discussion").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/replay").status_code == 200
