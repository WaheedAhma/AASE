from __future__ import annotations

from app.models import BranchEvent, ProblemSpecRow, Project, Run, SimulationBranch
from app.schemas.contracts import ProblemSpec
from app.services.simulation.branches import construct_branches
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _spec() -> ProblemSpec:
    return ProblemSpec(
        objective="maximize 24-month risk-adjusted adoption of Product X in Germany",
        mode="combined",
        domain="product_launch",
        geography=["Germany"],
        constraints=["budget <= 2M EUR"],
        requested_profile="standard",
    )


def _run(session: Session) -> tuple[Run, ProblemSpec]:
    spec = _spec()
    project = Project(name="sim-branches")
    session.add(project)
    session.flush()
    run = Run(
        project_id=project.id,
        query="Should we launch Product X in Germany this year?",
        mode="combined",
        profile="standard",
        state="REPLAYING",
        random_seed="seed-branches",
    )
    session.add(run)
    session.flush()
    session.add(ProblemSpecRow(run_id=run.id, payload=spec.model_dump()))
    session.commit()
    session.refresh(run)
    return run, spec


def test_standard_launch_builds_three_explicit_variable_branches(session: Session) -> None:
    run, spec = _run(session)
    rows = construct_branches(session, run, spec)
    session.commit()
    assert {row.name for row in rows} == {"Base", "Optimistic", "Adverse"}
    by_name = {row.name: row.world_state for row in rows}
    assert by_name["Base"]["demand_index"] == 1.0
    assert by_name["Adverse"]["demand_index"] == 0.85
    assert by_name["Adverse"]["cost_index"] == 1.2
    assert by_name["Adverse"]["regulator_delay_days"] == 180
    assert by_name["Adverse"]["competitor_enters_early"] is True
    assert by_name["Adverse"]["critical_dependency_failed"] is True
    assert by_name["Adverse"]["adoption_rate"] == 0.7
    assert by_name["Adverse"]["supply_constrained"] is True
    descriptions = " ".join(str(shock.get("description")) for shock in by_name["Adverse"]["shocks"])
    assert "demand −15%" in descriptions or "demand -15%" in descriptions
    assert "cost +20%" in descriptions
    assert "imagine" not in descriptions.lower()
    events = (
        session.query(BranchEvent)
        .join(SimulationBranch)
        .filter(SimulationBranch.run_id == run.id, BranchEvent.event_type == "constructed")
        .all()
    )
    assert len(events) == 3


def test_branches_endpoint_returns_world_state(client: TestClient, session: Session) -> None:
    run, spec = _run(session)
    construct_branches(session, run, spec)
    session.commit()
    payload = client.get(f"/v1/runs/{run.id}/branches").json()
    names = {row["name"] for row in payload["branches"]}
    assert names == {"Base", "Optimistic", "Adverse"}
    adverse = next(row for row in payload["branches"] if row["name"] == "Adverse")
    assert adverse["world_state"]["demand_index"] == 0.85
    assert payload["internal_consistency"]["explainer"].startswith("This measures agreement")
    assert "chance of success" not in payload["internal_consistency"]["explainer"]
    assert "success probability" not in str(payload).lower()
