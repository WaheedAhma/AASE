from __future__ import annotations

from collections import defaultdict
from threading import Lock
from typing import Any

from sqlalchemy.orm import Session

from app.models import Run, RunEvent

_subscribers: dict[str, list[list[dict[str, Any]]]] = defaultdict(list)
_lock = Lock()


def _redact(value: Any) -> Any:
    from app.services.trust_gate.patterns import redact_secrets

    if isinstance(value, str):
        return redact_secrets(value)
    if isinstance(value, dict):
        return {str(key): _redact(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_redact(item) for item in value]
    return value


def emit(db: Session, run: Run, stage: str, extra: dict[str, Any] | None = None) -> RunEvent:
    extra_payload: dict[str, Any]
    redacted = _redact(extra or {})
    extra_payload = redacted if isinstance(redacted, dict) else {}
    event = RunEvent(
        run_id=run.id,
        state=run.state,
        state_version=run.state_version,
        stage=stage,
        payload=extra_payload,
    )
    db.add(event)
    payload = {
        "event_id": event.id,
        "run_id": run.id,
        "state": run.state,
        "state_version": run.state_version,
        "stage": stage,
        "running_spend_usd": run.running_spend_usd,
        **extra_payload,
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
