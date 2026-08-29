"""Single-lease-per-run enforcement. Valkey when available; process memory otherwise."""

from __future__ import annotations

import time
from threading import Lock
from typing import Any, Protocol

from app.config import settings

_memory: dict[str, tuple[str, float]] = {}
_lock = Lock()
_LEASE_TTL = 120.0


class _ValkeyLike(Protocol):
    def set(self, name: str, value: str, nx: bool = False, ex: int | None = None) -> Any: ...
    def get(self, name: str) -> Any: ...
    def delete(self, name: str) -> Any: ...
    def ping(self) -> Any: ...


def _try_valkey() -> _ValkeyLike | None:
    try:
        from valkey import Valkey

        client = Valkey.from_url(settings.valkey_url, decode_responses=True)
        client.ping()
        return client  # type: ignore[return-value]
    except Exception:
        return None


_valkey: _ValkeyLike | None = None


def acquire_lease(run_id: str, owner: str, ttl: float = _LEASE_TTL) -> bool:
    global _valkey
    if _valkey is None:
        _valkey = _try_valkey()
    if _valkey is not None:
        key = f"aase:lease:{run_id}"
        ok = _valkey.set(key, owner, nx=True, ex=int(ttl))
        if ok:
            return True
        return bool(_valkey.get(key) == owner)
    now = time.time()
    with _lock:
        existing = _memory.get(run_id)
        if existing is None or existing[1] < now or existing[0] == owner:
            _memory[run_id] = (owner, now + ttl)
            return True
        return False


def release_lease(run_id: str, owner: str) -> None:
    global _valkey
    if _valkey is not None:
        key = f"aase:lease:{run_id}"
        current = _valkey.get(key)
        if current == owner:
            _valkey.delete(key)
        return
    with _lock:
        existing = _memory.get(run_id)
        if existing and existing[0] == owner:
            _memory.pop(run_id, None)
