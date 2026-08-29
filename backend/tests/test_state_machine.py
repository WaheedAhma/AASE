from app.services.state_machine import (
    ALLOWED,
    MAIN_PATH,
    TERMINAL,
    IllegalTransition,
    RunState,
    can_transition,
    next_main_state,
    transition,
)


def test_main_path_is_exact() -> None:
    assert MAIN_PATH == (
        RunState.CREATED,
        RunState.NORMALIZED,
        RunState.RESEARCHING,
        RunState.FORMING_SOCIETY,
        RunState.EXPLORING,
        RunState.VERIFYING,
        RunState.REPLAYING,
        RunState.SYNTHESIZING,
    )


def test_happy_path_transitions() -> None:
    current = RunState.CREATED
    for nxt in MAIN_PATH[1:]:
        assert can_transition(current, nxt)
        current = transition(current, nxt)
    assert current == RunState.SYNTHESIZING
    assert next_main_state(current) is None


def test_idempotent_same_state() -> None:
    assert transition(RunState.CREATED, RunState.CREATED) is RunState.CREATED


def test_created_cancel_branch() -> None:
    assert can_transition(RunState.CREATED, RunState.CANCEL_REQUESTED)
    assert can_transition(RunState.CANCEL_REQUESTED, RunState.CANCELLED)
    assert not can_transition(RunState.CREATED, RunState.CANCELLED)


def test_normalized_direct_cancel() -> None:
    assert can_transition(RunState.NORMALIZED, RunState.CANCELLED)


def test_exploring_failed() -> None:
    assert can_transition(RunState.EXPLORING, RunState.FAILED)
    assert RunState.FAILED in TERMINAL


def test_replaying_degraded() -> None:
    assert can_transition(RunState.REPLAYING, RunState.DEGRADED_COMPLETE)
    assert RunState.DEGRADED_COMPLETE in TERMINAL


def test_illegal_jump_raises() -> None:
    try:
        transition(RunState.CREATED, RunState.SYNTHESIZING)
        raise AssertionError("expected IllegalTransition")
    except IllegalTransition as exc:
        assert exc.current is RunState.CREATED
        assert exc.target is RunState.SYNTHESIZING


def test_terminal_states_have_no_forward_edges() -> None:
    for state in TERMINAL:
        assert ALLOWED[state] == frozenset()
