"""Run state machine — master doc §4.2 / context.md §6.

Main path:
  CREATED → NORMALIZED → RESEARCHING → FORMING_SOCIETY → EXPLORING →
  VERIFYING → REPLAYING → SYNTHESIZING

Branches:
  CREATED → CANCEL_REQUESTED → CANCELLED
  NORMALIZED → CANCELLED
  EXPLORING → FAILED
  REPLAYING → DEGRADED_COMPLETE
"""

from __future__ import annotations

from enum import StrEnum


class RunState(StrEnum):
    CREATED = "CREATED"
    NORMALIZED = "NORMALIZED"
    RESEARCHING = "RESEARCHING"
    FORMING_SOCIETY = "FORMING_SOCIETY"
    EXPLORING = "EXPLORING"
    VERIFYING = "VERIFYING"
    REPLAYING = "REPLAYING"
    SYNTHESIZING = "SYNTHESIZING"
    CANCEL_REQUESTED = "CANCEL_REQUESTED"
    CANCELLED = "CANCELLED"
    FAILED = "FAILED"
    DEGRADED_COMPLETE = "DEGRADED_COMPLETE"


ALLOWED: dict[RunState, frozenset[RunState]] = {
    RunState.CREATED: frozenset({RunState.NORMALIZED, RunState.CANCEL_REQUESTED}),
    RunState.NORMALIZED: frozenset({RunState.RESEARCHING, RunState.CANCELLED}),
    RunState.RESEARCHING: frozenset(
        {RunState.FORMING_SOCIETY, RunState.CANCEL_REQUESTED, RunState.FAILED}
    ),
    RunState.FORMING_SOCIETY: frozenset(
        {RunState.EXPLORING, RunState.CANCEL_REQUESTED, RunState.FAILED}
    ),
    RunState.EXPLORING: frozenset({RunState.VERIFYING, RunState.FAILED, RunState.CANCEL_REQUESTED}),
    RunState.VERIFYING: frozenset({RunState.REPLAYING, RunState.CANCEL_REQUESTED, RunState.FAILED}),
    RunState.REPLAYING: frozenset(
        {
            RunState.SYNTHESIZING,
            RunState.DEGRADED_COMPLETE,
            RunState.CANCEL_REQUESTED,
        }
    ),
    RunState.SYNTHESIZING: frozenset(),
    RunState.CANCEL_REQUESTED: frozenset({RunState.CANCELLED}),
    RunState.CANCELLED: frozenset(),
    RunState.FAILED: frozenset(),
    RunState.DEGRADED_COMPLETE: frozenset(),
}

TERMINAL = frozenset(
    {
        RunState.SYNTHESIZING,
        RunState.CANCELLED,
        RunState.FAILED,
        RunState.DEGRADED_COMPLETE,
    }
)

MAIN_PATH = (
    RunState.CREATED,
    RunState.NORMALIZED,
    RunState.RESEARCHING,
    RunState.FORMING_SOCIETY,
    RunState.EXPLORING,
    RunState.VERIFYING,
    RunState.REPLAYING,
    RunState.SYNTHESIZING,
)


class IllegalTransition(ValueError):
    def __init__(self, current: RunState, target: RunState) -> None:
        self.current = current
        self.target = target
        super().__init__(f"illegal transition {current} → {target}")


def can_transition(current: RunState, target: RunState) -> bool:
    return target in ALLOWED.get(current, frozenset())


def transition(current: RunState, target: RunState) -> RunState:
    """Idempotent: requesting the current state is a no-op."""
    if current == target:
        return current
    if not can_transition(current, target):
        raise IllegalTransition(current, target)
    return target


def next_main_state(current: RunState) -> RunState | None:
    try:
        idx = MAIN_PATH.index(current)
    except ValueError:
        return None
    if idx + 1 >= len(MAIN_PATH):
        return None
    return MAIN_PATH[idx + 1]
