"""Live run progress counters for SSE and GET /progress."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentSpecRow, EvidenceSource, Run, SimulationBranch


def run_progress(db: Session, run: Run) -> dict[str, Any]:
    expected = 2 if run.profile == "fast" else 3
    built = db.query(SimulationBranch).filter(SimulationBranch.run_id == run.id).count()
    return {
        "agent_count": db.query(AgentSpecRow).filter(AgentSpecRow.run_id == run.id).count(),
        "evidence_count": db.query(EvidenceSource).filter(EvidenceSource.run_id == run.id).count(),
        "branch_progress": {"built": built, "expected": expected},
    }
