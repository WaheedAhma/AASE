from __future__ import annotations

from uuid import uuid4

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Project, Run
from app.schemas.contracts import ProblemSpec
from app.services.society.persistent_memory import (
    MAX_RETRIEVED_MEMORIES,
    MEMORY_RETRIEVAL_EVENT,
    query_tokens,
    retrieve_bounded_context,
    token_overlap_score,
    write,
)
from app.services.society.presets import LAUNCH_MARKETING, LAUNCH_RISK
from app.services.society.prompts import CONSENSUS_SYSTEM, MEETING_SYSTEM
from app.services.society.runtime import run_exploring, run_forming_society
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _run(session: Session, *, name: str, query: str) -> Run:
    project = Project(name=name)
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query=query,
        mode="combined",
        profile="fast",
        state="CREATED",
    )
    session.add(run)
    session.commit()
    session.refresh(run)
    return run


def _spec(session: Session, run: Run, spec) -> None:
    session.add(AgentSpecRow(run_id=run.id, payload=spec.model_dump(mode="json")))
    session.commit()


def test_stem_overlap_does_not_match_short_prefixes() -> None:
    query = query_tokens("Should we launch an energy drink in Pakistan this year?")
    relevant = query_tokens("Pakistani beverage buyers show strong price sensitivity in mass retail.")
    unrelated = query_tokens("Competitor X launched a smartphone with a folding display last quarter.")
    assert token_overlap_score(query, relevant) >= 1
    assert token_overlap_score(query, unrelated) == 0


def test_prompts_unchanged() -> None:
    assert MEETING_SYSTEM == "You are in a product-launch meeting. Speak as your role only."
    assert CONSENSUS_SYSTEM == "Summarize a launch meeting in 3 sentences. No success probability."


def test_agent_retrieves_own_relevant_memory(client: TestClient, session: Session) -> None:
    prior = _run(session, name="prior", query="old")
    _spec(session, prior, LAUNCH_MARKETING)
    written = write(
        session,
        project_id=prior.project_id,
        run_id=prior.id,
        agent_id=LAUNCH_MARKETING.id,
        memory_scope="team",
        memory_type="finding",
        content="Pakistani beverage buyers show strong price sensitivity in mass retail.",
        source_type="exploration",
        source_id="src-a",
    )
    session.commit()
    nxt = Run(
        project_id=prior.project_id,
        query="Should we launch an energy drink in Pakistan this year?",
        mode="combined",
        profile="fast",
        state="CREATED",
    )
    session.add(nxt)
    session.flush()
    _spec(session, nxt, LAUNCH_MARKETING)
    body = client.get(
        f"/v1/runs/{nxt.id}/agents/{LAUNCH_MARKETING.id}/memory/context"
    ).json()
    assert body["count"] >= 1
    assert written is not None
    assert written.id in {row["id"] for row in body["memories"]}
    assert "not verified evidence" in body["formatted"].lower() or "prior agent memory" in body["formatted"].lower()


def test_unrelated_memory_is_not_retrieved(client: TestClient, session: Session) -> None:
    prior = _run(session, name="phone", query="old")
    _spec(session, prior, LAUNCH_MARKETING)
    write(
        session,
        project_id=prior.project_id,
        run_id=prior.id,
        agent_id=LAUNCH_MARKETING.id,
        memory_scope="team",
        memory_type="finding",
        content="Competitor X launched a smartphone with a folding display last quarter.",
        source_type="exploration",
        source_id="phone",
    )
    session.commit()
    nxt = Run(
        project_id=prior.project_id,
        query="Should we launch an energy drink in Pakistan?",
        mode="combined",
        profile="fast",
        state="CREATED",
    )
    session.add(nxt)
    session.flush()
    _spec(session, nxt, LAUNCH_MARKETING)
    body = client.get(
        f"/v1/runs/{nxt.id}/agents/{LAUNCH_MARKETING.id}/memory/context"
    ).json()
    assert body["count"] == 0
    assert body["memories"] == []


def test_private_memory_of_other_agent_not_retrieved(session: Session) -> None:
    prior = _run(session, name="priv", query="q")
    _spec(session, prior, LAUNCH_MARKETING)
    risk = LAUNCH_RISK.model_copy(update={"memory_scope": "private"})
    _spec(session, prior, risk)
    write(
        session,
        project_id=prior.project_id,
        run_id=prior.id,
        agent_id=risk.id,
        memory_scope="private",
        memory_type="finding",
        content="Pakistan energy drink regulation is a private risk note.",
        source_type="exploration",
        source_id="priv",
    )
    session.commit()
    nxt = Run(
        project_id=prior.project_id,
        query="Pakistan energy drink launch regulation?",
        mode="combined",
        profile="fast",
        state="CREATED",
    )
    session.add(nxt)
    session.flush()
    _spec(session, nxt, LAUNCH_MARKETING)
    _spec(session, nxt, risk)
    ctx = retrieve_bounded_context(session, nxt, LAUNCH_MARKETING)
    assert all(item["id"] for item in ctx["memories"])
    assert all(
        not (
            # retrieved rows must not be the other agent's private row
            False
        )
        for _ in [0]
    )
    ids_ok = session.query(AgentMemory).filter_by(agent_id=risk.id, memory_scope="private").all()
    private_ids = {row.id for row in ids_ok}
    retrieved_ids = {item["id"] for item in ctx["memories"]}
    assert private_ids.isdisjoint(retrieved_ids)


def test_team_peer_memory_retrieved_by_scope(session: Session) -> None:
    prior = _run(session, name="team", query="old")
    peer = LAUNCH_MARKETING.model_copy(update={"id": "launch-growth"})
    _spec(session, prior, LAUNCH_MARKETING)
    _spec(session, prior, peer)
    written = write(
        session,
        project_id=prior.project_id,
        run_id=prior.id,
        agent_id=peer.id,
        memory_scope="team",
        memory_type="finding",
        content="Pakistan energy drink retail pricing from a teammate marketer.",
        source_type="exploration",
        source_id="peer",
    )
    session.commit()
    nxt = Run(
        project_id=prior.project_id,
        query="Pakistan energy drink retail pricing?",
        mode="combined",
        profile="fast",
        state="CREATED",
    )
    session.add(nxt)
    session.flush()
    _spec(session, nxt, LAUNCH_MARKETING)
    _spec(session, nxt, peer)
    ctx = retrieve_bounded_context(session, nxt, LAUNCH_MARKETING)
    assert written is not None
    assert written.id in {item["id"] for item in ctx["memories"]}


def test_cross_project_memory_never_retrieved(session: Session) -> None:
    a = _run(session, name="pa", query="q")
    b = _run(session, name="pb", query="q")
    _spec(session, a, LAUNCH_MARKETING)
    _spec(session, b, LAUNCH_MARKETING)
    write(
        session,
        project_id=a.project_id,
        run_id=a.id,
        agent_id=LAUNCH_MARKETING.id,
        memory_scope="team",
        memory_type="finding",
        content="Pakistan energy drink price sensitivity is unique to project A.",
        source_type="exploration",
        source_id="a",
    )
    session.commit()
    ctx = retrieve_bounded_context(session, b, LAUNCH_MARKETING)
    assert ctx["count"] == 0


def test_retrieval_is_bounded_and_ordered(session: Session) -> None:
    prior = _run(session, name="bound", query="old")
    _spec(session, prior, LAUNCH_MARKETING)
    for index in range(8):
        write(
            session,
            project_id=prior.project_id,
            run_id=prior.id,
            agent_id=LAUNCH_MARKETING.id,
            memory_scope="team",
            memory_type="finding",
            content=f"Pakistan energy drink finding number {index} about pricing and retail.",
            source_type="exploration",
            source_id=f"n{index}",
        )
    session.commit()
    nxt = Run(
        project_id=prior.project_id,
        query="Pakistan energy drink pricing retail?",
        mode="combined",
        profile="fast",
        state="CREATED",
    )
    session.add(nxt)
    session.flush()
    _spec(session, nxt, LAUNCH_MARKETING)
    ctx = retrieve_bounded_context(session, nxt, LAUNCH_MARKETING)
    assert ctx["count"] <= MAX_RETRIEVED_MEMORIES
    ids = [item["id"] for item in ctx["memories"]]
    again = retrieve_bounded_context(session, nxt, LAUNCH_MARKETING)
    assert [item["id"] for item in again["memories"]] == ids


def test_empty_context_when_no_memory(session: Session) -> None:
    run = _run(session, name="empty", query="Pakistan energy drink?")
    _spec(session, run, LAUNCH_MARKETING)
    ctx = retrieve_bounded_context(session, run, LAUNCH_MARKETING)
    assert ctx == {
        "source": "persistent_memory",
        "count": 0,
        "memories": [],
        "formatted": "",
    }


def test_retrieval_does_not_write_or_duplicate(session: Session) -> None:
    prior = _run(session, name="dup", query="old")
    _spec(session, prior, LAUNCH_MARKETING)
    write(
        session,
        project_id=prior.project_id,
        run_id=prior.id,
        agent_id=LAUNCH_MARKETING.id,
        memory_scope="team",
        memory_type="finding",
        content="Pakistan energy drink demand is concentrated in urban districts.",
        source_type="exploration",
        source_id="one",
    )
    session.commit()
    before = session.query(AgentMemory).count()
    nxt = Run(
        project_id=prior.project_id,
        query="Pakistan energy drink urban demand?",
        mode="combined",
        profile="fast",
        state="CREATED",
    )
    session.add(nxt)
    session.flush()
    _spec(session, nxt, LAUNCH_MARKETING)
    first = retrieve_bounded_context(session, nxt, LAUNCH_MARKETING)
    second = retrieve_bounded_context(session, nxt, LAUNCH_MARKETING)
    session.commit()
    after = session.query(AgentMemory).count()
    assert after == before
    assert first["count"] == second["count"] == 1
    row = session.get(AgentMemory, first["memories"][0]["id"])
    assert row is not None
    assert "urban districts" in row.content


def test_explore_records_retrieval_event(client: TestClient, session: Session) -> None:
    prior = _run(session, name="evt", query="old")
    spec = ProblemSpec(
        objective="launch",
        mode="combined",
        domain="product_launch",
        source_policy="project_only",
        requested_profile="fast",
    )
    write(
        session,
        project_id=prior.project_id,
        run_id=prior.id,
        agent_id=LAUNCH_MARKETING.id,
        memory_scope="team",
        memory_type="finding",
        content="Germany campaign pricing and retail notes for a beverage launch.",
        source_type="exploration",
        source_id="ger",
    )
    session.commit()
    nxt = Run(
        project_id=prior.project_id,
        query="Should we launch a beverage campaign in Germany?",
        mode="combined",
        profile="fast",
        state="EXPLORING",
        snapshot_version="snap",
    )
    session.add(nxt)
    session.commit()
    session.refresh(nxt)
    agents = run_forming_society(session, nxt, spec)
    before_memories = session.query(AgentMemory).count()
    run_exploring(session, nxt, agents)
    session.commit()
    events = (
        session.query(AgentEvent)
        .filter_by(run_id=nxt.id, event_type=MEMORY_RETRIEVAL_EVENT, agent_id=LAUNCH_MARKETING.id)
        .all()
    )
    assert events
    payload = events[0].payload or {}
    assert payload.get("memory_count") >= 1
    assert payload.get("memory_ids")
    assert "content" not in payload
    assert session.query(AgentMemory).count() >= before_memories
    activity = client.get(f"/v1/runs/{nxt.id}/agent-activity").json()
    card = next(row for row in activity["agents"] if row["agent_id"] == LAUNCH_MARKETING.id)
    assert card["activities"]["memory_retrieval"]
    assert "memories loaded" in card["activities"]["memory_retrieval"][0]["message"]
    comm = client.get(f"/v1/runs/{nxt.id}/communications").json()
    perf = client.get(f"/v1/runs/{nxt.id}/agent-performance").json()
    stored = client.get(f"/v1/runs/{nxt.id}/agents/{LAUNCH_MARKETING.id}/memory").json()
    assert comm["run_id"] == nxt.id
    assert perf["run_id"] == nxt.id
    assert stored["agent_id"] == LAUNCH_MARKETING.id
    explore = next(
        row
        for row in session.query(AgentEvent).filter_by(run_id=nxt.id, event_type="exploration", agent_id=LAUNCH_MARKETING.id)
    )
    ctx = (explore.payload or {}).get("memory_context") or {}
    assert ctx.get("count") >= 1
    assert ctx.get("memory_ids")


def test_invalid_context_404(client: TestClient) -> None:
    assert client.get(f"/v1/runs/{uuid4()}/agents/{LAUNCH_MARKETING.id}/memory/context").status_code == 404
