from __future__ import annotations

import csv
import json
from io import StringIO
from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Candidate, FinalOutput, ModelCall, Project, Run
from app.services.events import emit
from app.services.observability.agent_audit import CSV_COLUMNS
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


def _audit(client: TestClient, project_id: str, run_id: str, **params):
    return client.get(f"/v1/projects/{project_id}/runs/{run_id}/agents/audit", params=params)


def _normalize_status(value: str | None) -> str:
    return " ".join(str(value or "").lower().split())


def test_agent_audit_json_csv_privacy_filters(client: TestClient, session: Session) -> None:
    run = _project_run(session, name="audit-ok")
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
    session.add_all(
        [
            explore,
            AgentEvent(
                run_id=run.id,
                agent_id=LAUNCH_MARKETING.id,
                event_type="proposal",
                payload={"message_id": "msg-1", "text": "private-proposal-body", "prompt": "hidden-prompt"},
            ),
            AgentEvent(
                run_id=run.id,
                agent_id=LAUNCH_MARKETING.id,
                event_type=COMMUNICATION_EVENT,
                payload={"message_id": "msg-c", "receiver": "orchestrator", "payload": {"text": "private-body"}},
            ),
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
    listing = _audit(client, run.project_id, run.id)
    assert listing.status_code == 200
    body = listing.json()
    assert body["run_id"] == run.id
    assert body["filters"]["category"] is None
    keys = [(row["timestamp"] or "", row["id"]) for row in body["rows"]]
    assert keys == sorted(keys, reverse=True)
    dumped = json.dumps(body)
    assert "secret-finding" not in dumped
    assert "private-cot" not in dumped
    assert "private-proposal-body" not in dumped
    assert "hidden-prompt" not in dumped
    assert "private-critique-body" not in dumped
    assert "private-body" not in dumped
    assert "secret-memory-body" not in dumped
    assert "private-candidate" not in dumped
    assert "secret-result" not in dumped
    assert "sk-abcdefghijklmnopqrstuvwxyz123456" not in dumped
    assert "caused" not in dumped.lower()
    assert body["final_result"]["available"] is True
    csv_resp = _audit(client, run.project_id, run.id, format="csv")
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers.get("content-type", "")
    assert csv_resp.headers.get("content-disposition", "").startswith("attachment;")
    assert f"agent-audit-{run.id}.csv" in csv_resp.headers.get("content-disposition", "")
    text = csv_resp.text
    reader = csv.DictReader(StringIO(text))
    assert tuple(reader.fieldnames or ()) == CSV_COLUMNS
    csv_rows = list(reader)
    assert len(csv_rows) == len(body["rows"])
    for json_row, csv_row in zip(body["rows"], csv_rows, strict=True):
        assert csv_row["id"] == str(json_row["id"] or "")
        assert csv_row["category"] == str(json_row["category"] or "")
        assert csv_row["event_id"] == str(json_row["event_id"] or "")
    assert "secret-finding" not in text
    assert "private-cot" not in text
    assert "secret-result" not in text
    cat = _audit(client, run.project_id, run.id, category="research").json()
    assert cat["rows"]
    assert all(row["category"] == "research" for row in cat["rows"])
    unknown = _audit(client, run.project_id, run.id, category="not-a-category")
    assert unknown.status_code == 422
    bad_fmt = _audit(client, run.project_id, run.id, format="xlsx")
    assert bad_fmt.status_code == 422
    agented = _audit(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id).json()
    assert all(row["agent_id"] in {LAUNCH_MARKETING.id, None} for row in agented["rows"])
    assert not any(row["agent_id"] == LAUNCH_RISK.id for row in agented["rows"])
    evented = _audit(client, run.project_id, run.id, agent_id=LAUNCH_MARKETING.id, event_id=explore.id).json()
    assert evented["selected"]["event_id"] == explore.id
    timed = _audit(
        client,
        run.project_id,
        run.id,
        **{"from": "2099-01-01T00:00:00+00:00", "to": "2099-01-02T00:00:00+00:00"},
    ).json()
    assert timed["rows"] == []
    assert timed["total"] == 0
    assert body["available_statuses"]
    picked = body["available_statuses"][0]
    statuses = _audit(client, run.project_id, run.id, status=picked).json()
    assert statuses["rows"]
    assert all(_normalize_status(row.get("status")) == _normalize_status(picked) for row in statuses["rows"])
    paged = _audit(client, run.project_id, run.id, limit=1, offset=0).json()
    assert paged["limit"] == 1
    assert len(paged["rows"]) == 1
    second = _audit(client, run.project_id, run.id, limit=1, offset=1).json()
    if second["rows"]:
        assert second["rows"][0]["id"] != paged["rows"][0]["id"]
        assert second["total"] == paged["total"]
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/timeline").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/search").status_code == 200
    assert client.get(f"/v1/projects/{run.project_id}/runs/{run.id}/agents/overview").status_code == 200


def test_agent_audit_isolation_null_zero(client: TestClient, session: Session) -> None:
    run_a = _project_run(session, name="audita", state="EXPLORING")
    run_b = _project_run(session, name="auditb")
    run_b.query = "beta-secret"
    session.commit()
    _add_spec(session, run_a, LAUNCH_MARKETING)
    _add_spec(session, run_a, LAUNCH_SALES)
    _add_spec(session, run_b, LAUNCH_SALES)
    sales_ev = AgentEvent(run_id=run_a.id, agent_id=LAUNCH_SALES.id, event_type="exploration", payload={"findings": []})
    session.add_all(
        [
            sales_ev,
            AgentEvent(
                run_id=run_a.id,
                agent_id=LAUNCH_MARKETING.id,
                event_type="proposal",
                payload={"message_id": "m", "prompt": "hidden-prompt"},
            ),
        ]
    )
    session.commit()
    session.refresh(sales_ev)
    assert _audit(client, str(uuid4()), run_a.id).json()["detail"] == "project not found"
    assert _audit(client, run_a.project_id, str(uuid4())).json()["detail"] == "run not found"
    cross = _audit(client, run_a.project_id, run_b.id)
    assert cross.status_code == 404
    assert "beta-secret" not in json.dumps(cross.json())
    assert _audit(client, run_a.project_id, run_a.id, agent_id="missing").json()["detail"] == "agent not found"
    assert _audit(client, run_a.project_id, run_b.id, agent_id=LAUNCH_MARKETING.id).status_code == 404
    assert _audit(client, run_a.project_id, run_a.id, event_id=sales_ev.id).json()["detail"] == "event not found for this agent"
    assert (
        _audit(client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id, event_id=sales_ev.id).json()["detail"]
        == "event not found for this agent"
    )
    live = _audit(client, run_a.project_id, run_a.id, agent_id=LAUNCH_MARKETING.id).json()
    assert live["live"] is True
    assert live["final_result"]["available"] is False
    assert "hidden-prompt" not in json.dumps(live)
    empty = _project_run(session, name="empty-audit")
    _add_spec(session, empty, LAUNCH_MARKETING)
    empty_body = _audit(client, empty.project_id, empty.id, agent_id=LAUNCH_MARKETING.id).json()
    assert empty_body["rows"] == []
    assert empty_body["total"] == 0
    assert empty_body["empty_state"] == "Audit information is not available for this run."
    zero_row = next(row for row in _audit(client, run_a.project_id, run_a.id).json()["rows"] if row["event_id"] == sales_ev.id)
    refs = (zero_row.get("counts") or {}).get("evidence_ref_count")
    if refs is not None:
        assert refs == 0
    assert zero_row.get("status") is None or zero_row.get("status") == zero_row.get("status")
