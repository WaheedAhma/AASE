"""Run worker: real research/trust-gate/evidence while state is RESEARCHING."""

from __future__ import annotations

import threading
import time
from typing import Any, cast

from sqlalchemy.orm import Session

from app import db as dbmod
from app.models import Run
from app.schemas.contracts import ProblemSpec
from app.services.decision import run_exploring_decision, run_verifying_decision
from app.services.events import emit
from app.services.kill_switch import is_engaged
from app.services.leases import acquire_lease, release_lease
from app.services.lifecycle import StaleRunVersion, apply_transition
from app.services.research.stage import run_research_stage
from app.services.retrieval import index_trusted_chunks
from app.services.simulation import persist_scores, run_replay
from app.services.society.runtime import run_exploring, run_forming_society
from app.services.state_machine import TERMINAL, RunState, can_transition, next_main_state
from app.services.telemetry import record_active_agents, record_stage, span
from app.services.trust_gate import run_trust_gate


def _spec_for(run: Run) -> ProblemSpec:
    if run.problem_spec is None:
        mode = cast(
            Any,
            (
                run.mode
                if run.mode in {"predict", "solve", "strategy", "risk", "research", "combined"}
                else "combined"
            ),
        )
        return ProblemSpec(objective=run.query, mode=mode, domain="product_launch")
    return ProblemSpec.model_validate(run.problem_spec.payload)


def _run_researching(db: Session, run: Run) -> None:
    spec = _spec_for(run)
    run_research_stage(db, run, spec)
    db.flush()
    run_trust_gate(db, run)
    db.flush()
    index_trusted_chunks(db, run)
    db.flush()


def advance_run(run_id: str, owner: str = "pipeline-worker") -> None:
    if not acquire_lease(run_id, owner):
        return
    db = dbmod.SessionLocal()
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
            if is_engaged() and current not in TERMINAL and current != RunState.CANCEL_REQUESTED:
                run.cancel_reason = run.cancel_reason or "kill_switch"
                if can_transition(current, RunState.CANCEL_REQUESTED):
                    apply_transition(db, run, RunState.CANCEL_REQUESTED, stage="kill_switch")
                    db.commit()
                    continue
                if can_transition(current, RunState.CANCELLED):
                    apply_transition(db, run, RunState.CANCELLED, stage="cancelled")
                    db.commit()
                break
            if current in TERMINAL:
                break
            if current == RunState.CANCEL_REQUESTED:
                apply_transition(db, run, RunState.CANCELLED, stage="cancelled")
                db.commit()
                break
            if current == RunState.RESEARCHING:
                try:
                    started = time.perf_counter()
                    with span("research"):
                        _run_researching(db, run)
                    record_stage("research", time.perf_counter() - started)
                    db.commit()
                except Exception as exc:
                    db.rollback()
                    run = db.get(Run, run_id)
                    if run is None:
                        return
                    emit(db, run, "research_failed", {"error": type(exc).__name__})
                    apply_transition(db, run, RunState.FAILED, stage="failed")
                    db.commit()
                    break
                run = db.get(Run, run_id)
                if run is None:
                    return
                if RunState(run.state) != RunState.RESEARCHING:
                    continue
                try:
                    apply_transition(db, run, RunState.FORMING_SOCIETY, stage="forming_society")
                    db.commit()
                except StaleRunVersion:
                    db.rollback()
                continue
            if current == RunState.FORMING_SOCIETY:
                try:
                    spec = _spec_for(run)
                    run_forming_society(db, run, spec)
                    record_active_agents(run.id, len(run.agent_specs or []))
                    db.commit()
                except Exception as exc:
                    db.rollback()
                    run = db.get(Run, run_id)
                    if run is None:
                        return
                    emit(db, run, "society_failed", {"error": type(exc).__name__})
                    apply_transition(db, run, RunState.FAILED, stage="failed")
                    db.commit()
                    break
                run = db.get(Run, run_id)
                if run is None:
                    return
                if RunState(run.state) != RunState.FORMING_SOCIETY:
                    continue
                try:
                    apply_transition(db, run, RunState.EXPLORING, stage="exploring")
                    db.commit()
                except StaleRunVersion:
                    db.rollback()
                continue
            if current == RunState.EXPLORING:
                try:
                    spec = _spec_for(run)
                    run_exploring(db, run)
                    run_exploring_decision(db, run, spec)
                    db.commit()
                except Exception as exc:
                    db.rollback()
                    run = db.get(Run, run_id)
                    if run is None:
                        return
                    emit(
                        db,
                        run,
                        "explore_failed",
                        {"error": type(exc).__name__, "detail": str(exc)[:500]},
                    )
                    apply_transition(db, run, RunState.FAILED, stage="failed")
                    db.commit()
                    break
                run = db.get(Run, run_id)
                if run is None:
                    return
                if RunState(run.state) != RunState.EXPLORING:
                    continue
                try:
                    apply_transition(db, run, RunState.VERIFYING, stage="verifying")
                    db.commit()
                except StaleRunVersion:
                    db.rollback()
                continue
            if current == RunState.VERIFYING:
                try:
                    run_verifying_decision(db, run)
                    db.commit()
                except Exception as exc:
                    db.rollback()
                    run = db.get(Run, run_id)
                    if run is None:
                        return
                    emit(db, run, "verify_failed", {"error": type(exc).__name__})
                    apply_transition(db, run, RunState.FAILED, stage="failed")
                    db.commit()
                    break
                run = db.get(Run, run_id)
                if run is None:
                    return
                if RunState(run.state) != RunState.VERIFYING:
                    continue
            if current == RunState.REPLAYING:
                try:
                    spec = _spec_for(run)
                    result = run_replay(db, run)
                    persist_scores(db, run, spec)
                    db.commit()
                except Exception as exc:
                    db.rollback()
                    run = db.get(Run, run_id)
                    if run is None:
                        return
                    emit(db, run, "replay_failed", {"error": type(exc).__name__})
                    apply_transition(db, run, RunState.FAILED, stage="failed")
                    db.commit()
                    break
                run = db.get(Run, run_id)
                if run is None:
                    return
                if RunState(run.state) != RunState.REPLAYING:
                    continue
                target = (
                    RunState.SYNTHESIZING if result.get("stable") else RunState.DEGRADED_COMPLETE
                )
                stage = "synthesizing" if target == RunState.SYNTHESIZING else "degraded_complete"
                try:
                    apply_transition(db, run, target, stage=stage)
                    db.commit()
                except StaleRunVersion:
                    db.rollback()
                continue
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
    except Exception:
        try:
            db.rollback()
        except Exception:
            pass
    finally:
        db.close()
        release_lease(run_id, owner)


def start_pipeline(run_id: str) -> None:
    from app import config as configmod

    if configmod.settings.aase_pipeline_sync:
        advance_run(run_id)
        return
    thread = threading.Thread(target=advance_run, args=(run_id,), daemon=True)
    thread.start()
