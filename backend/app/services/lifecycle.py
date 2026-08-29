"""Atomic run state updates — state_version increments with optimistic concurrency."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import Run
from app.services.events import emit
from app.services.state_machine import IllegalTransition, RunState, transition


class StaleRunVersion(RuntimeError):
    """Retry is idempotent: reload the run and apply the same intent again."""


def apply_transition(
    db: Session,
    run: Run,
    target: RunState,
    *,
    stage: str,
    extra: dict[str, object] | None = None,
) -> Run:
    expected = run.state_version
    current = RunState(run.state)
    try:
        new_state = transition(current, target)
    except IllegalTransition:
        raise
    if new_state == current and current.value == run.state:
        emit(db, run, stage, extra)
        return run
    count = (
        db.query(Run)
        .filter(Run.id == run.id, Run.state_version == expected)
        .update(
            {"state": new_state.value, "state_version": expected + 1},
            synchronize_session=False,
        )
    )
    if count != 1:
        raise StaleRunVersion(f"run {run.id} state_version {expected} is stale")
    db.refresh(run)
    emit(db, run, stage, extra)
    return run
