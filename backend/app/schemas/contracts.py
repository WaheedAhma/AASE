from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

Mode = Literal["predict", "solve", "strategy", "risk", "research", "combined"]
Profile = Literal["fast", "standard", "deep", "social"]
SourcePolicy = Literal["project_only", "web_allowed", "web_required"]

_CONTRADICTION_PAIRS = (
    ("must launch", "must not launch"),
    ("do not launch", "launch immediately"),
    ("zero budget", "spend unlimited"),
)


class ProblemSpec(BaseModel):
    """Normalized user request. Master doc §5.2 — do not silently mutate mode."""

    objective: str
    mode: Mode
    domain: str
    geography: list[str] = Field(default_factory=list)
    time_horizon: str | None = None
    constraints: list[str] = Field(default_factory=list)
    decision_criteria: list[str] = Field(default_factory=list)
    evidence_requirements: list[str] = Field(default_factory=list)
    source_policy: SourcePolicy = "web_allowed"
    include_project_sources: bool = True
    max_cost_usd: float | None = None
    max_latency_seconds: int | None = None
    requested_profile: Profile | None = None

    @field_validator("objective")
    @classmethod
    def objective_not_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("objective must not be empty")
        return cleaned

    @field_validator("domain")
    @classmethod
    def domain_not_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("domain must not be empty")
        return cleaned

    @model_validator(mode="after")
    def reject_irreconcilable_constraints(self) -> ProblemSpec:
        lowered = [c.lower() for c in self.constraints]
        joined = " | ".join(lowered)
        for left, right in _CONTRADICTION_PAIRS:
            if left in joined and right in joined:
                raise ValueError(f"constraints cannot be reconciled: '{left}' vs '{right}'")
        return self


class EvidenceChunk(BaseModel):
    """Agent-facing evidence unit. Never concatenate into system/developer strings."""

    role: Literal["evidence"] = "evidence"
    source_id: str
    trust_status: Literal["trusted", "quarantined", "rejected"]
    source_class: str
    uri: str | None = None
    text: str
    snapshot_version: str | None = None
    provenance: dict[str, Any] = Field(default_factory=dict)
    title: str | None = None
    created_at: datetime | None = None
    observed_at: datetime | None = None
    freshness_days: int | None = None


class ContextPack(BaseModel):
    """Role-scoped trusted evidence for Phase 3 agents."""

    role: str
    snapshot_version: str
    chunks: list[EvidenceChunk] = Field(default_factory=list)
    recipient_agent_id: str | None = None
    query: str | None = None


class AgentSpec(BaseModel):
    """Master doc §8.3."""

    id: str
    role: str
    objective: str
    viewpoint: str
    expertise: list[str]
    allowed_tools: list[str]
    evidence_filters: dict[str, Any]
    incentives: list[str]
    forbidden_behaviors: list[str]
    memory_scope: Literal["private", "team", "shared"]
    model_tier: Literal["micro", "standard", "expert"]
    model_family: str
    max_calls: int
    duplicate_output_kill_threshold: int = 3

    @field_validator("max_calls")
    @classmethod
    def max_calls_positive(cls, value: int) -> int:
        if value < 1:
            raise ValueError("max_calls must be at least 1")
        return value


class ClaimCheck(BaseModel):
    """Master doc §11."""

    claim: str
    source_ids: list[str]
    status: Literal["supported", "contradicted", "unknown"]
    verifier: str
    confidence: float
    notes: str
    resolution_method: Literal["single_verifier", "expert_tiebreak", "unresolved"]


ICS_EXPLAINER = "This measures agreement/coverage inside this run, not a real-world probability."


class ConsistencyBreakdown(BaseModel):
    evidence_coverage: float
    judge_agreement: float
    branch_stability: float
    verification_pass_rate: float
    composite: float | None = None
    explainer: str = ICS_EXPLAINER


class Shock(BaseModel):
    """Explicit WorldState delta — not a prose 'imagine another future' prompt."""

    variable: str
    before: float | int | bool
    after: float | int | bool
    description: str
    sampled: bool = False


class WorldState(BaseModel):
    """Typed variables defining a simulation branch. Master doc §32 / §12.1."""

    demand_index: float = 1.0
    cost_index: float = 1.0
    adoption_rate: float = 1.0
    regulator_delay_days: int = 0
    competitor_enters_early: bool = False
    critical_dependency_failed: bool = False
    supply_constrained: bool = False
    shocks: list[Shock] = Field(default_factory=list)


class ScenarioOutcome(BaseModel):
    branch: str
    summary: str
    impact: float | None = None
    feasibility: float | None = None
    risk: float | None = None
    stability: float | None = None


class RiskItem(BaseModel):
    title: str
    severity: Literal["low", "medium", "high", "critical"]
    mitigation: str | None = None


class RunMetadata(BaseModel):
    profile: str | None = None
    snapshot_version: str | None = None
    model_versions: dict[str, str] = Field(default_factory=dict)
    prompt_versions: dict[str, str] = Field(default_factory=dict)
    code_release: str | None = None
    policy_versions: dict[str, str] = Field(default_factory=dict)
    random_seed: str | None = None
    cost_usd: float | None = None
    latency_seconds: float | None = None
    status: str | None = None


class DecisionPack(BaseModel):
    """Master doc §15. Never encode a success probability."""

    run_id: str
    recommendation: str
    rationale: list[str]
    second_best: str | None = None
    expected_outcomes: list[ScenarioOutcome]
    evidence_refs: list[str]
    assumptions: list[str]
    risks: list[RiskItem]
    unknowns: list[str]
    internal_consistency: ConsistencyBreakdown
    decision_flip_conditions: list[str]
    metadata: RunMetadata


class OutcomeReport(BaseModel):
    """Master doc §15."""

    run_id: str
    predicted_summary: str
    actual_outcome: str
    outcome_matches_prediction: bool | None = None
    source: Literal["user_reported", "historical_backtest"]
    reported_at: datetime
    user_id: str | None = None


class AgentMessage(BaseModel):
    """Master doc §15. Sender identity is orchestrator-attributed only."""

    message_id: UUID
    run_id: UUID
    branch_id: UUID | None = None
    sender_agent_id: str
    receiver: str
    message_type: Literal["proposal", "critique", "claim_check", "vote", "event"]
    payload_schema: str
    payload: dict[str, Any]
    created_at: datetime
    idempotency_key: str
    trace_id: str
