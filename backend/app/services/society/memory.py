"""memory_scope enforcement — agents cannot read outside private/team/shared."""

from __future__ import annotations

from app.schemas.contracts import AgentMessage, AgentSpec


class MemoryViolation(PermissionError):
    pass


class MemoryStore:
    def __init__(self) -> None:
        self._by_agent: dict[str, list[AgentMessage]] = {}
        self._by_role: dict[str, list[AgentMessage]] = {}
        self._shared: list[AgentMessage] = []

    def write(self, spec: AgentSpec, message: AgentMessage) -> None:
        self._by_agent.setdefault(spec.id, []).append(message)
        self._by_role.setdefault(spec.role, []).append(message)
        if spec.memory_scope == "shared" or message.payload.get("shared") is True:
            self._shared.append(message)

    def read(self, reader: AgentSpec, message: AgentMessage) -> AgentMessage:
        if not self.can_read(reader, message):
            raise MemoryViolation(f"{reader.id} cannot read message {message.message_id}")
        return message

    def can_read(self, reader: AgentSpec, message: AgentMessage) -> bool:
        if message.sender_agent_id == reader.id or message.receiver in {reader.id, "broadcast"}:
            if reader.memory_scope == "private":
                return message.sender_agent_id == reader.id or message.receiver == reader.id
            return True
        if reader.memory_scope == "private":
            return False
        if reader.memory_scope == "team":
            # Team = same generic role class, not the whole society.
            sender_role = message.payload.get("sender_role")
            return sender_role == reader.role or message in self._by_role.get(reader.role, [])
        if reader.memory_scope == "shared":
            return message in self._shared or message.payload.get("shared") is True
        return False

    def visible(self, reader: AgentSpec) -> list[AgentMessage]:
        pool = self._by_agent.get(reader.id, []) + self._by_role.get(reader.role, []) + self._shared
        seen: set[str] = set()
        out: list[AgentMessage] = []
        for msg in pool:
            key = str(msg.message_id)
            if key in seen:
                continue
            if self.can_read(reader, msg):
                seen.add(key)
                out.append(msg)
        return out
