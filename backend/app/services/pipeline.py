"""Stub pipeline so runs progress through the state machine (Phase 1 skeleton)."""

from __future__ import annotations

import threading
import time

from app.db import SessionLocal
from app.models import Run
from app.services.leases import acquire_lease, release_lease
from app.services.lifecycle import StaleRunVersion, apply_transition
from app.services.state_machine import TERMINAL, RunState, next_main_state


def advance_run(run_id: str, owner: str = "pipeline-worker") -> None:
    if not acquire_lease(run_id, owner):
        return
    db = SessionLocal()
    try:
        run = db.get(Run, run_id)
        if run is None:
            return
        apply_transition(db, run, RunState(run.state), stage="created")
        db.commit()
        while True:
            run = db.get(Run, run_id)
            if run is None:
                return
            current = RunState(run.state)
            if current in TERMINAL:
                break
            if current == RunState.CANCEL_REQUESTED:
                apply_transition(db, run, RunState.CANCELLED, stage="cancelled")
                db.commit()
                break
            nxt = next_main_state(current)
            if nxt is None:
                break
            time.sleep(0.12)
            run = db.get(Run, run_id)
            if run is None:
                return
            if RunState(run.state) != current:
                continue
            try:
                apply_transition(db, run, nxt, stage=nxt.value.lower())
                db.commit()
            except StaleRunVersion:
                db.rollback()
                continue
    finally:
        db.close()
        release_lease(run_id, owner)


def start_pipeline(run_id: str) -> None:
    thread = threading.Thread(target=advance_run, args=(run_id,), daemon=True)
    thread.start()
