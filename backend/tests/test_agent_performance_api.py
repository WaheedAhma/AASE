from __future__ import annotations

from uuid import uuid4

from app.models import AgentEvent, AgentSpecRow, ModelCall, Project, Run
from app.schemas.contracts import ProblemSpec
from app.services.gateway import ModelGateway
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.observability.execution import EXECUTION_EVENT
from app.services.society.presets import LAUNCH_MARKETING, LAUNCH_RISK
from app.services.society.runtime import run_exploring, run_forming_society
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _bare_run(session: Session, *, name: str = "perf") -> Run:
    project = Project(name=name)
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="Should we launch?",
        mode="combined",
        profile="fast",
        state="CREATED",
    )
    session.add(run)
    session.commit()
    session.refresh(run)
    return run


def _add_spec(session: Session, run: Run, spec) -> None:
    session.add(AgentSpecRow(run_id=run.id, payload=spec.model_dump(mode="json")))
    session.commit()


def test_valid_run_returns_agent_performance(client: TestClient, session: Session) -> None:
    run = _bare_run(session)
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"recommendation": "go", "findings": [{"evidence_refs": ["s1", "s2"]}]},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="conversation",
            payload={"text": "heard"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="proposal",
            payload={},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="critic",
            payload={},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=COMMUNICATION_EVENT,
            payload={"receiver": "orchestrator", "message_type": "proposal"},
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/agent-performance").json()
    assert body["run_id"] == run.id
    card = next(row for row in body["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    assert card["role"] == "domain_expert"
    assert card["activity_count"] == 4
    assert card["exploration_count"] == 1
    assert card["conversation_count"] == 1
    assert card["proposal_count"] == 1
    assert card["critique_count"] == 1
    assert card["communications_sent"] == 1
    assert card["communications_received"] == 0
    assert card["evidence"]["evidence_ref_count"] == 2
    assert "contribution_percentage" not in card
    assert "performance_score" not in card
    assert body["summary"]["total_activity_events"] == 4
    assert body["summary"]["total_communications"] == 1


def test_performance_is_scoped_to_requested_run(client: TestClient, session: Session) -> None:
    run_a = _bare_run(session, name="a")
    run_b = _bare_run(session, name="b")
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_b, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run_a.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"recommendation": "only-a"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run_b.id,
            agent_id=LAUNCH_RISK.id,
            event_type="exploration",
            payload={"recommendation": "only-b"},
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run_a.id}/agent-performance").json()
    ids = {row["agent_id"] for row in body["agents"]}
    assert LAUNCH_MARKETING.id in ids
    assert LAUNCH_RISK.id not in ids
    card = next(row for row in body["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    assert card["exploration_count"] == 1
    assert body["summary"]["total_activity_events"] == 1


def test_agent_specific_performance(client: TestClient, session: Session) -> None:
    run = _bare_run(session)
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_RISK.id,
            event_type="critic",
            payload={},
        )
    )
    session.commit()
    body = client.get(
        f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/performance"
    ).json()
    assert body["agent"]["agent_id"] == LAUNCH_MARKETING.id
    assert body["agent"]["exploration_count"] == 1
    assert body["agent"]["critique_count"] == 0
    missing = client.get(f"/v1/runs/{run.id}/agents/not-a-real-agent/performance")
    assert missing.status_code == 404


def test_activity_counts_match_persisted_events(client: TestClient, session: Session) -> None:
    run = _bare_run(session)
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={},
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
            event_type=COMMUNICATION_EVENT,
            payload={"receiver": "orchestrator"},
        )
    )
    session.commit()
    activity = client.get(f"/v1/runs/{run.id}/agent-activity").json()
    perf = client.get(f"/v1/runs/{run.id}/agent-performance").json()
    card = next(row for row in perf["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    act = next(row for row in activity["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    assert act["activity_count"] == 1
    assert card["activity_count"] == 1
    assert EXECUTION_EVENT not in {row["event_type"] for row in activity["activities"]}
    assert COMMUNICATION_EVENT not in {row["event_type"] for row in activity["activities"]}


def test_communication_counts_match_records(client: TestClient, session: Session) -> None:
    run = _bare_run(session)
    _add_spec(session, run, LAUNCH_MARKETING)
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
            agent_id=LAUNCH_RISK.id,
            event_type=COMMUNICATION_EVENT,
            payload={"receiver": LAUNCH_MARKETING.id},
        )
    )
    session.commit()
    card = client.get(
        f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/performance"
    ).json()["agent"]
    comm = client.get(
        f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/communications"
    ).json()
    assert card["communications_sent"] == 1
    assert card["communications_received"] == 1
    assert comm["summary"]["total_messages"] == 2


def test_model_call_metrics_attributed(client: TestClient, session: Session) -> None:
    run = _bare_run(session)
    _add_spec(session, run, LAUNCH_MARKETING)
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
    card = client.get(
        f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/performance"
    ).json()["agent"]
    assert card["model"]["calls"] == 1
    assert card["model"]["input_tokens"] == 10
    assert card["model"]["output_tokens"] == 4
    assert card["model"]["total_tokens"] == 14
    assert card["model"]["cost_usd"] == 0.01
    assert card["model"]["latency_ms"] == 50
    summary = client.get(f"/v1/runs/{run.id}/agent-performance").json()["summary"]
    assert summary["total_model_calls"] == 2
    assert summary["attributed_model_calls"] == 1


def test_gateway_stores_agent_id(session: Session, monkeypatch) -> None:
    run = _bare_run(session)

    def fake_post(self, alias, payload):
        return {
            "choices": [{"message": {"content": "ok"}}],
            "usage": {"prompt_tokens": 3, "completion_tokens": 1},
        }

    monkeypatch.setattr(ModelGateway, "_post", fake_post)
    gw = ModelGateway(session)
    gw.complete(
        tier="micro",
        messages=[{"role": "user", "content": "hi"}],
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
    )
    session.commit()
    row = session.query(ModelCall).filter_by(run_id=run.id).one()
    assert row.agent_id == LAUNCH_MARKETING.id
    assert row.prompt_tokens == 3


def test_execution_timing_recorded(session: Session, client: TestClient) -> None:
    spec = ProblemSpec(
        objective="launch",
        mode="combined",
        domain="product_launch",
        source_policy="project_only",
        requested_profile="fast",
    )
    project = Project(name="timed")
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="q",
        mode="combined",
        profile="fast",
        state="EXPLORING",
        snapshot_version="snap",
    )
    session.add(run)
    session.commit()
    session.refresh(run)
    agents = run_forming_society(session, run, spec)
    outputs = run_exploring(session, run, agents)
    session.commit()
    assert len(outputs) == len(agents)
    exec_rows = (
        session.query(AgentEvent)
        .filter_by(run_id=run.id, event_type=EXECUTION_EVENT)
        .all()
    )
    explore_exec = [row for row in exec_rows if (row.payload or {}).get("kind") == "exploration"]
    assert len(explore_exec) == len(agents)
    for row in explore_exec:
        assert (row.payload or {}).get("status") == "success"
        assert float((row.payload or {}).get("duration_ms") or -1) >= 0
    body = client.get(f"/v1/runs/{run.id}/agent-performance").json()
    sample = next(row for row in body["agents"] if row["agent_id"] == agents[0].id)
    assert sample["execution"]["runs"] >= 1
    assert sample["execution"]["duration_ms"] is not None
    assert sample["execution"]["duration_ms"] >= 0
    assert sample["communications_sent"] >= 1


def test_unknown_execution_is_not_zero(client: TestClient, session: Session) -> None:
    run = _bare_run(session)
    _add_spec(session, run, LAUNCH_MARKETING)
    session.commit()
    card = client.get(
        f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/performance"
    ).json()["agent"]
    assert card["execution"]["runs"] is None
    assert card["execution"]["successes"] is None
    assert card["execution"]["failures"] is None
    assert card["execution"]["duration_ms"] is None
    assert card["model"]["calls"] == 0
    assert card["model"]["input_tokens"] is None
    assert card["model"]["cost_usd"] is None
    assert card["evidence"]["evidence_ref_count"] is None
    summary = client.get(f"/v1/runs/{run.id}/agent-performance").json()["summary"]
    assert summary["total_execution_time_ms"] is None


def test_invalid_run_performance_404(client: TestClient) -> None:
    assert client.get(f"/v1/runs/{uuid4()}/agent-performance").status_code == 404


def test_existing_activity_and_communications_unchanged(
    client: TestClient, session: Session
) -> None:
    run = _bare_run(session)
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="conversation",
            payload={"text": "meeting"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=COMMUNICATION_EVENT,
            payload={
                "message_id": "x",
                "receiver": "orchestrator",
                "message_type": "proposal",
                "payload": {"recommendation": "bus"},
            },
        )
    )
    session.commit()
    activity = client.get(f"/v1/runs/{run.id}/agent-activity").json()
    assert activity["summary"]["conversation_event_count"] == 1
    comm = client.get(f"/v1/runs/{run.id}/communications").json()
    assert comm["communications"][0]["message"] == "bus"


def test_execution_persist_failure_does_not_break_explore(session: Session, monkeypatch) -> None:
    from app.services.society import runtime as runtime_mod

    def boom(*_args, **_kwargs):
        raise RuntimeError("observability down")

    monkeypatch.setattr(runtime_mod, "persist_execution_events", boom)
    spec = ProblemSpec(
        objective="launch",
        mode="combined",
        domain="product_launch",
        source_policy="project_only",
        requested_profile="fast",
    )
    project = Project(name="exec-fail")
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="q",
        mode="combined",
        profile="fast",
        state="EXPLORING",
        snapshot_version="snap",
    )
    session.add(run)
    session.commit()
    session.refresh(run)
    agents = run_forming_society(session, run, spec)
    outputs = run_exploring(session, run, agents)
    session.commit()
    assert len(outputs) == len(agents)
    assert session.query(AgentEvent).filter_by(run_id=run.id, event_type="exploration").count()
