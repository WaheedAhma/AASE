"""Per-agent max_calls and near-duplicate circuit breaker. Master doc §8.3 / §8.5."""

from __future__ import annotations

from app.schemas.contracts import AgentSpec
from app.services.trust_gate.canonical import hamming64, simhash64

NEAR_DUP = 3


class RateLimitExceeded(RuntimeError):
    pass


class DuplicateCircuitOpen(RuntimeError):
    pass


class AgentLimiter:
    def __init__(self) -> None:
        self.calls: dict[str, int] = {}
        self.outputs: dict[str, list[int]] = {}
        self.dup_hits: dict[str, int] = {}

    def before_call(self, spec: AgentSpec) -> None:
        used = self.calls.get(spec.id, 0)
        if used >= spec.max_calls:
            raise RateLimitExceeded(f"{spec.id} exceeded max_calls={spec.max_calls}")

    def after_call(self, spec: AgentSpec, output: str) -> None:
        self.calls[spec.id] = self.calls.get(spec.id, 0) + 1
        digest = simhash64(output)
        prior = self.outputs.setdefault(spec.id, [])
        if any(hamming64(digest, other) <= NEAR_DUP for other in prior):
            self.dup_hits[spec.id] = self.dup_hits.get(spec.id, 0) + 1
            if self.dup_hits[spec.id] >= spec.duplicate_output_kill_threshold:
                raise DuplicateCircuitOpen(f"{spec.id} duplicate-output circuit open")
        prior.append(digest)
