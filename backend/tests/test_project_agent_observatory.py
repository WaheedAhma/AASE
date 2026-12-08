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
    run = Run(
        project_id=project.id,
        query=query,
        mode="combined",
        profile="fast",
        state=state,
    )
    if created_at is not None:
        run.created_at = created_at
    session.add(run)
    session.commit()
    session.refresh(run)
    return run


def _add_spec(session: Session, run: Run, spec, *, role: str | None = None) -> None:
    payload = spec.model_dump(mode="json")
    if role is not None:
        payload["role"] = role
    session.add(AgentSpecRow(run_id=run.id, payload=payload))
    session.commit()


def _walk(obj, keys: set[str]) -> None:
    if isinstance(obj, dict):
        keys.update(str(k).lower() for k in obj)
        for value in obj.values():
            _walk(value, keys)
    elif isinstance(obj, list):
        for item in obj:
            _walk(item, keys)


def _obs(client: TestClient, project_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/agents/observatory", params=params)


def test_valid_project_multiple_agents_and_runs(client: TestClient, session: Session) -> None:
    project = _project(session, "obs")
    older = _run(session, project, created_at=datetime(2026, 1, 1, tzinfo=UTC), query="First")
    newer = _run(session, project, created_at=datetime(2026, 2, 1, tzinfo=UTC), query="Second")
    _add_spec(session, older, LAUNCH_MARKETING)
    _add_spec(session, older, LAUNCH_RISK)
    _add_spec(session, newer, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=newer.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "x", "evidence_refs": ["s1"]}]},
        )
    )
    session.commit()
    body = _obs(client, project.id).json()
    assert body["project_id"] == project.id
    assert body["summary"]["run_count"] == 2
    assert body["summary"]["agent_count"] == 2
    assert {row["agent_id"] for row in body["agents"]["items"]} == {
        LAUNCH_MARKETING.id,
        LAUNCH_RISK.id,
    }
    marketing = next(row for row in body["agents"]["items"] if row["agent_id"] == LAUNCH_MARKETING.id)
    risk = next(row for row in body["agents"]["items"] if row["agent_id"] == LAUNCH_RISK.id)
    assert marketing["run_count"] == 2
    assert marketing["activity"]["exploration"] == 1
    assert risk["run_count"] == 1
    run_ids = [row["run_id"] for row in body["runs"]["items"]]
    assert run_ids == [newer.id, older.id]
    newer_row = body["runs"]["items"][0]
    assert {cell["agent_id"] for cell in newer_row["agent_metrics"]} == {LAUNCH_MARKETING.id}
    older_row = body["runs"]["items"][1]
    assert {cell["agent_id"] for cell in older_row["agent_metrics"]} == {
        LAUNCH_MARKETING.id,
        LAUNCH_RISK.id,
    }


def test_unknown_project_404(client: TestClient) -> None:
    assert _obs(client, str(uuid4())).status_code == 404


def test_project_isolation(client: TestClient, session: Session) -> None:
    a = _project(session, "pa")
    b = _project(session, "pb")
    run_a = _run(session, a, query="only-a")
    run_b = _run(session, b, query="only-b")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run_b.id,
            agent_id=LAUNCH_RISK.id,
            event_type="exploration",
            payload={"findings": [{"claim": "secret-b", "evidence_refs": ["b1"]}]},
        )
    )
    session.add(
        AgentMemory(
            project_id=b.id,
            run_id=run_b.id,
            agent_id=LAUNCH_RISK.id,
            memory_scope="team",
            memory_type="finding",
            content="memory-b",
        )
    )
    session.add(
        ModelCall(
            run_id=run_b.id,
            tier="micro",
            model_alias="aase-micro",
            prompt_tokens=4,
            completion_tokens=2,
            latency_ms=9,
            cost_usd=0.1,
            agent_id=LAUNCH_RISK.id,
        )
    )
    session.add(Candidate(run_id=run_b.id, family="controlled_beta", body={"proposal_message_id": "m"}))
    session.commit()
    body = _obs(client, a.id).json()
    dumped = json.dumps(body)
    assert run_a.id in dumped
    assert run_b.id not in dumped
    assert "only-b" not in dumped
    assert "secret-b" not in dumped
    assert "memory-b" not in dumped
    assert body["summary"]["agent_count"] == 1
    assert body["agents"]["items"][0]["agent_id"] == LAUNCH_MARKETING.id
    assert body["summary"]["total_model_calls"] == 0


def test_historical_role_in_matrix(client: TestClient, session: Session) -> None:
    project = _project(session, "roles")
    first = _run(session, project, created_at=datetime(2026, 1, 1, tzinfo=UTC))
    second = _run(session, project, created_at=datetime(2026, 3, 1, tzinfo=UTC))
    _add_spec(session, first, LAUNCH_MARKETING, role="domain_expert")
    _add_spec(session, second, LAUNCH_MARKETING, role="critic")
    session.commit()
    body = _obs(client, project.id).json()
    by_run = {row["run_id"]: row["agent_metrics"][0]["role"] for row in body["runs"]["items"]}
    assert by_run[first.id] == "domain_expert"
    assert by_run[second.id] == "critic"
    agent = body["agents"]["items"][0]
    assert agent["latest_role"] == "critic"


def test_contribution_and_impact_reuse(client: TestClient, session: Session) -> None:
    project = _project(session, "reuse")
    live = _run(session, project, state="EXPLORING", created_at=datetime(2026, 1, 1, tzinfo=UTC))
    done = _run(session, project, created_at=datetime(2026, 1, 2, tzinfo=UTC))
    _add_spec(session, live, LAUNCH_MARKETING)
    _add_spec(session, done, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=live.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "live", "evidence_refs": ["1"]}]},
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
    session.commit()
    body = _obs(client, project.id).json()
    live_cell = next(row for row in body["runs"]["items"] if row["run_id"] == live.id)["agent_metrics"][0]
    done_cell = next(row for row in body["runs"]["items"] if row["run_id"] == done.id)["agent_metrics"][0]
    assert live_cell["contribution_percentage"] is None
    assert live_cell["decision_influence"] is None
    assert live_cell["evidence_refs"] == 1
    contrib = client.get(f"/v1/runs/{done.id}/agents/{LAUNCH_MARKETING.id}/contribution").json()
    impact = client.get(f"/v1/runs/{done.id}/agents/{LAUNCH_MARKETING.id}/impact").json()
    assert done_cell["contribution_percentage"] == contrib["agent"]["contribution_percentage"]
    assert done_cell["decision_influence"] == impact["agent"]["decision"]["decision_influence"]
    agent = body["agents"]["items"][0]
    assert agent["contribution"]["average_percentage"] == done_cell["contribution_percentage"]
    assert agent["contribution"]["percentage_available_run_count"] == 1
    assert agent["impact"]["decision_influence_count"] == (1 if done_cell["decision_influence"] else 0)


def test_null_vs_zero_model_execution_evidence(client: TestClient, session: Session) -> None:
    project = _project(session, "metrics")
    empty = _run(session, project, created_at=datetime(2026, 1, 1, tzinfo=UTC))
    busy = _run(session, project, created_at=datetime(2026, 1, 2, tzinfo=UTC))
    _add_spec(session, empty, LAUNCH_MARKETING)
    _add_spec(session, busy, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=busy.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=MEMORY_RETRIEVAL_EVENT,
            payload={"memory_count": 1, "memory_ids": ["m1"]},
        )
    )
    session.add(
        AgentEvent(
            run_id=busy.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=EXECUTION_EVENT,
            payload={"duration_ms": 20, "status": "success"},
        )
    )
    session.add(
        AgentEvent(
            run_id=busy.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "x", "evidence_refs": ["e1"]}]},
        )
    )
    session.add(
        ModelCall(
            run_id=busy.id,
            tier="micro",
            model_alias="aase-micro",
            prompt_tokens=0,
            completion_tokens=0,
            latency_ms=0,
            cost_usd=0,
            agent_id=LAUNCH_MARKETING.id,
        )
    )
    session.add(
        AgentMemory(
            project_id=project.id,
            run_id=busy.id,
            agent_id=LAUNCH_MARKETING.id,
            memory_scope="team",
            memory_type="finding",
            content="secret-memory-body",
        )
    )
    session.commit()
    empty_only = _project(session, "empty-metrics")
    empty_run = _run(session, empty_only)
    _add_spec(session, empty_run, LAUNCH_RISK)
    session.commit()
    empty_body = _obs(client, empty_only.id).json()
    empty_agent = empty_body["agents"]["items"][0]
    assert empty_agent["model"]["calls"] == 0
    assert empty_agent["model"]["tokens"] is None
    assert empty_agent["model"]["cost"] is None
    assert empty_agent["model"]["latency_ms"] is None
    assert empty_agent["execution"]["count"] is None
    assert empty_agent["execution"]["duration_ms"] is None
    assert empty_agent["evidence"]["unique_refs"] is None
    assert empty_agent["communications"]["sent"] == 0
    assert empty_agent["contribution"]["average_percentage"] is None
    empty_cell = empty_body["runs"]["items"][0]["agent_metrics"][0]
    assert empty_cell["evidence_refs"] is None
    assert empty_cell["model_calls"] == 0

    mixed = _obs(client, project.id).json()
    agent = mixed["agents"]["items"][0]
    assert agent["model"]["calls"] == 1
    assert agent["execution"]["count"] == 1
    assert agent["evidence"]["unique_refs"] == 1
    assert agent["memory"]["used"] == 1
    perf = client.get(f"/v1/runs/{busy.id}/agents/{LAUNCH_MARKETING.id}/performance").json()["agent"]
    busy_cell = next(row for row in mixed["runs"]["items"] if row["run_id"] == busy.id)["agent_metrics"][0]
    assert busy_cell["model_calls"] == perf["model"]["calls"]


def test_pagination_and_sorting(client: TestClient, session: Session) -> None:
    project = _project(session, "sort")
    quiet = _run(session, project, created_at=datetime(2026, 1, 1, tzinfo=UTC), query="quiet")
    loud = _run(session, project, created_at=datetime(2026, 1, 2, tzinfo=UTC), query="loud")
    _add_spec(session, quiet, LAUNCH_MARKETING)
    _add_spec(session, loud, LAUNCH_MARKETING)
    _add_spec(session, loud, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=loud.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="conversation",
            payload={"text": "hi"},
        )
    )
    session.add(
        AgentEvent(
            run_id=loud.id,
            agent_id=LAUNCH_RISK.id,
            event_type="conversation",
            payload={"text": "hey"},
        )
    )
    session.commit()
    paged = _obs(client, project.id, run_limit=1, run_offset=0).json()
    assert len(paged["runs"]["items"]) == 1
    assert paged["runs"]["total"] == 2
    assert paged["runs"]["items"][0]["run_id"] == loud.id
    second = _obs(client, project.id, run_limit=1, run_offset=1).json()
    assert second["runs"]["items"][0]["run_id"] == quiet.id
    agents = _obs(client, project.id, agent_limit=1, agent_offset=0, sort_by="activity").json()
    assert len(agents["agents"]["items"]) == 1
    assert agents["agents"]["total"] == 2
    by_activity = _obs(client, project.id, sort_by="activity", order="desc").json()
    assert by_activity["sort_by"] == "activity"
    assert by_activity["runs"]["items"][0]["run_id"] == loud.id
    fallback = _obs(client, project.id, sort_by="intelligence", order="asc").json()
    assert fallback["sort_by"] == "started_at"
    assert fallback["order"] == "desc"
    assert fallback["runs"]["items"][0]["run_id"] == loud.id
    for bad in ("quality", "rank", "importance", "value", "best", "worst"):
        row = _obs(client, project.id, sort_by=bad).json()
        assert row["sort_by"] == "started_at"
        assert row["order"] == "desc"


def test_live_failed_cancelled_status(client: TestClient, session: Session) -> None:
    project = _project(session, "states")
    live = _run(session, project, state="EXPLORING", created_at=datetime(2026, 1, 1, tzinfo=UTC))
    failed = _run(session, project, state="FAILED", created_at=datetime(2026, 1, 2, tzinfo=UTC))
    cancelled = _run(session, project, state="CANCELLED", created_at=datetime(2026, 1, 3, tzinfo=UTC))
    done = _run(session, project, state="SYNTHESIZING", created_at=datetime(2026, 1, 4, tzinfo=UTC))
    for run in (live, failed, cancelled, done):
        _add_spec(session, run, LAUNCH_MARKETING)
    session.commit()
    body = _obs(client, project.id).json()
    by_id = {row["run_id"]: row for row in body["runs"]["items"]}
    assert by_id[live.id]["live"] is True
    assert by_id[live.id]["status"] == "EXPLORING"
    assert by_id[failed.id]["status"] == "FAILED"
    assert by_id[failed.id]["live"] is False
    assert by_id[cancelled.id]["status"] == "CANCELLED"
    assert by_id[cancelled.id]["live"] is False
    assert by_id[done.id]["status"] == "SYNTHESIZING"
    agent = body["agents"]["items"][0]
    assert agent["completed_run_count"] == 1
    assert agent["failed_run_count"] == 1
    assert body["summary"]["completed_run_count"] == 1
    assert body["summary"]["failed_run_count"] == 1


def test_redaction_and_existing_endpoints(client: TestClient, session: Session) -> None:
    empty_project = _project(session, "empty")
    empty = _obs(client, empty_project.id).json()
    assert empty["runs"]["items"] == []
    assert empty["agents"]["items"] == []
    project = _project(session, "sec")
    run = _run(session, project)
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
            project_id=project.id,
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            memory_scope="team",
            memory_type="finding",
            content=f"memory {secret}",
        )
    )
    session.commit()
    body = _obs(client, project.id).json()
    dumped = json.dumps(body)
    assert secret not in dumped
    assert "never leak" not in dumped
    assert "pdf-bytes" not in dumped
    assert "think" not in dumped
    keys: set[str] = set()
    _walk(body, keys)
    assert "chain_of_thought" not in keys
    assert "system_prompt" not in keys
    assert "intelligence_score" not in keys
    assert "prompt" not in keys
    assert client.get(f"/v1/projects/{project.id}/agents/history").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/agents/{LAUNCH_MARKETING.id}/history").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-comparison").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/analytics").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-impact").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-contribution").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-performance").status_code == 200
