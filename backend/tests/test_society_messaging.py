from __future__ import annotations

from uuid import uuid4

from app.schemas.contracts import AgentSpec
from app.services.society.limits import AgentLimiter, DuplicateCircuitOpen, RateLimitExceeded
from app.services.society.memory import MemoryStore, MemoryViolation
from app.services.society.messaging import MessageRejected, parse_inbound, stamp_message


def _spec(
    agent_id: str, *, role: str = "research", scope: str = "private", max_calls: int = 2
) -> AgentSpec:
    return AgentSpec(
        id=agent_id,
        role=role,
        objective="test",
        viewpoint="tester",
        expertise=["test"],
        allowed_tools=[],
        evidence_filters={},
        incentives=[],
        forbidden_behaviors=[],
        memory_scope=scope,  # type: ignore[arg-type]
        model_tier="micro",
        model_family="family-a",
        max_calls=max_calls,
        duplicate_output_kill_threshold=2,
    )


def test_malformed_agent_message_is_rejected() -> None:
    try:
        parse_inbound({"nope": True}, orchestrator_sender="orch")
        raise AssertionError("expected reject")
    except MessageRejected:
        pass


def test_sender_is_stamped_by_orchestrator() -> None:
    run_id = str(uuid4())
    msg = stamp_message(
        run_id=run_id,
        sender_agent_id="orchestrator",
        receiver="judge-00",
        message_type="event",
        payload={"shared": True},
        payload_schema="aase.event.v1",
    )
    assert msg.sender_agent_id == "orchestrator"


def test_memory_scope_blocks_private_cross_read() -> None:
    store = MemoryStore()
    alice = _spec("alice", scope="private")
    bob = _spec("bob", scope="private")
    msg = stamp_message(
        run_id=str(uuid4()),
        sender_agent_id="alice",
        receiver="alice",
        message_type="event",
        payload={"sender_role": "research", "note": "secret"},
        payload_schema="aase.event.v1",
    )
    store.write(alice, msg)
    try:
        store.read(bob, msg)
        raise AssertionError("bob must not read alice private memory")
    except MemoryViolation:
        pass


def test_max_calls_enforced() -> None:
    limiter = AgentLimiter()
    spec = _spec("limited", max_calls=1)
    limiter.before_call(spec)
    limiter.after_call(spec, "first")
    try:
        limiter.before_call(spec)
        raise AssertionError("expected RateLimitExceeded")
    except RateLimitExceeded:
        pass


def test_duplicate_output_circuit_breaker() -> None:
    limiter = AgentLimiter()
    spec = _spec("echo", max_calls=8)
    spec.duplicate_output_kill_threshold = 2
    limiter.before_call(spec)
    limiter.after_call(spec, "same output every time")
    limiter.before_call(spec)
    limiter.after_call(spec, "same output every time")
    try:
        limiter.before_call(spec)
        limiter.after_call(spec, "same output every time")
        raise AssertionError("expected DuplicateCircuitOpen")
    except DuplicateCircuitOpen:
        pass
