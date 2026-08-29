"""Typed AgentMessage bus. Sender identity is orchestrator-stamped. Master doc §15 / §8.5."""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

from pydantic import ValidationError

from app.schemas.contracts import AgentMessage

log = logging.getLogger("aase.society.messages")


class MessageRejected(ValueError):
    pass


def stamp_message(
    *,
    run_id: str,
    sender_agent_id: str,
    receiver: str,
    message_type: str,
    payload: dict[str, Any],
    payload_schema: str,
    trace_id: str | None = None,
    branch_id: str | None = None,
    idempotency_key: str | None = None,
) -> AgentMessage:
    """Build an envelope. `sender_agent_id` must come from the orchestrator, not model text."""
    raw: dict[str, Any] = {
        "message_id": uuid4(),
        "run_id": UUID(run_id) if len(run_id) == 36 else uuid4(),
        "branch_id": UUID(branch_id) if branch_id else None,
        "sender_agent_id": sender_agent_id,
        "receiver": receiver,
        "message_type": message_type,
        "payload_schema": payload_schema,
        "payload": payload,
        "created_at": datetime.now(UTC),
        "idempotency_key": idempotency_key or uuid4().hex,
        "trace_id": trace_id or uuid4().hex,
    }
    try:
        return AgentMessage.model_validate(raw)
    except ValidationError as exc:
        log.warning("rejected AgentMessage: %s", exc)
        raise MessageRejected(str(exc)) from exc


def parse_inbound(data: dict[str, Any], *, orchestrator_sender: str) -> AgentMessage:
    """Reject malformed payloads. Never trust a model-supplied sender id."""
    copied = dict(data)
    copied["sender_agent_id"] = orchestrator_sender
    try:
        return AgentMessage.model_validate(copied)
    except ValidationError as exc:
        log.warning("rejected AgentMessage: %s", exc)
        raise MessageRejected(str(exc)) from exc


class MessageBus:
    def __init__(self) -> None:
        self._messages: list[AgentMessage] = []
        self.rejected: list[str] = []

    def publish(self, message: AgentMessage) -> AgentMessage:
        self._messages.append(message)
        return message

    def try_publish(self, data: dict[str, Any], *, orchestrator_sender: str) -> AgentMessage | None:
        try:
            msg = parse_inbound(data, orchestrator_sender=orchestrator_sender)
        except MessageRejected as exc:
            self.rejected.append(str(exc))
            return None
        return self.publish(msg)

    def all(self) -> list[AgentMessage]:
        return list(self._messages)
