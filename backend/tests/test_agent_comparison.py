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
from app.services.observability.communications import COMMUNICATION_EVENT
from app.services.observability.execution import EXECUTION_EVENT
from app.services.society.persistent_memory import MEMORY_RETRIEVAL_EVENT
from app.services.society.presets import LAUNCH_MARKETING, LAUNCH_RISK, LAUNCH_SALES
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


def test_valid_run_comparison(client: TestClient, session: Session) -> None:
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
    body = client.get(f"/v1/runs/{run.id}/agent-comparison").json()
    assert body["run_id"] == run.id
    assert body["terminal"] is True
    assert "not a ranking" in body["note"].lower()
    card = next(row for row in body["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    assert card["activity"]["exploration_count"] == 1
    assert card["activity"]["activity_count"] == 1
    one = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/comparison").json()
    assert one["agent"]["agent_id"] == LAUNCH_MARKETING.id
    assert one["summary"]["agent_count"] == body["summary"]["agent_count"]


def test_empty_run(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="empty")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/agent-comparison").json()
    card = body["agents"][0]
    assert card["activity"]["activity_count"] == 0
    assert card["communications"]["sent"] == 0
    assert card["model"]["calls"] == 0
    assert card["model"]["prompt_tokens"] is None
    assert card["execution"] is None
    assert card["contribution"]["units"] == 0
    assert card["contribution"]["percentage"] is None
    assert card["impact"]["evidence_ref_count"] is None
    assert card["impact"]["decision_influence"] is None


def test_unknown_run_and_agent_404(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="404")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.commit()
    assert client.get(f"/v1/runs/{uuid4()}/agent-comparison").status_code == 404
    assert client.get(f"/v1/runs/{run.id}/agents/not-real/comparison").status_code == 404


def test_agent_filter(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="filter")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    session.commit()
    all_body = client.get(f"/v1/runs/{run.id}/agent-comparison").json()
    assert len(all_body["agents"]) == 2
    filtered = client.get(
        f"/v1/runs/{run.id}/agent-comparison",
        params={"agent_id": LAUNCH_MARKETING.id},
    ).json()
    assert filtered["filtered_count"] == 1
    assert filtered["agents"][0]["agent_id"] == LAUNCH_MARKETING.id
    assert filtered["summary"]["agent_count"] == 2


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
            event_type="proposal",
            payload={"message_id": "only-b"},
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run_a.id}/agent-comparison").json()
    ids = {row["agent_id"] for row in body["agents"]}
    assert LAUNCH_MARKETING.id in ids
    assert LAUNCH_RISK.id not in ids
    assert body["agents"][0]["activity"]["proposal_count"] == 0
    assert "only-a" not in json.dumps(body)
    assert "only-b" not in json.dumps(body)


def test_deterministic_ordering_and_factual_sort(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="sort")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_RISK.id,
            event_type="exploration",
            payload={"findings": [{"claim": "x", "evidence_refs": ["1"]}]},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_RISK.id,
            event_type="exploration",
            payload={"findings": [{"claim": "y", "evidence_refs": ["2"]}]},
        )
    )
    session.commit()
    first = client.get(f"/v1/runs/{run.id}/agent-comparison").json()
    second = client.get(f"/v1/runs/{run.id}/agent-comparison").json()
    assert first == second
    ids = [row["agent_id"] for row in first["agents"]]
    assert ids == sorted(ids)
    by_activity = client.get(
        f"/v1/runs/{run.id}/agent-comparison",
        params={"sort_by": "activity_count", "order": "desc"},
    ).json()
    assert by_activity["sort_by"] == "activity_count"
    assert by_activity["agents"][0]["agent_id"] == LAUNCH_RISK.id
    unknown_sort = client.get(
        f"/v1/runs/{run.id}/agent-comparison",
        params={"sort_by": "intelligence"},
    ).json()
    assert unknown_sort["sort_by"] == "agent_id"


def test_null_vs_zero_and_missing_execution(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="nulls")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=EXECUTION_EVENT,
            payload={"kind": "exploration", "duration_ms": 40, "status": "success"},
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/agent-comparison").json()
    marketing = next(row for row in body["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    risk = next(row for row in body["agents"] if row["agent_id"] == LAUNCH_RISK.id)
    assert marketing["execution"] is not None
    assert marketing["execution"]["count"] == 1
    assert marketing["execution"]["duration_ms"] == 40
    assert marketing["execution"]["status"] == "completed"
    assert risk["execution"] is None
    assert risk["communications"]["sent"] == 0
    assert risk["model"]["calls"] == 0
    assert risk["model"]["total_tokens"] is None
    assert risk["impact"]["evidence_ref_count"] is None


def test_model_calls_with_no_token_usage(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="tokens")
    _add_spec(session, run, LAUNCH_MARKETING)
    session.add(
        ModelCall(
            run_id=run.id,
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
    card = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/comparison").json()["agent"]
    assert card["model"]["calls"] == 1
    assert card["model"]["prompt_tokens"] == 0
    assert card["model"]["completion_tokens"] == 0
    none = _project_run(session, name="no-calls")
    _add_spec(session, none, LAUNCH_MARKETING)
    session.commit()
    empty = client.get(f"/v1/runs/{none.id}/agents/{LAUNCH_MARKETING.id}/comparison").json()["agent"]
    assert empty["model"]["calls"] == 0
    assert empty["model"]["prompt_tokens"] is None


def test_live_contribution_percentage_null(client: TestClient, session: Session) -> None:
    live = _project_run(session, name="live", state="EXPLORING")
    _add_spec(session, live, LAUNCH_MARKETING)
    session.add(
        AgentEvent(
            run_id=live.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "x", "evidence_refs": ["1"]}]},
        )
    )
    session.commit()
    body = client.get(f"/v1/runs/{live.id}/agent-comparison").json()
    assert body["terminal"] is False
    assert body["agents"][0]["contribution"]["percentage"] is None
    assert body["agents"][0]["impact"]["decision_influence"] is None
    contrib = client.get(f"/v1/runs/{live.id}/agent-contribution").json()
    assert contrib["agents"][0]["contribution_percentage"] is None


def test_terminal_contribution_matches_step9(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="pct")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="exploration",
            payload={"findings": [{"claim": "a", "evidence_refs": ["s1", "s2"]}]},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_RISK.id,
            event_type="critic",
            payload={"candidate_id": "x"},
        )
    )
    session.commit()
    comparison = client.get(f"/v1/runs/{run.id}/agent-comparison").json()
    contribution = client.get(f"/v1/runs/{run.id}/agent-contribution").json()
    for row in comparison["agents"]:
        match = next(item for item in contribution["agents"] if item["agent_id"] == row["agent_id"])
        assert row["contribution"]["units"] == match["contribution_units"]
        assert row["contribution"]["percentage"] == match["contribution_percentage"]
        assert row["impact"]["evidence_ref_count"] == match["contribution"]["evidence"]["evidence_ref_count"]


def test_decision_influence_matches_step12(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="link")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="proposal",
            payload={"message_id": "msg-1"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_RISK.id,
            event_type="proposal",
            payload={"message_id": "msg-other"},
        )
    )
    session.add(Candidate(run_id=run.id, family="controlled_beta", body={"proposal_message_id": "msg-1"}))
    session.add(Candidate(run_id=run.id, family="full_launch", body={"proposal_message_id": "msg-other"}))
    session.add(FinalOutput(run_id=run.id, payload={"recommendation": "controlled_beta"}))
    session.commit()
    comparison = client.get(f"/v1/runs/{run.id}/agent-comparison").json()
    impact = client.get(f"/v1/runs/{run.id}/agent-impact").json()
    for row in comparison["agents"]:
        match = next(item for item in impact["agents"] if item["agent_id"] == row["agent_id"])
        assert row["impact"]["finding_count"] == match["findings"]["count"]
        assert row["impact"]["proposal_count"] == match["proposals"]["count"]
        assert row["impact"]["linked_candidate_count"] == match["proposals"]["linked_candidates"]
        assert row["impact"]["decision_influence"] == match["decision"]["decision_influence"]


def test_memory_used_and_communications_and_activity(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="mem")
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
        AgentMemory(
            project_id=run.project_id,
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            memory_scope="team",
            memory_type="finding",
            content="another",
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type=MEMORY_RETRIEVAL_EVENT,
            payload={"memory_count": 2, "memory_ids": ["m1", "m2"]},
        )
    )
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
            event_type=COMMUNICATION_EVENT,
            payload={"receiver": LAUNCH_RISK.id, "payload": {"text": "hello"}},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="conversation",
            payload={"text": "meeting note"},
        )
    )
    session.add(
        AgentEvent(
            run_id=run.id,
            agent_id=LAUNCH_MARKETING.id,
            event_type="proposal",
            payload={"message_id": "p1", "summary": "beta"},
        )
    )
    session.commit()
    card = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/comparison").json()["agent"]
    perf = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/performance").json()["agent"]
    activity = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/activity").json()
    comm = client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/communications").json()
    assert card["memory"]["stored_count"] == 2
    assert card["memory"]["used_in_run"] == 2
    assert card["communications"]["sent"] == perf["communications_sent"]
    assert card["communications"]["received"] == perf["communications_received"]
    assert card["activity"]["activity_count"] == perf["activity_count"]
    assert card["activity"]["exploration_count"] == perf["exploration_count"]
    assert activity["activities"]["exploration"]
    assert len(activity["activities"]["exploration"]) == card["activity"]["exploration_count"]
    assert comm["summary"]["total_messages"] == card["communications"]["sent"] + card["communications"]["received"]
    assert card["discussion"]["conversation_count"] == 1
    assert card["discussion"]["communication_count"] == 1
    assert card["discussion"]["proposal_count"] == 1
    dumped = json.dumps(card)
    assert "secret-memory-body" not in dumped
    assert "meeting note" not in dumped


def test_no_prompts_cot_secrets_and_existing_apis(client: TestClient, session: Session) -> None:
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
    session.commit()
    body = client.get(f"/v1/runs/{run.id}/agent-comparison").json()
    dumped = json.dumps(body)
    assert secret not in dumped
    assert "never leak" not in dumped
    assert "pdf-bytes" not in dumped
    keys: set[str] = set()
    _walk(body, keys)
    assert "chain_of_thought" not in keys
    assert "chunks" not in keys
    assert "system_prompt" not in keys
    assert "overall_score" not in keys
    assert "agent_rank" not in keys
    assert "winner" not in keys
    assert client.get(f"/v1/runs/{run.id}/agent-impact").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-contribution").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agents/{LAUNCH_MARKETING.id}/trace").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/discussion").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-activity").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-performance").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/conversation").status_code == 200


def _obs_compare(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/comparison", params=params)


def test_observability_comparison_isolation_and_semantics(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="obs-compare")
    other = _project_run(session, name="obs-other")
    other.query = "beta-secret"
    session.commit()
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    _add_spec(session, other, LAUNCH_SALES)
    explore = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="exploration",
        payload={"findings": [{"claim": "secret-finding"}], "chain_of_thought": "private-cot", "prompt": "hidden-prompt"},
    )
    sales_ev = AgentEvent(run_id=run.id, agent_id=LAUNCH_RISK.id, event_type="critic", payload={"text": "private-critique"})
    session.add_all(
        [
            explore,
            sales_ev,
            AgentMemory(
                project_id=run.project_id,
                run_id=run.id,
                agent_id=LAUNCH_MARKETING.id,
                memory_scope="team",
                memory_type="finding",
                source_type="exploration",
                content="secret-memory-body",
            ),
            FinalOutput(run_id=run.id, payload={"recommendation": "controlled_beta", "secret": "secret-result"}),
        ]
    )
    session.commit()
    session.refresh(explore)
    session.refresh(sales_ev)
    listing = _obs_compare(client, run.project_id, run.id)
    assert listing.status_code == 200
    body = listing.json()
    dumped = json.dumps(body)
    assert "secret-finding" not in dumped
    assert "private-cot" not in dumped
    assert "hidden-prompt" not in dumped
    assert "private-critique" not in dumped
    assert "secret-memory-body" not in dumped
    assert "secret-result" not in dumped
    assert "winner" not in dumped.lower()
    assert "best agent" not in dumped.lower()
    assert "agent_rank" not in dumped.lower()
    assert '"rank"' not in dumped.lower()
    assert body["selected_agent_count"] == 2
    ids = [row["agent_id"] for row in body["rows"]]
    assert ids == sorted(ids)
    marketing = next(row for row in body["rows"] if row["agent_id"] == LAUNCH_MARKETING.id)
    assert marketing["performance"]["performance_score"] is None
    assert marketing["trust"]["trust_score"] is None
    assert marketing["health"]["available_domains"] + marketing["health"]["partial_domains"] + marketing["health"]["unavailable_domains"] > 0
    assert "info_count" in marketing["alerts"]
    assert "warning_count" in marketing["alerts"]
    assert body["final_result_available"] is True
    one = _obs_compare(client, run.project_id, run.id, agent_ids=LAUNCH_MARKETING.id).json()
    assert one["selected_agent_count"] == 1
    assert one["empty_state"] == "Select at least two agents to compare."
    multi = _obs_compare(
        client,
        run.project_id,
        run.id,
        **{"agent_ids": [LAUNCH_RISK.id, LAUNCH_MARKETING.id, LAUNCH_MARKETING.id]},
    )
    assert multi.status_code == 200
    assert [row["agent_id"] for row in multi.json()["rows"]] == sorted([LAUNCH_MARKETING.id, LAUNCH_RISK.id])
    page = _obs_compare(client, run.project_id, run.id, limit=1, offset=0).json()
    assert len(page["rows"]) == 1
    assert page["total"] == 2
    assert _obs_compare(client, str(uuid4()), run.id).json()["detail"] == "project not found"
    assert _obs_compare(client, run.project_id, str(uuid4())).json()["detail"] == "run not found"
    cross = _obs_compare(client, run.project_id, other.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _obs_compare(client, run.project_id, run.id, agent_ids="missing").json()["detail"] == "agent not found"
    assert _obs_compare(client, run.project_id, other.id, agent_ids=LAUNCH_MARKETING.id).status_code == 404
    assert _obs_compare(client, run.project_id, run.id, event_id=explore.id).json()["detail"] == "event not found for this agent"
    assert (
        _obs_compare(client, run.project_id, run.id, agent_ids=LAUNCH_MARKETING.id, event_id=sales_ev.id).json()["detail"]
        == "event not found for this agent"
    )
    scoped = _obs_compare(client, run.project_id, run.id, agent_ids=LAUNCH_MARKETING.id, event_id=explore.id).json()
    assert scoped["selected_event"]["event_id"] == explore.id
    assert "payload" not in (scoped["selected_event"] or {})
    empty = _project_run(session, name="empty-obs-compare")
    _add_spec(session, empty, LAUNCH_MARKETING)
    empty_body = _obs_compare(client, empty.project_id, empty.id, agent_ids=LAUNCH_MARKETING.id).json()
    assert empty_body["rows"][0]["contribution"]["contribution_percentage"] is None
    assert empty_body["rows"][0]["memory"]["used_count"] is None or empty_body["rows"][0]["memory"]["used_count"] == 0
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/alerts").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/health").status_code == 200
    assert client.get(f"/v1/runs/{run.id}/agent-comparison").status_code == 200
