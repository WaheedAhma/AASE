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


def _run(
    session: Session,
    project: Project,
    *,
    state: str = "SYNTHESIZING",
    query: str = "Should we launch?",
    created_at=None,
) -> Run:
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


def _history(client: TestClient, project_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/history", params=params)


def test_valid_history_order_pagination_and_deltas(client: TestClient, session: Session) -> None:
    project = _project(session, "hist")
    older = _run(session, project, created_at=datetime(2026, 1, 1, tzinfo=UTC), query="First")
    newer = _run(session, project, created_at=datetime(2026, 2, 1, tzinfo=UTC), query="Second")
    _add_spec(session, older, LAUNCH_MARKETING)
    _add_spec(session, newer, LAUNCH_MARKETING)
    for _ in range(5):
        session.add(AgentEvent(run_id=older.id, agent_id=LAUNCH_MARKETING.id, event_type="conversation", payload={}))
    for _ in range(8):
        session.add(AgentEvent(run_id=newer.id, agent_id=LAUNCH_MARKETING.id, event_type="conversation", payload={}))
    session.commit()
    body = _history(client, project.id).json()
    assert body["project_id"] == project.id
    assert [row["run_id"] for row in body["runs"]] == [newer.id, older.id]
    assert body["runs"][0]["activity_count"] == 8
    assert body["runs"][1]["activity_count"] == 5
    newer_row = next(row for row in body["runs"] if row["run_id"] == newer.id)
    assert newer_row["changes"]["activity"]["delta"] == 3
    assert newer_row["changes"]["activity"]["percentage_change"] == 60.0
    assert newer_row["changes"]["activity"]["direction"] == "increased"
    assert body["summary"]["total_runs"] == 2
    assert body["summary"]["completed_runs"] == 2
    assert body["summary"]["total_activity"] == 13
    assert body["state_distribution"]["SYNTHESIZING"] == 2
    page = _history(client, project.id, limit=1, offset=0).json()
    assert len(page["runs"]) == 1
    assert page["runs"][0]["run_id"] == newer.id
    assert page["filtered_count"] == 2
    first = _history(client, project.id).json()
    second = _history(client, project.id).json()
    assert first == second


def test_zero_previous_percentage_null_and_nulls(client: TestClient, session: Session) -> None:
    project = _project(session, "nulls")
    empty = _run(session, project, created_at=datetime(2026, 1, 1, tzinfo=UTC))
    busy = _run(session, project, created_at=datetime(2026, 1, 2, tzinfo=UTC))
    live = _run(session, project, state="EXPLORING", created_at=datetime(2026, 1, 3, tzinfo=UTC))
    _add_spec(session, empty, LAUNCH_MARKETING)
    _add_spec(session, busy, LAUNCH_MARKETING)
    _add_spec(session, live, LAUNCH_MARKETING)
    for _ in range(8):
        session.add(AgentEvent(run_id=busy.id, agent_id=LAUNCH_MARKETING.id, event_type="conversation", payload={}))
    session.commit()
    body = _history(client, project.id).json()
    busy_row = next(row for row in body["runs"] if row["run_id"] == busy.id)
    empty_row = next(row for row in body["runs"] if row["run_id"] == empty.id)
    live_row = next(row for row in body["runs"] if row["run_id"] == live.id)
    assert busy_row["changes"]["activity"]["delta"] == 8
    assert busy_row["changes"]["activity"]["percentage_change"] is None
    assert empty_row["model_calls"] == 0
    assert empty_row["model_tokens"] is None
    assert empty_row["model_cost"] is None
    assert empty_row["execution_count"] is None
    assert empty_row["execution_duration"] is None
    assert empty_row["evidence_refs"] is None
    assert live_row["live"] is True
    assert live_row["contribution_percentage"] is None
    assert live_row["decision_influence"] is None
    assert live_row["changes"]["execution_duration"]["comparable"] is False
    assert body["summary"]["active_runs"] == 1
    assert body["summary"]["total_execution_duration"] is None


def test_unknown_isolation_filters_sort_and_reuse(client: TestClient, session: Session) -> None:
    a = _project(session, "pa")
    b = _project(session, "pb")
    run_a = _run(session, a, created_at=datetime(2026, 1, 10, tzinfo=UTC), query="only-a")
    failed = _run(session, a, state="FAILED", created_at=datetime(2026, 1, 20, tzinfo=UTC), query="failed-a")
    run_b = _run(session, b, query="secret-other-project")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, failed, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run_a.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "x", "evidence_refs": ["e1"]}]},
        )
    )
    session.add(
        AgentEvent(
            run_id=run_a.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=MEMORY_RETRIEVAL_EVENT,
            payload={"memory_count": 1, "memory_ids": ["m1"]},
        )
    )
    session.add(
        AgentEvent(
            run_id=run_a.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=EXECUTION_EVENT,
            payload={"duration_ms": 20, "status": "ok"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run_a.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="proposal",
            payload={"message_id": "msg-1"},
        )
    )
    session.add(Candidate(run_id=run_a.id, family="controlled_beta", body={"proposal_message_id": "msg-1"}))
    session.add(FinalOutput(run_id=run_a.id, payload={"recommendation": "controlled_beta"}))
    session.add(
        AgentMemory(
            project_id=a.id,
            run_id=run_a.id,
            agent_id=LAUNCH_MARKETING.id,
            memory_scope="team",
            memory_type="finding",
            content="secret-memory-body",
        )
    )
    session.add(
        ModelCall(
            run_id=run_a.id,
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
    assert _history(client, str(uuid4())).status_code == 404
    body = _history(client, a.id).json()
    dumped = json.dumps(body)
    assert "secret-other-project" not in dumped
    assert run_b.id not in dumped
    assert "secret-memory-body" not in dumped
    keys: set[str] = set()
    _walk(body, keys)
    assert "chain_of_thought" not in keys
    failed_only = _history(client, a.id, state="failed").json()
    assert [row["run_id"] for row in failed_only["runs"]] == [failed.id]
    dated = _history(client, a.id, **{"from": "2026-01-15T00:00:00+00:00", "to": "2026-01-31T00:00:00+00:00"}).json()
    assert [row["run_id"] for row in dated["runs"]] == [failed.id]
    fallback = _history(client, a.id, sort_by="intelligence").json()
    assert fallback["sort_by"] == "started_at"
    assert fallback["order"] == "desc"
    by_activity = _history(client, a.id, sort_by="activity_count", order="desc").json()
    assert by_activity["sort_by"] == "activity_count"
    contrib = client.get(f"/v1/runs/{run_a.id}/agent-contribution").json()
    impact = client.get(f"/v1/runs/{run_a.id}/agents/{LAUNCH_MARKETING.id}/impact").json()
    row = next(item for item in body["runs"] if item["run_id"] == run_a.id)
    marketing = next(item for item in contrib["agents"] if item["agent_id"] == LAUNCH_MARKETING.id)
    assert row["contribution_units"] == contrib["summary"]["contribution_unit_total"]
    assert row["contribution_units"] == marketing["contribution_units"]
    assert row["decision_influence"] == impact["agent"]["decision"]["decision_influence"]
    secret = "sk-" + ("c" * 24)
    secret_run = _run(session, a, query=f"token {secret}")
    _add_spec(session, secret_run, LAUNCH_MARKETING)
    session.commit()
    redacted = json.dumps(_history(client, a.id).json())
    assert secret not in redacted
    assert client.get(f"/v1/runs/{run_a.id}/analytics").status_code == 200
    assert client.get(f"/v1/runs/{run_a.id}/agent-comparison").status_code == 200
    assert client.get(f"/v1/projects/{a.id}/agents/history").status_code == 200
    assert client.get(f"/v1/projects/{a.id}/agents/observatory").status_code == 200
    assert client.get(f"/v1/projects/{a.id}/agents/trends").status_code == 200
    assert client.get(f"/v1/runs/{run_a.id}/compare/{failed.id}").status_code == 200
    assert client.get(f"/v1/runs/{run_a.id}/discussion").status_code == 200
    assert client.get(f"/v1/runs/{run_a.id}/agents/{LAUNCH_MARKETING.id}/replay").status_code == 200
    assert client.get(f"/v1/runs/{run_a.id}/agent-performance").status_code == 200
    assert client.get(f"/v1/runs/{run_a.id}/agent-impact").status_code == 200
    assert client.get(f"/v1/runs/{run_a.id}/agents/{LAUNCH_MARKETING.id}/trace").status_code == 200
