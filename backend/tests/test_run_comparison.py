from __future__ import annotations

import json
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


def _run(session: Session, project: Project, *, state: str = "SYNTHESIZING", query: str = "Should we launch?") -> Run:
    run = Run(project_id=project.id, query=query, mode="combined", profile="fast", state=state)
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


def _compare(client: TestClient, run_a: str, run_b: str):
    return client.get(f"/v1/runs/{run_a}/compare/{run_b}")


def test_valid_same_project_activity_delta(client: TestClient, session: Session) -> None:
    project = _project(session, "cmp")
    run_a = _run(session, project, query="First")
    run_b = _run(session, project, query="Second")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_MARKETING)
    for _ in range(5):
        session.add(AgentEvent(run_id=run_a.id, agent_id=LAUNCH_MARKETING.id, event_type="conversation", payload={}))
    for _ in range(8):
        session.add(AgentEvent(run_id=run_b.id, agent_id=LAUNCH_MARKETING.id, event_type="conversation", payload={}))
    session.commit()
    body = _compare(client, run_a.id, run_b.id).json()
    assert body["project_id"] == project.id
    assert body["run_a"]["run_id"] == run_a.id
    assert body["run_b"]["run_id"] == run_b.id
    assert body["run_a"]["question"] == "First"
    activity = body["metrics"]["activity_total"]
    assert activity["run_a_value"] == 5
    assert activity["run_b_value"] == 8
    assert activity["delta"] == 3
    assert activity["percentage_change"] == 60.0
    assert activity["comparable"] is True
    first = _compare(client, run_a.id, run_b.id).json()
    second = _compare(client, run_a.id, run_b.id).json()
    assert first == second
    assert [row["agent_id"] for row in body["agents"]] == sorted(row["agent_id"] for row in body["agents"])


def test_unknown_and_cross_project(client: TestClient, session: Session) -> None:
    a = _project(session, "pa")
    b = _project(session, "pb")
    run_a = _run(session, a, query="only-a")
    run_b = _run(session, b, query="secret-other-project")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_RISK)
    session.commit()
    missing = str(uuid4())
    assert _compare(client, missing, run_a.id).status_code == 404
    assert _compare(client, run_a.id, missing).status_code == 404
    cross = _compare(client, run_a.id, run_b.id)
    assert cross.status_code == 404
    assert "secret-other-project" not in (cross.text or "")


def test_zero_percentage_null_and_null_not_comparable(client: TestClient, session: Session) -> None:
    project = _project(session, "nulls")
    empty = _run(session, project)
    busy = _run(session, project)
    _add_spec(session, empty, LAUNCH_MARKETING)
    _add_spec(session, busy, LAUNCH_MARKETING)
    for _ in range(8):
        session.add(AgentEvent(run_id=busy.id, agent_id=LAUNCH_MARKETING.id, event_type="conversation", payload={}))
    session.commit()
    body = _compare(client, empty.id, busy.id).json()
    activity = body["metrics"]["activity_total"]
    assert activity["run_a_value"] == 0
    assert activity["run_b_value"] == 8
    assert activity["delta"] == 8
    assert activity["percentage_change"] is None
    exec_cmp = body["metrics"]["execution_count"]
    assert exec_cmp["run_a_value"] is None
    assert exec_cmp["run_b_value"] is None
    assert exec_cmp["comparable"] is False
    assert body["metrics"]["model_calls"]["run_a_value"] == 0
    assert body["metrics"]["model_tokens"]["run_a_value"] is None
    assert body["metrics"]["model_cost"]["run_a_value"] is None
    assert body["metrics"]["model_latency"]["run_a_value"] is None
    assert body["metrics"]["evidence_refs"]["run_a_value"] is None


def test_live_nulls_and_metrics_reuse(client: TestClient, session: Session) -> None:
    project = _project(session, "reuse")
    done = _run(session, project)
    live = _run(session, project, state="EXPLORING")
    _add_spec(session, done, LAUNCH_MARKETING)
    _add_spec(session, live, LAUNCH_MARKETING)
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
    body = _compare(client, done.id, live.id).json()
    assert body["run_b"]["live"] is True
    assert body["metrics"]["contribution_percentage"]["run_b_value"] is None
    assert body["decision_influence"]["run_b_value"] is None
    contrib = client.get(f"/v1/runs/{done.id}/agent-contribution").json()
    impact = client.get(f"/v1/runs/{done.id}/agents/{LAUNCH_MARKETING.id}/impact").json()
    agent = next(row for row in body["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    marketing = next(row for row in contrib["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    assert agent["metrics"]["contribution_units"]["run_a_value"] == marketing["contribution_units"]
    assert agent["decision_influence"]["run_a_value"] == impact["agent"]["decision"]["decision_influence"]
    dumped = json.dumps(body)
    assert "secret-memory-body" not in dumped
    keys: set[str] = set()
    _walk(body, keys)
    assert "chain_of_thought" not in keys
    assert "system_prompt" not in keys


def test_agents_added_removed_and_boolean_change(client: TestClient, session: Session) -> None:
    project = _project(session, "agents")
    run_a = _run(session, project)
    run_b = _run(session, project)
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_a, LAUNCH_RISK)
    _add_spec(session, run_b, LAUNCH_MARKETING)
    session.add(FinalOutput(run_id=run_a.id, payload={"recommendation": "wait"}))
    session.add(
        AgentEvent(
            run_id=run_b.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="proposal",
            payload={"message_id": "msg-2"},
        )
    )
    session.add(Candidate(run_id=run_b.id, family="controlled_beta", body={"proposal_message_id": "msg-2"}))
    session.add(FinalOutput(run_id=run_b.id, payload={"recommendation": "controlled_beta"}))
    session.commit()
    body = _compare(client, run_a.id, run_b.id).json()
    by_id = {row["agent_id"]: row for row in body["agents"]}
    assert by_id[LAUNCH_MARKETING.id]["status"] == "present_in_both"
    assert by_id[LAUNCH_RISK.id]["status"] == "only_in_run_a"
    assert LAUNCH_RISK.id in body["summary"]["agents_removed"]
    assert LAUNCH_MARKETING.id in body["summary"]["agents_present_in_both"]
    influence = by_id[LAUNCH_MARKETING.id]["decision_influence"]
    assert influence["run_a_value"] is False
    assert influence["run_b_value"] is True
    assert influence["changed"] is True
    only_b = _run(session, project)
    _add_spec(session, only_b, LAUNCH_RISK)
    session.commit()
    added = _compare(client, run_b.id, only_b.id).json()
    assert LAUNCH_RISK.id in added["summary"]["agents_added"]
    assert any(row["status"] == "only_in_run_b" for row in added["agents"] if row["agent_id"] == LAUNCH_RISK.id)


def test_redaction_and_existing_endpoints(client: TestClient, session: Session) -> None:
    secret = "sk-" + ("c" * 24)
    project = _project(session, "sec")
    run_a = _run(session, project, query=f"token {secret}")
    run_b = _run(session, project, query="plain")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_MARKETING)
    session.commit()
    body = _compare(client, run_a.id, run_b.id).json()
    dumped = json.dumps(body)
    assert secret not in dumped
    assert client.get(f"/v1/runs/{run_a.id}/analytics").status_code == 200
    assert client.get(f"/v1/runs/{run_a.id}/agent-comparison").status_code == 200
    assert client.get(f"/v1/runs/{run_a.id}/agent-contribution").status_code == 200
    assert client.get(f"/v1/runs/{run_a.id}/agent-impact").status_code == 200
    assert client.get(f"/v1/runs/{run_a.id}/agent-performance").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/agents/history").status_code == 200
    assert client.get(f"/v1/projects/{project.id}/agents/trends").status_code == 200
    assert client.get(f"/v1/runs/{run_a.id}/discussion").status_code == 200
    assert client.get(f"/v1/runs/{run_a.id}/agents/{LAUNCH_MARKETING.id}/replay").status_code == 200
    assert client.get(f"/v1/runs/{run_a.id}/agents/{LAUNCH_MARKETING.id}/trace").status_code == 200
