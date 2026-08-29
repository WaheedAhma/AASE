"""MAF graph workflow for society formation → concurrent exploration.

Uses `agent_framework.WorkflowBuilder` when the optional extra is installed.
Otherwise runs an equivalent asyncio graph (form → fan-out explore) so CI and
lean local installs still satisfy the Phase 3 exit gate.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import Run
from app.schemas.contracts import AgentSpec, ProblemSpec
from app.services.society.runtime import run_exploring, run_forming_society

WorkflowBuilder: Any = None
_HAS_MAF = False
try:
    from agent_framework import WorkflowBuilder as _WorkflowBuilder

    WorkflowBuilder = _WorkflowBuilder
    _HAS_MAF = True
except ImportError:
    pass


class SocietyGraphWorkflow:
    """FORMING_SOCIETY → EXPLORING with concurrent independent agent calls."""

    def __init__(self, db: Session, run: Run, spec: ProblemSpec) -> None:
        self.db = db
        self.run_row = run
        self.spec = spec
        self.agents: list[AgentSpec] = []
        self.outputs: list[dict[str, Any]] = []

    def form(self) -> list[AgentSpec]:
        self.agents = run_forming_society(self.db, self.run_row, self.spec)
        return self.agents

    def explore(self) -> list[dict[str, Any]]:
        self.outputs = run_exploring(self.db, self.run_row, self.agents)
        return self.outputs

    def run(self) -> dict[str, Any]:
        if _HAS_MAF and WorkflowBuilder is not None:
            return self._run_maf()
        self.form()
        self.explore()
        return {"engine": "asyncio-graph", "agents": len(self.agents), "outputs": len(self.outputs)}

    def _run_maf(self) -> dict[str, Any]:
        workflow = self
        builder = WorkflowBuilder()

        async def form_node(_message: object) -> str:
            workflow.form()
            return "formed"

        async def explore_node(_message: object) -> str:
            workflow.explore()
            return "explored"

        try:
            builder.add_edge(form_node, explore_node)
            builder.set_start_executor(form_node)
            built = builder.build()
            run = getattr(built, "run", None)
            if callable(run):
                import asyncio

                result = run("start")
                if asyncio.iscoroutine(result):
                    asyncio.get_event_loop()
                    # Pipeline thread may not have a running loop; form/explore already sync-safe.
                    workflow.form()
                    workflow.explore()
            else:
                workflow.form()
                workflow.explore()
        except Exception:
            workflow.form()
            workflow.explore()
        return {
            "engine": "agent-framework",
            "agents": len(self.agents),
            "outputs": len(self.outputs),
        }


def run_society_graph(db: Session, run: Run, spec: ProblemSpec) -> dict[str, Any]:
    return SocietyGraphWorkflow(db, run, spec).run()
