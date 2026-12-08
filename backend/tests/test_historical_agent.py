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


def test_valid_historical_agent_and_multiple_runs(client: TestClient, session: Session) -> None:
    project = _project(session, "hist")
    older = _run(session, project, created_at=datetime(2026, 1, 1, tzinfo=UTC), query="First")
    newer = _run(session, project, created_at=datetime(2026, 2, 1, tzinfo=UTC), query="Second")
    _add_spec(session, older, LAUNCH_MARKETING)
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
    body = client.get(f"/v1/projects/{project.id}/agents/{LAUNCH_MARKETING.id}/history").json()
    assert body["project_id"] == project.id
    assert body["summary"]["run_count"] == 2
    ids = [row["run_id"] for row in body["runs"]]
    assert ids == [newer.id, older.id]
    assert body["runs"][0]["activity"]["exploration"] == 1
    assert body["runs"][1]["activity"]["total"] == 0
    roster = client.get(f"/v1/projects/{project.id}/agents/history").json()
    assert any(row["agent_id"] == LAUNCH_MARKETING.id for row in roster["agents"])


def test_unknown_project_and_agent_404(client: TestClient, session: Session) -> None:
    project = _project(session, "missing")
    run = _run(session, project)
    _add_spec(session, run, LAUNCH_MARKETING)
    session.commit()
    assert client.get(f"/v1/projects/{uuid4()}/agents/{LAUNCH_MARKETING.id}/history").status_code == 404
    assert client.get(f"/v1/projects/{project.id}/agents/not-real/history").status_code == 404
    assert (
        client.get(
            f"/v1/projects/{project.id}/agents/history",
            params={"agent_id": "not-real"},
        ).status_code
        == 404
    )


def test_project_isolation_and_partial_presence(client: TestClient, session: Session) -> None:
    a = _project(session, "pa")
    b = _project(session, "pb")
    run_a = _run(session, a, query="only-a")
    run_a2 = _run(session, a, query="also-a-risk-only")
    run_b = _run(session, b, query="only-b")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_a2, LAUNCH_RISK)
    _add_spec(session, run_b, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run_b.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "secret-b"}]},
        )
    )
    session.commit()
    body = client.get(f"/v1/projects/{a.id}/agents/{LAUNCH_MARKETING.id}/history").json()
    ids = {row["run_id"] for row in body["runs"]}
    assert run_a.id in ids
    assert run_a2.id not in ids
    assert run_b.id not in ids
    assert "secret-b" not in json.dumps(body)
    assert "only-b" not in json.dumps(body)


def test_historical_role_preserved(client: TestClient, session: Session) -> None:
    project = _project(session, "roles")
    first = _run(session, project, created_at=datetime(2026, 1, 1, tzinfo=UTC))
    second = _run(session, project, created_at=datetime(2026, 3, 1, tzinfo=UTC))
    _add_spec(session, first, LAUNCH_MARKETING, role="domain_expert")
    _add_spec(session, second, LAUNCH_MARKETING, role="critic")
    session.commit()
    body = client.get(f"/v1/projects/{project.id}/agents/{LAUNCH_MARKETING.id}/history").json()
    by_run = {row["run_id"]: row["agent"]["role"] for row in body["runs"]}
    assert by_run[first.id] == "domain_expert"
    assert by_run[second.id] == "critic"


def test_contribution_and_impact_reuse(client: TestClient, session: Session) -> None:
    project = _project(session, "reuse")
    live = _run(session, project, state="EXPLORING")
    done = _run(session, project)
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
    history = client.get(f"/v1/projects/{project.id}/agents/{LAUNCH_MARKETING.id}/history").json()
    live_row = next(row for row in history["runs"] if row["run_id"] == live.id)
    done_row = next(row for row in history["runs"] if row["run_id"] == done.id)
    assert live_row["live"] is True
    assert live_row["contribution"]["percentage"] is None
    assert live_row["impact"]["decision_influence"] is None
    contrib = client.get(f"/v1/runs/{done.id}/agents/{LAUNCH_MARKETING.id}/contribution").json()
    impact = client.get(f"/v1/runs/{done.id}/agents/{LAUNCH_MARKETING.id}/impact").json()
    assert done_row["contribution"]["units"] == contrib["agent"]["contribution_units"]
    assert done_row["contribution"]["percentage"] == contrib["agent"]["contribution_percentage"]
    assert done_row["impact"]["decision_influence"] == impact["agent"]["decision"]["decision_influence"]
    assert history["summary"]["average_contribution_percentage"] == done_row["contribution"]["percentage"]


def test_model_execution_memory_null_zero_pagination_sort(client: TestClient, session: Session) -> None:
    project = _project(session, "metrics")
    empty = _run(session, project, created_at=datetime(2026, 1, 1, tzinfo=UTC))
    busy = _run(session, project, created_at=datetime(2026, 1, 2, tzinfo=UTC))
    extra = _run(session, project, created_at=datetime(2026, 1, 3, tzinfo=UTC))
    _add_spec(session, empty, LAUNCH_MARKETING)
    _add_spec(session, busy, LAUNCH_MARKETING)
    _add_spec(session, extra, LAUNCH_MARKETING)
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
    session.commit()
    body = client.get(f"/v1/projects/{project.id}/agents/{LAUNCH_MARKETING.id}/history").json()
    by_id = {row["run_id"]: row for row in body["runs"]}
    assert by_id[empty.id]["model"]["calls"] == 0
    assert by_id[empty.id]["model"]["tokens"] is None
    assert by_id[empty.id]["execution"]["count"] is None
    assert by_id[empty.id]["communications"]["sent"] == 0
    assert by_id[busy.id]["memory"]["stored"] == 1
    assert by_id[busy.id]["memory"]["used"] == 1
    assert by_id[busy.id]["execution"]["count"] == 1
    assert by_id[busy.id]["model"]["calls"] == 1
    perf = client.get(f"/v1/runs/{busy.id}/agents/{LAUNCH_MARKETING.id}/performance").json()["agent"]
    assert by_id[busy.id]["model"]["calls"] == perf["model"]["calls"]
    paged = client.get(
        f"/v1/projects/{project.id}/agents/{LAUNCH_MARKETING.id}/history",
        params={"limit": 1, "offset": 0},
    ).json()
    assert len(paged["runs"]) == 1
    assert paged["filtered_count"] == 3
    by_activity = client.get(
        f"/v1/projects/{project.id}/agents/{LAUNCH_MARKETING.id}/history",
        params={"sort_by": "activity", "order": "desc"},
    ).json()
    assert by_activity["sort_by"] == "activity"
    assert by_activity["runs"][0]["run_id"] == busy.id
    fallback = client.get(
        f"/v1/projects/{project.id}/agents/{LAUNCH_MARKETING.id}/history",
        params={"sort_by": "intelligence"},
    ).json()
    assert fallback["sort_by"] == "started_at"
    assert fallback["order"] == "desc"


def test_empty_roster_and_secrets_and_existing_apis(client: TestClient, session: Session) -> None:
    empty_project = _project(session, "empty")
    roster = client.get(f"/v1/projects/{empty_project.id}/agents/history").json()
    assert roster["agents"] == []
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
    body = client.get(f"/v1/projects/{project.id}/agents/{LAUNCH_MARKETING.id}/history").json()
    dumped = json.dumps(body)
    assert secret not in dumped
    assert "never leak" not in dumped
    assert "pdf-bytes" not in dumped
    keys: set[str] = set()
    _walk(body, keys)
    assert "chain_of_thought" not in keys
    assert "system_prompt" not in keys
    assert "intelligence_score" not in keys
    assert client.get(f"/v1/runs/{run.id}/agent-comparison").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/analytics").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-impact").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-contribution").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/discussion").status_code == 200
