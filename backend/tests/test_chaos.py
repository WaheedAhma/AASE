import pytest
from app.models import Run
from app.schemas.contracts import AgentSpec, ProblemSpec
from app.services.decision.verify import verify_one
from app.services.degradation import evidence_limitation
from app.services.gateway import ModelGateway
from app.services.leases import restore_ephemeral_from_checkpoint
from app.services.research.search import SearchTool, SearchUnavailable
from app.services.research.stage import run_research_stage
from app.services.society.judges import remaining_judge_ok
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _judge(i: int, family: str) -> AgentSpec:
    return AgentSpec(
        id=f"j-{i}",
        role="judge",
        objective="score",
        viewpoint="blind",
        expertise=["rubric"],
        allowed_tools=[],
        evidence_filters={},
        incentives=[],
        forbidden_behaviors=[],
        memory_scope="private",
        model_tier="standard",
        model_family=family,
        max_calls=10,
    )


@pytest.mark.chaos
def test_web_search_unavailable_uses_project_sources(
    client: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    project_id = client.post("/v1/projects", json={"name": "chaos-search"}).json()["id"]
    run_id = client.post(
        "/v1/runs",
        json={"project_id": project_id, "query": "launch?", "profile": "fast"},
    ).json()["id"]
    run = session.get(Run, run_id)
    assert run is not None

    def boom(self: SearchTool, query: str, *, limit: int | None = None) -> list[object]:
        raise SearchUnavailable("timeout")

    monkeypatch.setattr(SearchTool, "search", boom)
    monkeypatch.setattr("app.services.research.stage.settings.aase_live_research", True)
    spec = ProblemSpec(objective=run.query, mode="combined", domain="product_launch")
    result = run_research_stage(session, run, spec)
    assert "web_search_unavailable" in result["limitations"]
    session.flush()
    from app.models import AgentEvent

    events = (
        session.query(AgentEvent)
        .filter(AgentEvent.run_id == run.id, AgentEvent.event_type == "degradation")
        .all()
    )
    assert events


@pytest.mark.chaos
def test_expert_model_fallback_records_degraded_tier(monkeypatch: pytest.MonkeyPatch) -> None:
    import httpx

    def fake_post(self: ModelGateway, alias: str, payload: dict[str, object]) -> dict[str, object]:
        if "expert" in alias:
            raise httpx.ConnectError("expert down")
        return {
            "choices": [{"message": {"content": "ok"}}],
            "usage": {"prompt_tokens": 3, "completion_tokens": 1},
        }

    monkeypatch.setattr(ModelGateway, "_post", fake_post)
    monkeypatch.setattr(
        "app.services.gateway.ModelGateway.alias_for",
        lambda self, tier: f"aase-{tier}",
    )
    gw = ModelGateway(db=None)
    body = gw.complete(tier="expert", messages=[{"role": "user", "content": "hi"}])
    assert body["aase_degraded_model_tier"] in {"standard", "micro"}
    assert body["aase_fallback_from"] == "expert"


@pytest.mark.chaos
def test_judge_quorum_verifier_unknown_valkey_restore(session: Session, client: TestClient) -> None:
    panel = [_judge(1, "a"), _judge(2, "b"), _judge(3, "a")]
    assert remaining_judge_ok(panel, {"j-1"}) is True
    assert remaining_judge_ok(panel, {"j-1", "j-2"}) is False
    project_id = client.post("/v1/projects", json={"name": "oasis"}).json()["id"]
    run_id = client.post(
        "/v1/runs",
        json={"project_id": project_id, "query": "replay?", "profile": "fast"},
    ).json()["id"]
    run = session.get(Run, run_id)
    assert run is not None
    check = verify_one(session, run, {"claim": "TAM is 12B EUR"}, force_split=True)
    assert check.status == "unknown"
    assert check.resolution_method == "unresolved"
    restore_ephemeral_from_checkpoint(run_id, "pipeline-worker")
    evidence_limitation(session, run, "valkey_restart_restored")
    session.commit()
