"""Per-host fetch throttle (Valkey when available, in-memory fallback)."""

from __future__ import annotations

import time
from threading import Lock

from app.config import settings

_last: dict[str, float] = {}
_lock = Lock()


def wait_for_host(host: str) -> None:
    interval = settings.aase_fetch_min_interval_seconds
    if interval <= 0:
        return
    key = host.lower()
    with _lock:
        now = time.monotonic()
        due = _last.get(key, 0.0) + interval
        delay = max(0.0, due - now)
        _last[key] = now + delay
    if delay:
        time.sleep(delay)
