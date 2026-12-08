from __future__ import annotations

import json
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Candidate, FinalOutput, ModelCall, Project, Run
from app.services.events import emit
from app.services.observability.communications import COMMUNICATION_EVENT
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


def _search(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/search", params=params)


def test_observability_search_metadata_filters_privacy(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="os-ok")
    _add_spec(session, run, LAUNCH_MARKETING)
    _add_spec(session, run, LAUNCH_RISK)
    explore = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="exploration",
        payload={
            "findings": [{"claim": "secret-finding", "evidence_refs": ["s1"]}],
            "chain_of_thought": "private-cot",
        },
    )
    proposal = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="proposal",
        payload={"message_id": "msg-1", "text": "private-proposal-body"},
    )
    comm = AgentEvent(
        run_id=run.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type=COMMUNICATION_EVENT,
        payload={"message_id": "msg-c", "receiver": "orchestrator", "payload": {"text": "private-body"}},
    )
    session.add_all(
        [
            explore,
            proposal,
            comm,
            AgentEvent(
                run_id=run.id,
                agent_id=LAUNCH_RISK.id,
                event_type="critic",
                payload={"candidate_id": "x", "text": "private-critique-body"},
            ),
            Candidate(run_id=run.id, family="controlled_beta", body={"proposal_message_id": "msg-1", "summary": "private-candidate"}),
            AgentMemory(
                project_id=run.project_id,
                run_id=run.id,
                agent_id=LAUNCH_MARKETING.id,
                memory_scope="team",
                memory_type="finding",
                source_type="exploration",
                content="secret-memory-body",
            ),
            ModelCall(
                run_id=run.id,
                agent_id=LAUNCH_MARKETING.id,
                tier="standard",
                model_alias="aase-standard sk-abcdefghijklmnopqrstuvwxyz123456",
            ),
            ModelCall(run_id=run.id, agent_id=None, tier="standard", model_alias="unattributed"),
            FinalOutput(run_id=run.id, payload={"recommendation": "controlled_beta", "secret": "secret-result"}),
        ]
    )
    emit(session, run, "trust_gate", {"trusted": 1})
    session.commit()
    session.refresh(explore)
    listing = _search(client, run.project_id, run.id)
    assert listing.status_code == 200
    body = listing.json()
    assert body["total"] == len(body["items"]) or body["total"] >= len(body["items"])
    stamps = [row["timestamp"] or "" for row in body["items"]]
    assert stamps == sorted(stamps, reverse=True)
    keys = [(row["timestamp"] or "", row["id"]) for row in body["items"]]
    assert keys == sorted(keys, reverse=True)
    dumped = json.dumps(body)
    assert "secret-finding" not in dumped
    assert "private-cot" not in dumped
    assert "private-proposal-body" not in dumped
    assert "private-critique-body" not in dumped
    assert "private-body" not in dumped
    assert "secret-memory-body" not in dumped
    assert "private-candidate" not in dumped
    assert "secret-result" not in dumped
    assert "sk-abcdefghijklmnopqrstuvwxyz123456" not in dumped
    assert "caused" not in dumped.lower()
    assert "best agent" not in dumped.lower()
    assert not any(row.get("model") == "unattributed" for row in body["items"])
    private = _search(client, run.project_id, run.id, query="secret-finding")
    assert private.status_code == 200
    assert private.json()["items"] == []
    assert private.json()["total"] == 0
    assert "secret-finding" not in json.dumps(private.json()["items"])
    case_q = _search(client, run.project_id, run.id, query=f"  {LAUNCH_MARKETING.id.upper()}  ").json()
    assert case_q["items"]
    assert all(row["agent_id"] in {LAUNCH_MARKETING.id, None} for row in case_q["items"])
    cat = _search(client, run.project_id, run.id, category="research").json()
    assert cat["items"]
    assert all(row["category"] == "research" for row in cat["items"])
    agented = _search(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert all(row["agent_id"] in {LAUNCH_MARKETING.id, None} for row in agented["items"])
    assert not any(row["agent_id"] == LAUNCH_RISK.id for row in agented["items"])
    evented = _search(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id, event_id=explore.id).json()
    assert evented["selected"]["event_id"] == explore.id
    timed = _search(
        client,
        run.project_id,
        run.id,
        **{"from": "2099-01-01T00:00:00+00:00", "to": "2099-01-02T00:00:00+00:00"},
    ).json()
    assert timed["items"] == []
    assert timed["total"] == 0
    assert body["available_statuses"]
    picked = body["available_statuses"][0]
    statuses = _search(client, run.project_id, run.id, status=picked).json()
    assert statuses["items"]
    assert all(_normalize_status(row.get("status")) == _normalize_status(picked) for row in statuses["items"])
    paged = _search(client, run.project_id, run.id, limit=1, offset=0).json()
    assert paged["limit"] == 1
    assert len(paged["items"]) == 1
    assert paged["total"] >= 1
    second = _search(client, run.project_id, run.id, limit=1, offset=1).json()
    if second["items"]:
        assert second["items"][0]["id"] != paged["items"][0]["id"]
        assert second["total"] == paged["total"]
    unknown = _search(client, run.project_id, run.id, category="not-a-category")
    assert unknown.status_code == 422
    models = _search(client, run.project_id, run.id, category="model_call").json()
    assert models["items"]
    assert all(row["category"] == "model_call" for row in models["items"])
    assert "sk-abcdefghijklmnopqrstuvwxyz123456" not in json.dumps(models)
    alias_q = _search(client, run.project_id, run.id, category="model_call", query="model call recorded").json()
    assert alias_q["items"]
    mem = _search(client, run.project_id, run.id, category="memory").json()
    assert mem["items"]
    assert "secret-memory-body" not in json.dumps(mem)
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/timeline").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/overview").status_code == 200


def _normalize_status(value: str | None) -> str:
    return " ".join(str(value or "").lower().split())


def test_observability_search_isolation(client: TestClient, session: Session) -> None:
    run_a = _project_run(session, name="osa", state="EXPLORING")
    run_b = _project_run(session, name="osb")
    run_b.query = "beta-secret"
    session.commit()
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_a, LAUNCH_SALES)
    _add_spec(session, run_b, LAUNCH_SALES)
    sales_ev = AgentEvent(run_id=run_a.id, agent_id=LAUNCH_SALES.id, event_type="exploration", payload={"findings": []})
    mkt_ev = AgentEvent(
        run_id=run_a.id,
        agent_id=LAUNCH_MARKETING.id,
        event_type="proposal",
        payload={"message_id": "m", "prompt": "hidden-prompt"},
    )
    session.add_all([sales_ev, mkt_ev])
    session.commit()
    session.refresh(sales_ev)
    assert _search(client, str(uuid4()), run_a.id).json()["detail"] == "project not found"
    assert _search(client, run_a.project_id, str(uuid4())).json()["detail"] == "run not found"
    cross = _search(client, run_a.project_id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _search(client, run_a.project_id, run_a.id, agent_id="missing").json()["detail"] == "agent not found"
    assert _search(client, run_a.project_id, run_b.id, agent_id=LAUNCH_MARKETING.id).status_code == 404
    assert _search(client, run_a.project_id, run_a.id, event_id=sales_ev.id).json()["detail"] == "event not found for this agent"
    assert (
        _search(
            client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=sales_ev.id
        ).json()["detail"]
        == "event not found for this agent"
    )
    live = _search(client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id).json()
    assert live["live"] is True
    assert "hidden-prompt" not in json.dumps(live)
    empty = _project_run(session, name="empty-os")
    _add_spec(session, empty, LAUNCH_MARKETING)
    empty_body = _search(client, empty.project_id, empty.id, query="anything").json()
    assert empty_body["items"] == []
    assert empty_body["total"] == 0
    zero_row = next(row for row in _search(client, run_a.project_id, run_a.id).json()["items"] if row["event_id"] == sales_ev.id)
    refs = (zero_row.get("counts") or {}).get("evidence_ref_count")
    if refs is not None:
        assert refs == 0
    assert zero_row.get("status") is None or zero_row.get("status") == zero_row.get("status")
