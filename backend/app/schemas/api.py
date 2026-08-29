from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.contracts import Mode, ProblemSpec, Profile


class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    saved: bool = False


class ProjectRead(BaseModel):
    id: UUID
    name: str
    saved: bool
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ResearchOptions(BaseModel):
    web: bool = True
    project_sources: bool = True


class RunLimits(BaseModel):
    max_cost_usd: float | None = None
    max_latency_seconds: int | None = None


class RunCreate(BaseModel):
    """Master doc §16.2 run request shape."""

    project_id: UUID
    query: str = Field(min_length=1)
    mode: Mode = "combined"
    profile: Profile = "standard"
    objective: str | None = None
    domain: str = "product_launch"
    constraints: list[str] = Field(default_factory=list)
    research: ResearchOptions = Field(default_factory=ResearchOptions)
    limits: RunLimits = Field(default_factory=RunLimits)
    geography: list[str] = Field(default_factory=list)
    time_horizon: str | None = None
    idempotency_key: str | None = None


class RunRead(BaseModel):
    id: UUID
    project_id: UUID
    state: str
    state_version: int
    query: str
    mode: str
    profile: str
    running_spend_usd: float
    estimated_cost_usd: float | None
    cancel_reason: str | None
    lease_owner: str | None
    created_at: datetime
    updated_at: datetime
    problem_spec: ProblemSpec | None = None

    model_config = {"from_attributes": True}


class CancelRequest(BaseModel):
    reason: str | None = "user_cancelled"


class SteerRequest(BaseModel):
    note: str = Field(min_length=1, max_length=4000)


class FollowUpCreate(BaseModel):
    note: str = Field(min_length=1)
    author: str | None = None


class OutcomeCreate(BaseModel):
    predicted_summary: str
    actual_outcome: str
    outcome_matches_prediction: bool | None = None
    source: str = "user_reported"
    user_id: str | None = None
