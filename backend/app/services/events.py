from __future__ import annotations

from collections import defaultdict
from threading import Lock
from typing import Any

from sqlalchemy.orm import Session

from app.models import Run, RunEvent

_subscribers: dict[str, list[list[dict[str, Any]]]] = defaultdict(list)
_lock = Lock()


def emit(db: Session, run: Run, stage: str, extra: dict[str, Any] | None = None) -> RunEvent:
    event = RunEvent(
        run_id=run.id,
        state=run.state,
        state_version=run.state_version,
        stage=stage,
        payload=extra or {},
    )
    db.add(event)
    payload = {
        "run_id": run.id,
        "state": run.state,
        "state_version": run.state_version,
        "stage": stage,
        "running_spend_usd": run.running_spend_usd,
        **(extra or {}),
    }
    try:
        from app.services.progress import run_progress

        payload.update(run_progress(db, run))
    except Exception:
        pass
    with _lock:
        for mailbox in _subscribers[run.id]:
            mailbox.append(payload)
    return event


def subscribe(run_id: str) -> list[dict[str, Any]]:
    mailbox: list[dict[str, Any]] = []
    with _lock:
        _subscribers[run_id].append(mailbox)
    return mailbox


def unsubscribe(run_id: str, mailbox: list[dict[str, Any]]) -> None:
    with _lock:
        boxes = _subscribers.get(run_id, [])
        if mailbox in boxes:
            boxes.remove(mailbox)
