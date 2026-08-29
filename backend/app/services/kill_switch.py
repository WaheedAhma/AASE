"""Operator kill switch — halt in-flight runs and block new ones. Master doc §23."""

from __future__ import annotations

import threading
from typing import Any

from sqlalchemy.orm import Session

from app.models import OperatorAudit, Run
from app.services.lifecycle import apply_transition
from app.services.state_machine import RunState, can_transition
from app.services.telemetry import record_log, record_reliability

_lock = threading.Lock()
_engaged = False
_reason = ""

_VALKEY_KEY = "aase:kill_switch"


def _valkey() -> Any | None:
    try:
        from valkey import Valkey

        from app.config import settings

        client = Valkey.from_url(
            settings.valkey_url,
            decode_responses=True,
            socket_connect_timeout=0.2,
            socket_timeout=0.2,
        )
        client.ping()
        return client
    except Exception:
        return None


def is_engaged() -> bool:
    client = _valkey()
    if client is not None:
        try:
            return bool(client.get(_VALKEY_KEY) == "1")
        except Exception:
            pass
    with _lock:
        return _engaged


def reason() -> str:
    with _lock:
        return _reason


def engage(db: Session, *, actor: str, why: str) -> dict[str, Any]:
    global _engaged, _reason
    with _lock:
        _engaged = True
        _reason = why
    client = _valkey()
    if client is not None:
        try:
            client.set(_VALKEY_KEY, "1")
        except Exception:
            pass
    halted = _halt_inflight(db, why)
    db.add(
        OperatorAudit(
            action="kill_switch_on",
            actor=actor,
            detail={"reason": why, "halted": halted},
        )
    )
    db.flush()
    record_reliability("kill_switch")
    record_log(run_id=None, message="kill switch engaged", extra={"actor": actor})
    return {"engaged": True, "reason": why, "halted_run_ids": halted}


def disengage(db: Session, *, actor: str) -> dict[str, Any]:
    global _engaged, _reason
    with _lock:
        _engaged = False
        _reason = ""
    client = _valkey()
    if client is not None:
        try:
            client.delete(_VALKEY_KEY)
        except Exception:
            pass
    db.add(OperatorAudit(action="kill_switch_off", actor=actor, detail={}))
    db.flush()
    record_log(run_id=None, message="kill switch cleared", extra={"actor": actor})
    return {"engaged": False}


def reset_for_tests() -> None:
    global _engaged, _reason
    with _lock:
        _engaged = False
        _reason = ""
    client = _valkey()
    if client is not None:
        try:
            client.delete(_VALKEY_KEY)
        except Exception:
            pass


def _halt_inflight(db: Session, why: str) -> list[str]:
    halted: list[str] = []
    for run in db.query(Run).all():
        current = RunState(run.state)
        if current in {
            RunState.CANCELLED,
            RunState.FAILED,
            RunState.SYNTHESIZING,
            RunState.DEGRADED_COMPLETE,
        }:
            continue
        if can_transition(current, RunState.CANCEL_REQUESTED):
            apply_transition(db, run, RunState.CANCEL_REQUESTED, stage="kill_switch")
            apply_transition(db, run, RunState.CANCELLED, stage="cancelled")
        elif can_transition(current, RunState.CANCELLED):
            apply_transition(db, run, RunState.CANCELLED, stage="cancelled")
        db.refresh(run)
        run.cancel_reason = f"kill_switch:{why}"
        halted.append(run.id)
    db.flush()
    return halted


def status() -> dict[str, Any]:
    return {"engaged": is_engaged(), "reason": reason()}
