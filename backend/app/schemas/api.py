from datetime import datetime
from typing import Any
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


class AgentActivitySummary(BaseModel):
    """Counts from persisted AgentEvent rows only. Not a performance score."""

    run_id: str
    agent_count: int
    active_agents: int
    total_activity_events: int
    conversation_event_count: int
    exploration_event_count: int
    proposal_event_count: int
    critic_event_count: int


class AgentActivityEvent(BaseModel):
    """One persisted AgentEvent. agent_name is null: AgentSpec has no name field."""

    run_id: str
    event_id: str
    agent_id: str | None = None
    agent_name: str | None = None
    agent_role: str | None = None
    event_type: str
    timestamp: str | None = None
    status: str | None = None
    message: str | None = None
    payload: dict = Field(default_factory=dict)


class AgentActivityGroups(BaseModel):
    exploration: list[AgentActivityEvent] = Field(default_factory=list)
    conversation: list[AgentActivityEvent] = Field(default_factory=list)
    proposals: list[AgentActivityEvent] = Field(default_factory=list)
    critiques: list[AgentActivityEvent] = Field(default_factory=list)
    memory_retrieval: list[AgentActivityEvent] = Field(default_factory=list)
    other: list[AgentActivityEvent] = Field(default_factory=list)


class AgentActivityCard(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    memory_scope: str | None = None
    intake: dict | None = None
    activity_count: int = 0
    event_types: list[str] = Field(default_factory=list)
    activities: AgentActivityGroups


class RunAgentActivityResponse(BaseModel):
    """Read-only observability for one run. Empty lists when no AgentEvent rows exist."""

    run_id: str
    agents: list[AgentActivityCard] = Field(default_factory=list)
    activities: list[AgentActivityEvent] = Field(default_factory=list)
    ungrouped_activities: list[AgentActivityEvent] = Field(default_factory=list)
    summary: AgentActivitySummary


class OneAgentActivityResponse(BaseModel):
    run_id: str
    agent: dict
    activity_count: int
    event_types: list[str]
    activities: AgentActivityGroups
    events: list[AgentActivityEvent]


class CommunicationSummary(BaseModel):
    total_messages: int
    agent_count: int


class CommunicationItem(BaseModel):
    event_id: str
    run_id: str
    message_id: str | None = None
    sender_agent_id: str | None = None
    receiver: str | None = None
    receiver_agent_id: str | None = None
    message_type: str | None = None
    timestamp: str | None = None
    message: str | None = None
    trace_id: str | None = None
    payload: dict = Field(default_factory=dict)
    envelope: dict = Field(default_factory=dict)


class RunCommunicationsResponse(BaseModel):
    """Persisted MessageBus envelopes for one run. Not meeting conversation events."""

    run_id: str
    communications: list[CommunicationItem] = Field(default_factory=list)
    summary: CommunicationSummary


class AgentCommunicationsResponse(BaseModel):
    run_id: str
    agent_id: str
    communications: list[CommunicationItem] = Field(default_factory=list)
    summary: CommunicationSummary


class AgentExecutionMetrics(BaseModel):
    runs: int | None = None
    successes: int | None = None
    failures: int | None = None
    duration_ms: float | None = None


class AgentEvidenceMetrics(BaseModel):
    context_pack_count: int = 0
    context_chunk_count: int = 0
    context_source_count: int = 0
    evidence_ref_count: int | None = None


class AgentModelMetrics(BaseModel):
    calls: int = 0
    input_tokens: int | None = None
    output_tokens: int | None = None
    total_tokens: int | None = None
    cost_usd: float | None = None
    latency_ms: float | None = None


class AgentPerformanceCard(BaseModel):
    agent_id: str
    role: str | None = None
    activity_count: int = 0
    activity_by_type: dict[str, int] = Field(default_factory=dict)
    communications_sent: int = 0
    communications_received: int = 0
    exploration_count: int = 0
    proposal_count: int = 0
    critique_count: int = 0
    conversation_count: int = 0
    context_pack_count: int = 0
    execution: AgentExecutionMetrics
    evidence: AgentEvidenceMetrics
    model: AgentModelMetrics


class AgentPerformanceSummary(BaseModel):
    run_id: str
    total_agents: int
    agents_with_activity: int
    total_activity_events: int
    total_communications: int
    total_model_calls: int
    attributed_model_calls: int
    total_execution_time_ms: float | None = None


class RunAgentPerformanceResponse(BaseModel):
    run_id: str
    agents: list[AgentPerformanceCard] = Field(default_factory=list)
    summary: AgentPerformanceSummary


class OneAgentPerformanceResponse(BaseModel):
    run_id: str
    agent: AgentPerformanceCard


class AgentMemoryItem(BaseModel):
    id: str
    agent_id: str
    project_id: str
    run_id: str | None = None
    memory_scope: str
    memory_type: str
    content: str
    source_type: str | None = None
    source_id: str | None = None
    created_at: str | None = None
    updated_at: str | None = None


class AgentMemoryResponse(BaseModel):
    agent_id: str
    project_id: str
    run_id: str | None = None
    memory_count: int
    limit: int
    offset: int
    memories: list[AgentMemoryItem] = Field(default_factory=list)


class AgentMemoryContextItem(BaseModel):
    id: str
    memory_type: str | None = None
    memory_scope: str | None = None
    source_type: str | None = None
    content: str


class AgentMemoryContextResponse(BaseModel):
    agent_id: str
    run_id: str
    project_id: str
    source: str = "persistent_memory"
    count: int
    memories: list[AgentMemoryContextItem] = Field(default_factory=list)
    formatted: str = ""


class ContributionActivityBlock(BaseModel):
    meaningful_event_count: int = 0
    event_types: dict[str, int] = Field(default_factory=dict)


class ContributionEvidenceBlock(BaseModel):
    context_pack_count: int = 0
    context_chunk_count: int = 0
    context_source_count: int = 0
    evidence_ref_count: int | None = None
    finding_count: int | None = None


class ContributionProposalsBlock(BaseModel):
    count: int = 0
    linked_candidate_count: int = 0


class ContributionCritiquesBlock(BaseModel):
    count: int = 0


class ContributionVerificationBlock(BaseModel):
    finding_count: int | None = None
    ledger_matched: int | None = None
    supported: int | None = None
    unsupported: int | None = None
    contradicted: int | None = None


class ContributionDecisionBlock(BaseModel):
    proven: bool = False
    selected_candidate_count: int | None = None
    selected_candidate_ids: list[str] = Field(default_factory=list)
    votes_cast: int = 0


class ContributionCommunicationBlock(BaseModel):
    sent: int = 0
    received: int = 0


class ContributionBreakdown(BaseModel):
    activity: ContributionActivityBlock
    evidence: ContributionEvidenceBlock
    proposals: ContributionProposalsBlock
    critiques: ContributionCritiquesBlock
    verification: ContributionVerificationBlock
    decision_influence: ContributionDecisionBlock
    communication: ContributionCommunicationBlock
    execution: AgentExecutionMetrics
    model: AgentModelMetrics


class AgentContributionCard(BaseModel):
    agent_id: str
    role: str | None = None
    contribution_units: int = 0
    observed_quality_score: float | None = None
    contribution_percentage: float | None = None
    contribution: ContributionBreakdown
    score_explanation: str
    limitations: list[str] = Field(default_factory=list)
    formulas: dict[str, str] = Field(default_factory=dict)


class AgentContributionSummary(BaseModel):
    run_id: str
    agent_count: int
    agents_with_contribution_units: int
    contribution_unit_total: int
    percentages_available: bool
    quality_scores_available: bool


class RunAgentContributionResponse(BaseModel):
    run_id: str
    run_state: str
    terminal: bool
    formulas: dict[str, str] = Field(default_factory=dict)
    agents: list[AgentContributionCard] = Field(default_factory=list)
    summary: AgentContributionSummary


class OneAgentContributionResponse(BaseModel):
    run_id: str
    run_state: str
    terminal: bool
    formulas: dict[str, str] = Field(default_factory=dict)
    agent: AgentContributionCard


class AgentTraceSummary(BaseModel):
    event_count: int = 0
    memory_count: int = 0
    evidence_count: int = 0
    communications_sent: int = 0
    communications_received: int = 0
    conversation_turns: int = 0
    proposals: int = 0
    critiques: int = 0
    model_calls: int = 0


class AgentTraceItem(BaseModel):
    timestamp: str | None = None
    type: str
    category: str
    stage: str | None = None
    title: str
    description: str
    source_event_id: str
    source_kind: str
    metadata: dict = Field(default_factory=dict)


class AgentTraceAgent(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    memory_scope: str | None = None


class AgentJourneyStage(BaseModel):
    id: str
    title: str
    description: str
    occurred: bool = True
    timestamp: str | None = None


class AgentJourneyResponse(BaseModel):
    run_id: str
    query: str
    stages: list[AgentJourneyStage] = Field(default_factory=list)


class AgentTraceResponse(BaseModel):
    run_id: str
    agent_id: str
    agent: AgentTraceAgent
    summary: AgentTraceSummary
    model_note: str | None = None
    timeline: list[AgentTraceItem] = Field(default_factory=list)
    journey: AgentJourneyResponse


class AgentReplayItem(BaseModel):
    event_id: str
    timestamp: str | None = None
    type: str
    stage: str | None = None
    title: str
    message: str | None = None
    status: str | None = None
    source: str
    category: str | None = None
    metadata: dict = Field(default_factory=dict)


class AgentReplaySummary(BaseModel):
    total_events: int = 0
    first_event_at: str | None = None
    last_event_at: str | None = None
    exploration_events: int = 0
    conversation_events: int = 0
    communication_events: int = 0
    memory_retrieval_events: int = 0
    execution_events: int = 0
    model_calls: int = 0
    proposal_events: int = 0
    critique_events: int = 0


class AgentReplayJourneyStage(BaseModel):
    id: str
    title: str
    occurred: bool = False
    timestamp: str | None = None


class AgentReplayResponse(BaseModel):
    run_id: str
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    memory_scope: str | None = None
    run_state: str
    note: str
    timeline: list[AgentReplayItem] = Field(default_factory=list)
    summary: AgentReplaySummary
    journey: list[AgentReplayJourneyStage] = Field(default_factory=list)
    filtered_count: int = 0
    limit: int = 200
    offset: int = 0


class DiscussionItem(BaseModel):
    event_id: str
    run_id: str
    timestamp: str | None = None
    type: str
    stage: str | None = None
    sender_agent_id: str | None = None
    sender_role: str | None = None
    receiver_agent_id: str | None = None
    receiver_role: str | None = None
    message: str | None = None
    round: int | str | None = None
    related_event_id: str | None = None
    addressed_to: str | None = None
    message_type: str | None = None


class DiscussionParticipation(BaseModel):
    agent_id: str
    messages: int


class DiscussionSummary(BaseModel):
    event_count: int = 0
    participating_agents: int = 0
    conversations: int = 0
    communications: int = 0
    proposals: int = 0
    critiques: int = 0
    consensus: int = 0


class DiscussionResponse(BaseModel):
    run_id: str
    items: list[DiscussionItem] = Field(default_factory=list)
    summary: DiscussionSummary
    participation: list[DiscussionParticipation] = Field(default_factory=list)
    filtered_count: int = 0
    limit: int = 500
    offset: int = 0


class AgentImpactFindings(BaseModel):
    count: int = 0
    evidence_ref_count: int = 0
    unique_evidence_refs: int = 0
    evidence_refs: list[str] = Field(default_factory=list)


class AgentImpactProposals(BaseModel):
    count: int = 0
    linked_candidates: int = 0
    linked_candidate_ids: list[str] = Field(default_factory=list)


class AgentImpactCritique(BaseModel):
    count: int = 0


class AgentImpactDecision(BaseModel):
    linked_candidate_count: int = 0
    selected_candidate_count: int | None = None
    selected_candidate_ids: list[str] = Field(default_factory=list)
    decision_influence: bool | None = None
    explanation: str


class AgentImpactJudging(BaseModel):
    votes_cast: int = 0
    agent_identity_proven: bool = False
    note: str


class AgentImpactFinalOutput(BaseModel):
    recommendation_match: bool | None = None


class AgentImpactCard(BaseModel):
    agent_id: str
    role: str | None = None
    findings: AgentImpactFindings
    proposals: AgentImpactProposals
    critique: AgentImpactCritique
    decision: AgentImpactDecision
    judging: AgentImpactJudging
    final_output: AgentImpactFinalOutput


class AgentImpactSummary(BaseModel):
    agents_with_findings: int = 0
    agents_with_evidence: int = 0
    agents_with_proposals: int = 0
    agents_with_linked_candidates: int = 0
    agents_with_selected_candidates: int = 0
    total_evidence_refs: int = 0
    total_proposals: int = 0
    total_critiques: int = 0


class RunAgentImpactResponse(BaseModel):
    run_id: str
    run_state: str
    terminal: bool
    agents: list[AgentImpactCard] = Field(default_factory=list)
    summary: AgentImpactSummary
    limitations: list[str] = Field(default_factory=list)


class OneAgentImpactResponse(BaseModel):
    run_id: str
    run_state: str
    terminal: bool
    agent: AgentImpactCard
    limitations: list[str] = Field(default_factory=list)


class AgentComparisonActivity(BaseModel):
    activity_count: int = 0
    exploration_count: int = 0
    conversation_count: int = 0
    proposal_count: int = 0
    critique_count: int = 0


class AgentComparisonCommunications(BaseModel):
    sent: int = 0
    received: int = 0


class AgentComparisonExecution(BaseModel):
    count: int | None = None
    duration_ms: float | None = None
    successes: int | None = None
    failures: int | None = None
    status: str | None = None


class AgentComparisonModel(BaseModel):
    calls: int = 0
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    total_tokens: int | None = None
    cost_usd: float | None = None
    latency_ms: float | None = None


class AgentComparisonMemory(BaseModel):
    stored_count: int = 0
    used_in_run: int = 0


class AgentComparisonContribution(BaseModel):
    units: int = 0
    percentage: float | None = None


class AgentComparisonImpact(BaseModel):
    finding_count: int = 0
    evidence_ref_count: int | None = None
    proposal_count: int = 0
    linked_candidate_count: int = 0
    decision_influence: bool | None = None


class AgentComparisonDiscussion(BaseModel):
    conversation_count: int = 0
    communication_count: int = 0
    proposal_count: int = 0
    critique_count: int = 0
    consensus_count: int = 0


class AgentComparisonCard(BaseModel):
    agent_id: str
    role: str | None = None
    memory_scope: str | None = None
    activity: AgentComparisonActivity
    communications: AgentComparisonCommunications
    execution: AgentComparisonExecution | None = None
    model: AgentComparisonModel
    memory: AgentComparisonMemory
    contribution: AgentComparisonContribution
    impact: AgentComparisonImpact
    discussion: AgentComparisonDiscussion


class AgentComparisonSummary(BaseModel):
    agent_count: int = 0
    total_activity_events: int = 0
    total_communications: int = 0
    total_model_calls: int = 0
    total_memory_used: int = 0
    total_contribution_units: int = 0


class RunAgentComparisonResponse(BaseModel):
    run_id: str
    run_state: str
    terminal: bool
    note: str
    agents: list[AgentComparisonCard] = Field(default_factory=list)
    summary: AgentComparisonSummary
    filtered_count: int = 0
    sort_by: str = "agent_id"
    order: str = "asc"
    limit: int = 100
    offset: int = 0


class OneAgentComparisonResponse(BaseModel):
    run_id: str
    run_state: str
    terminal: bool
    note: str
    agent: AgentComparisonCard
    summary: AgentComparisonSummary


class RunAnalyticsOverview(BaseModel):
    agent_count: int = 0
    active_agents: int = 0
    completed_agents: int = 0
    failed_agents: int = 0
    activity_events: int = 0
    communications: int = 0
    conversation_events: int = 0
    proposal_events: int = 0
    critique_events: int = 0
    memory_stored: int = 0
    memory_used: int = 0
    model_calls: int = 0
    model_tokens: int | None = None
    execution_count: int | None = None
    execution_duration_ms: float | None = None
    evidence_ref_count: int = 0
    candidate_count: int = 0


class RunAnalyticsDurations(BaseModel):
    run_duration_ms: int | None = None
    execution_duration_ms: float | None = None
    model_latency_ms: float | None = None


class RunAnalyticsStage(BaseModel):
    stage: str
    occurred: bool
    event_count: int = 0
    agent_count: int = 0
    first_timestamp: str | None = None
    last_timestamp: str | None = None


class RunAnalyticsTimelineItem(BaseModel):
    event_id: str
    timestamp: str | None = None
    stage: str | None = None
    type: str
    filter_type: str
    agent_id: str | None = None
    role: str | None = None
    status: str | None = None
    title: str
    source: str
    receiver_agent_id: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class RunAnalyticsAgent(BaseModel):
    agent_id: str
    role: str | None = None
    activity_count: int = 0
    communications_sent: int = 0
    communications_received: int = 0
    memory_used: int = 0
    model_calls: int = 0
    execution_duration_ms: float | None = None
    contribution_units: int = 0
    contribution_percentage: float | None = None
    evidence_ref_count: int | None = None
    proposal_count: int = 0
    critique_count: int = 0
    decision_influence: bool | None = None


class RunAnalyticsDecision(BaseModel):
    terminal: bool
    recommendation: str | None = None
    candidate_count: int = 0
    selected_candidate_count: int | None = None
    linked_proposal_count: int = 0
    unavailable: bool = True


class RunAnalyticsAvailability(BaseModel):
    execution: bool = False
    model_usage: bool = False
    memory: bool = False
    communications: bool = False
    contribution: bool = True
    impact: bool = True


class RunAnalyticsResponse(BaseModel):
    run_id: str
    project_id: str
    run_state: str
    terminal: bool
    note: str
    overview: RunAnalyticsOverview
    durations: RunAnalyticsDurations
    stages: list[RunAnalyticsStage] = Field(default_factory=list)
    timeline: list[RunAnalyticsTimelineItem] = Field(default_factory=list)
    timeline_count: int = 0
    agents: list[RunAnalyticsAgent] = Field(default_factory=list)
    decision: RunAnalyticsDecision
    data_availability: RunAnalyticsAvailability
    limit: int = 200
    offset: int = 0


class HistoricalAgentIdentity(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    memory_scope: str | None = None


class HistoricalActivity(BaseModel):
    total: int = 0
    exploration: int = 0
    conversation: int = 0
    proposal: int = 0
    critique: int = 0
    steer: int = 0


class HistoricalCommunications(BaseModel):
    sent: int = 0
    received: int = 0


class HistoricalMemory(BaseModel):
    stored: int = 0
    used: int = 0


class HistoricalExecution(BaseModel):
    count: int | None = None
    total_duration_ms: float | None = None


class HistoricalModel(BaseModel):
    calls: int = 0
    tokens: int | None = None
    cost: float | None = None
    latency_ms: float | None = None


class HistoricalEvidence(BaseModel):
    findings: int = 0
    evidence_ref_count: int | None = None
    unique_evidence_ref_count: int | None = None


class HistoricalContribution(BaseModel):
    units: int = 0
    percentage: float | None = None


class HistoricalImpact(BaseModel):
    findings: int = 0
    evidence_ref_count: int = 0
    proposals: int = 0
    linked_candidates: int = 0
    decision_influence: bool | None = None


class HistoricalDiscussion(BaseModel):
    participation_count: int = 0


class HistoricalAgentRun(BaseModel):
    run_id: str
    project_id: str
    question: str
    run_status: str
    terminal: bool
    live: bool
    started_at: str | None = None
    completed_at: str | None = None
    agent: HistoricalAgentIdentity
    activity: HistoricalActivity
    communications: HistoricalCommunications
    memory: HistoricalMemory
    execution: HistoricalExecution
    model: HistoricalModel
    evidence: HistoricalEvidence
    contribution: HistoricalContribution
    impact: HistoricalImpact
    discussion: HistoricalDiscussion


class HistoricalAgentSummary(BaseModel):
    agent_id: str
    project_id: str
    run_count: int = 0
    completed_run_count: int = 0
    failed_run_count: int = 0
    total_activity: int = 0
    total_communications_sent: int = 0
    total_communications_received: int = 0
    total_memory_stored: int = 0
    total_memory_used: int = 0
    total_model_calls: int = 0
    total_tokens: int | None = None
    total_cost: float | None = None
    total_execution_count: int | None = None
    total_execution_duration_ms: float | None = None
    total_findings: int = 0
    total_evidence_refs: int | None = None
    total_proposals: int = 0
    total_critiques: int = 0
    completed_run_contribution_units: int = 0
    average_contribution_percentage: float | None = None
    decision_influence_count: int | None = None


class HistoricalAgentResponse(BaseModel):
    project_id: str
    agent_id: str
    note: str
    summary: HistoricalAgentSummary
    runs: list[HistoricalAgentRun] = Field(default_factory=list)
    filtered_count: int = 0
    sort_by: str = "started_at"
    order: str = "desc"
    limit: int = 50
    offset: int = 0


class HistoricalProjectAgent(BaseModel):
    agent_id: str
    role: str | None = None
    run_count: int = 0
    last_started_at: str | None = None
    last_run_id: str | None = None


class HistoricalProjectAgentsResponse(BaseModel):
    project_id: str
    note: str
    agents: list[HistoricalProjectAgent] = Field(default_factory=list)
    filtered_count: int = 0
    limit: int = 50
    offset: int = 0


class ProjectObservatoryActivity(BaseModel):
    total: int = 0
    exploration: int = 0
    conversation: int = 0
    proposal: int = 0
    critique: int = 0
    steer: int = 0


class ProjectObservatoryCommunications(BaseModel):
    sent: int = 0
    received: int = 0


class ProjectObservatoryMemory(BaseModel):
    stored: int = 0
    used: int = 0


class ProjectObservatoryModel(BaseModel):
    calls: int = 0
    tokens: int | None = None
    cost: float | None = None
    latency_ms: float | None = None


class ProjectObservatoryExecution(BaseModel):
    count: int | None = None
    duration_ms: float | None = None


class ProjectObservatoryEvidence(BaseModel):
    findings: int = 0
    unique_refs: int | None = None


class ProjectObservatoryContribution(BaseModel):
    units: int = 0
    percentage_available_run_count: int = 0
    average_percentage: float | None = None


class ProjectObservatoryImpact(BaseModel):
    proposals: int = 0
    linked_candidates: int = 0
    decision_influence_count: int | None = None


class ProjectObservatoryDiscussion(BaseModel):
    participation_count: int = 0


class ProjectObservatoryAgentRow(BaseModel):
    agent_id: str
    latest_role: str | None = None
    run_count: int = 0
    completed_run_count: int = 0
    failed_run_count: int = 0
    activity: ProjectObservatoryActivity
    communications: ProjectObservatoryCommunications
    memory: ProjectObservatoryMemory
    model: ProjectObservatoryModel
    execution: ProjectObservatoryExecution
    evidence: ProjectObservatoryEvidence
    contribution: ProjectObservatoryContribution
    impact: ProjectObservatoryImpact
    discussion: ProjectObservatoryDiscussion


class ProjectObservatoryRunAgentMetric(BaseModel):
    agent_id: str
    role: str | None = None
    activity: int = 0
    communications: int = 0
    memory_used: int = 0
    model_calls: int = 0
    evidence_refs: int | None = None
    contribution_percentage: float | None = None
    decision_influence: bool | None = None


class ProjectObservatoryRunRow(BaseModel):
    run_id: str
    question: str
    status: str
    started_at: str | None = None
    live: bool = False
    agent_metrics: list[ProjectObservatoryRunAgentMetric] = Field(default_factory=list)


class ProjectObservatoryRunsPage(BaseModel):
    items: list[ProjectObservatoryRunRow] = Field(default_factory=list)
    total: int = 0
    limit: int = 20
    offset: int = 0


class ProjectObservatoryAgentsPage(BaseModel):
    items: list[ProjectObservatoryAgentRow] = Field(default_factory=list)
    total: int = 0
    limit: int = 100
    offset: int = 0


class ProjectObservatorySummary(BaseModel):
    run_count: int = 0
    agent_count: int = 0
    completed_run_count: int = 0
    failed_run_count: int = 0
    total_activity_events: int = 0
    total_communications: int = 0
    total_memory_used: int = 0
    total_model_calls: int = 0
    total_evidence_refs: int | None = None


class ProjectAgentObservatoryResponse(BaseModel):
    project_id: str
    note: str
    runs: ProjectObservatoryRunsPage
    agents: ProjectObservatoryAgentsPage
    summary: ProjectObservatorySummary
    sort_by: str = "started_at"
    order: str = "desc"


class AgentTrendChange(BaseModel):
    delta: float | None = None
    percentage_change: float | None = None
    available: bool = False


class AgentTrendRun(BaseModel):
    run_id: str
    question: str
    run_state: str
    started_at: str | None = None
    completed_at: str | None = None
    duration: float | None = None
    live: bool = False
    terminal: bool = False
    activity_count: int = 0
    communications_sent: int = 0
    communications_received: int = 0
    conversation_count: int = 0
    exploration_count: int = 0
    proposal_count: int = 0
    critique_count: int = 0
    memory_stored: int = 0
    memory_used: int = 0
    model_calls: int = 0
    model_tokens: int | None = None
    model_cost: float | None = None
    model_latency: float | None = None
    execution_count: int | None = None
    execution_duration: float | None = None
    evidence_ref_count: int | None = None
    contribution_units: int = 0
    contribution_percentage: float | None = None
    decision_influence: bool | None = None
    changes: dict[str, AgentTrendChange] = Field(default_factory=dict)


class AgentTrendIdentity(BaseModel):
    agent_id: str
    role: str | None = None
    memory_scope: str | None = None


class AgentTrendRosterItem(BaseModel):
    agent_id: str


class AgentTrendSummary(BaseModel):
    run_count: int = 0
    total_activity: int = 0
    total_communications: int = 0
    total_memory_used: int = 0
    total_model_calls: int = 0
    total_execution_duration: float | None = None
    total_contribution_units: int = 0


class AgentTrendsResponse(BaseModel):
    project_id: str
    note: str
    agent: AgentTrendIdentity | None = None
    agents: list[AgentTrendRosterItem] = Field(default_factory=list)
    runs: list[AgentTrendRun] = Field(default_factory=list)
    summary: AgentTrendSummary
    sort_by: str = "started_at"
    order: str = "desc"
    filtered_count: int = 0
    limit: int = 20
    offset: int = 0


class RunCompareNumeric(BaseModel):
    run_a_value: float | int | None = None
    run_b_value: float | int | None = None
    delta: float | None = None
    percentage_change: float | None = None
    comparable: bool = False


class RunCompareBoolean(BaseModel):
    run_a_value: bool | None = None
    run_b_value: bool | None = None
    changed: bool | None = None


class RunCompareMeta(BaseModel):
    run_id: str
    project_id: str
    question: str
    state: str
    started_at: str | None = None
    completed_at: str | None = None
    duration: float | None = None
    agent_count: int = 0
    live: bool = False
    terminal: bool = False


class RunCompareAgent(BaseModel):
    agent_id: str
    role: str | None = None
    status: str
    metrics: dict[str, RunCompareNumeric] = Field(default_factory=dict)
    decision_influence: RunCompareBoolean


class RunCompareSummary(BaseModel):
    metrics_increased: list[str] = Field(default_factory=list)
    metrics_decreased: list[str] = Field(default_factory=list)
    metrics_unchanged: list[str] = Field(default_factory=list)
    metrics_not_comparable: list[str] = Field(default_factory=list)
    agents_added: list[str] = Field(default_factory=list)
    agents_removed: list[str] = Field(default_factory=list)
    agents_present_in_both: list[str] = Field(default_factory=list)


class RunCompareResponse(BaseModel):
    note: str
    project_id: str
    run_a: RunCompareMeta
    run_b: RunCompareMeta
    metrics: dict[str, RunCompareNumeric] = Field(default_factory=dict)
    decision_influence: RunCompareBoolean
    agents: list[RunCompareAgent] = Field(default_factory=list)
    summary: RunCompareSummary


class ProjectRunHistoryChange(BaseModel):
    previous: float | int | None = None
    current: float | int | None = None
    delta: float | None = None
    percentage_change: float | None = None
    comparable: bool = False
    direction: str = "not comparable"


class ProjectRunHistoryRun(BaseModel):
    run_id: str
    project_id: str
    question: str
    state: str
    started_at: str | None = None
    completed_at: str | None = None
    duration: float | None = None
    agent_count: int = 0
    live: bool = False
    terminal: bool = False
    activity_count: int = 0
    communication_count: int = 0
    conversation_count: int = 0
    exploration_count: int = 0
    proposal_count: int = 0
    critique_count: int = 0
    steer_count: int = 0
    memory_stored: int = 0
    memory_used: int = 0
    model_calls: int = 0
    model_tokens: int | None = None
    model_cost: float | None = None
    model_latency: float | None = None
    execution_count: int | None = None
    execution_duration: float | None = None
    evidence_refs: int | None = None
    candidate_count: int = 0
    contribution_units: int = 0
    contribution_percentage: float | None = None
    decision_influence: bool | None = None
    changes: dict[str, ProjectRunHistoryChange] = Field(default_factory=dict)


class ProjectRunHistorySummary(BaseModel):
    total_runs: int = 0
    completed_runs: int = 0
    failed_runs: int = 0
    cancelled_runs: int = 0
    degraded_runs: int = 0
    active_runs: int = 0
    synthesizing_runs: int = 0
    total_activity: int = 0
    total_communications: int = 0
    total_model_calls: int = 0
    total_memory_used: int = 0
    total_execution_duration: float | None = None
    total_evidence_refs: int | None = None


class ProjectRunHistoryTrend(BaseModel):
    increased: int = 0
    decreased: int = 0
    unchanged: int = 0
    not_comparable: int = 0
    latest_delta: float | None = None
    latest_percentage_change: float | None = None
    latest_direction: str | None = None
    comparable: bool = False


class ProjectRunHistoryResponse(BaseModel):
    project_id: str
    note: str
    runs: list[ProjectRunHistoryRun] = Field(default_factory=list)
    summary: ProjectRunHistorySummary
    trends: dict[str, ProjectRunHistoryTrend] = Field(default_factory=dict)
    state_distribution: dict[str, int] = Field(default_factory=dict)
    sort_by: str = "started_at"
    order: str = "desc"
    filtered_count: int = 0
    limit: int = 20
    offset: int = 0


class ProjectRunAnalyticsSummary(BaseModel):
    project_id: str
    total_runs: int = 0
    completed_runs: int = 0
    failed_runs: int = 0
    cancelled_runs: int = 0
    degraded_runs: int = 0
    active_runs: int = 0
    synthesizing_runs: int = 0
    activity_count: int = 0
    communication_count: int = 0
    conversation_count: int = 0
    exploration_count: int = 0
    proposal_count: int = 0
    critique_count: int = 0
    steer_count: int = 0
    memory_stored: int = 0
    memory_used: int = 0
    model_calls: int = 0
    model_tokens: int | None = None
    model_cost: float | None = None
    model_latency: float | None = None
    execution_count: int | None = None
    execution_duration: float | None = None
    evidence_refs: int | None = None
    candidate_count: int = 0


class ProjectRunAnalyticsRun(BaseModel):
    run_id: str
    question: str
    state: str
    started_at: str | None = None
    completed_at: str | None = None
    duration: float | None = None
    agent_count: int = 0
    live: bool = False
    terminal: bool = False
    activity_count: int = 0
    communications: int = 0
    memory_used: int = 0
    memory_stored: int = 0
    model_calls: int = 0
    model_tokens: int | None = None
    model_cost: float | None = None
    model_latency: float | None = None
    execution_count: int | None = None
    execution_duration: float | None = None
    evidence_refs: int | None = None
    candidate_count: int = 0
    conversation_count: int = 0
    exploration_count: int = 0
    proposal_count: int = 0
    critique_count: int = 0
    steer_count: int = 0
    contribution_units: int = 0
    contribution_percentage: float | None = None
    decision_influence: bool | None = None
    changes: dict[str, ProjectRunHistoryChange] = Field(default_factory=dict)


class ProjectRunAnalyticsResponse(BaseModel):
    note: str
    project_id: str
    summary: ProjectRunAnalyticsSummary
    runs: list[ProjectRunAnalyticsRun] = Field(default_factory=list)
    trends: dict[str, ProjectRunHistoryTrend] = Field(default_factory=dict)
    state_distribution: dict[str, int] = Field(default_factory=dict)
    sort_by: str = "started_at"
    order: str = "desc"
    filtered_count: int = 0
    limit: int = 20
    offset: int = 0
    live: bool = False


class ProjectOverviewSummary(BaseModel):
    project_id: str
    total_runs: int = 0
    completed_runs: int = 0
    failed_runs: int = 0
    cancelled_runs: int = 0
    degraded_runs: int = 0
    active_runs: int = 0
    synthesizing_runs: int = 0
    agent_count: int = 0
    activity_count: int = 0
    communications: int = 0
    conversations: int = 0
    explorations: int = 0
    proposals: int = 0
    critiques: int = 0
    steer: int = 0
    memory_stored: int = 0
    memory_used: int = 0
    model_calls: int = 0
    model_tokens: int | None = None
    execution_count: int | None = None
    execution_duration: float | None = None
    evidence_refs: int | None = None
    candidate_count: int = 0


class ProjectOverviewAgent(BaseModel):
    agent_id: str
    run_count: int = 0
    activity_count: int = 0
    communications_sent: int = 0
    communications_received: int = 0
    memory_used: int = 0
    model_calls: int = 0
    execution_count: int | None = None
    execution_duration: float | None = None
    evidence_refs: int | None = None
    contribution_units: int = 0
    contribution_percentage: float | None = None
    decision_influence_count: int | None = None


class ProjectOverviewActivityItem(BaseModel):
    event_id: str | None = None
    run_id: str
    timestamp: str | None = None
    category: str
    title: str | None = None
    agent_id: str | None = None
    stage: str | None = None


class ProjectOverviewResponse(BaseModel):
    note: str
    project_id: str
    summary: ProjectOverviewSummary
    runs: list[ProjectRunAnalyticsRun] = Field(default_factory=list)
    agents: list[ProjectOverviewAgent] = Field(default_factory=list)
    activity: list[ProjectOverviewActivityItem] = Field(default_factory=list)
    trends: dict[str, ProjectRunHistoryTrend] = Field(default_factory=dict)
    state_distribution: dict[str, int] = Field(default_factory=dict)
    live: bool = False
    run_limit: int = 20
    agent_limit: int = 20
    filtered_run_count: int = 0


class DrilldownProject(BaseModel):
    project_id: str
    name: str | None = None


class DrilldownRun(BaseModel):
    run_id: str
    state: str
    question: str | None = None
    started_at: str | None = None
    completed_at: str | None = None
    duration: float | None = None
    live: bool = False
    terminal: bool = False
    agent_count: int = 0
    activity_count: int = 0
    communications: int = 0
    conversations: int = 0
    explorations: int = 0
    proposals: int = 0
    critiques: int = 0
    memory_used: int = 0
    memory_stored: int = 0
    model_calls: int = 0
    model_tokens: int | None = None
    execution_count: int | None = None
    execution_duration: float | None = None
    evidence_refs: int | None = None
    candidate_count: int = 0


class DrilldownAgent(BaseModel):
    agent_id: str
    role: str | None = None
    memory_scope: str | None = None
    activity_count: int = 0
    communications: int = 0
    communications_sent: int = 0
    communications_received: int = 0
    memory_stored: int = 0
    memory_used: int = 0
    model_calls: int = 0
    model_tokens: int | None = None
    model_cost: float | None = None
    model_latency: float | None = None
    execution_count: int | None = None
    execution_duration: float | None = None
    evidence_refs: int | None = None
    contribution_units: int = 0
    contribution_percentage: float | None = None
    decision_influence: bool | None = None


class DrilldownEvent(BaseModel):
    event_id: str | None = None
    type: str | None = None
    stage: str | None = None
    timestamp: str | None = None
    status: str | None = None
    title: str | None = None
    source_kind: str | None = None
    source_event_id: str | None = None
    agent_id: str | None = None
    role: str | None = None
    run_id: str | None = None
    related_ids: list[str] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)


class DrilldownRelated(BaseModel):
    evidence: list[str] | None = None
    candidate: list[str] | None = None
    communication: bool | None = None
    memory: list[str] | None = None
    performance: bool | None = None
    discussion: bool | None = None
    notes: list[str] = Field(default_factory=list)


class DrilldownSummary(BaseModel):
    activity_count: int = 0
    communications: int = 0
    memory_used: int = 0
    model_calls: int = 0
    model_tokens: int | None = None
    execution_count: int | None = None
    execution_duration: float | None = None
    evidence_refs: int | None = None
    contribution_units: int | None = None
    contribution_percentage: float | None = None
    decision_influence: bool | None = None
    agent_count: int | None = None
    run_count: int | None = None
    candidate_count: int | None = None


class DrilldownRunListItem(BaseModel):
    run_id: str
    question: str | None = None
    state: str | None = None
    started_at: str | None = None
    live: bool = False


class ObservabilityDrilldownResponse(BaseModel):
    note: str
    level: str
    project: DrilldownProject
    run: DrilldownRun | None = None
    agent: DrilldownAgent | None = None
    event: DrilldownEvent | None = None
    navigation: dict[str, str | None] = Field(default_factory=dict)
    summary: DrilldownSummary
    related: DrilldownRelated | None = None
    runs: list[DrilldownRunListItem] = Field(default_factory=list)
    agents: list[DrilldownAgent] = Field(default_factory=list)
    events: list[DrilldownEvent] = Field(default_factory=list)
    live: bool = False
    limit: int = 50
    offset: int = 0
    filtered_count: int = 0
    contribution_note: str | None = None
    impact_note: str | None = None
    event_note: str | None = None


class InvestigationProject(BaseModel):
    project_id: str
    name: str | None = None
    run_count: int | None = None
    selected_run_id: str | None = None
    selected_agent_id: str | None = None
    selected_event_id: str | None = None


class InvestigationAgent(DrilldownAgent):
    viewpoint: str | None = None


class InvestigationTimelineItem(BaseModel):
    event_id: str | None = None
    timestamp: str | None = None
    category: str | None = None
    title: str | None = None
    stage: str | None = None
    status: str | None = None
    type: str | None = None


class InvestigationRelatedLink(BaseModel):
    label: str
    href: str


class ObservabilityInvestigationResponse(BaseModel):
    note: str
    event_note: str | None = None
    level: str
    project: InvestigationProject
    run: DrilldownRun | None = None
    agent: InvestigationAgent | None = None
    event: DrilldownEvent | None = None
    related: DrilldownRelated | None = None
    related_links: list[InvestigationRelatedLink] = Field(default_factory=list)
    navigation: dict[str, str | None] = Field(default_factory=dict)
    runs: list[DrilldownRunListItem] = Field(default_factory=list)
    agents: list[DrilldownAgent] = Field(default_factory=list)
    timeline: list[InvestigationTimelineItem] = Field(default_factory=list)
    live: bool = False
    contribution_note: str | None = None
    impact_note: str | None = None


class TransparencyAgentListItem(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    activity_count: int = 0
    status: str | None = None


class TransparencyIdentity(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    memory_scope: str | None = None
    run_id: str
    status: str | None = None
    started_at: str | None = None


class TransparencyConfiguration(BaseModel):
    role: str | None = None
    viewpoint: str | None = None
    responsibilities: str | None = None
    expertise: list[str] = Field(default_factory=list)
    prompt_status: str = "Configured"
    prompt_note: str | None = None


class TransparencyMemoryRecord(BaseModel):
    memory_id: str | None = None
    kind: str
    timestamp: str | None = None
    memory_scope: str | None = None
    memory_type: str | None = None
    source_type: str | None = None
    memory_ids: list[str | None] | None = None
    memory_count: int | None = None
    event_id: str | None = None


class TransparencyCollectedItem(BaseModel):
    title: str
    source: str | None = None
    source_identifier: str | None = None
    evidence_reference_count: int | None = None
    evidence_references: list[str] = Field(default_factory=list)
    status: str | None = None
    timestamp: str | None = None
    event_id: str | None = None
    related_candidate_id: str | None = None


class TransparencySelected(BaseModel):
    identity: TransparencyIdentity
    configuration: TransparencyConfiguration
    memory: dict[str, Any]
    collected: list[TransparencyCollectedItem] = Field(default_factory=list)
    performance: dict[str, Any] = Field(default_factory=dict)
    contribution: dict[str, Any] = Field(default_factory=dict)
    impact: dict[str, Any] = Field(default_factory=dict)
    communications: dict[str, Any] = Field(default_factory=dict)
    activity_count: int = 0
    timeline: list[InvestigationTimelineItem] = Field(default_factory=list)


class TransparencyComparisonRow(BaseModel):
    agent_id: str
    role: str | None = None
    activity_count: int = 0
    communications: int = 0
    memory_used: int = 0
    model_calls: int = 0
    execution_count: int | None = None
    contribution_units: int = 0
    contribution_percentage: float | None = None
    decision_influence: bool | None = None


class TransparencyDocument(BaseModel):
    id: str
    filename: str | None = None
    document_type: str | None = None
    source_class: str | None = None
    created_at: str | None = None


class AgentTransparencyResponse(BaseModel):
    note: str
    prompt_note: str | None = None
    event_note: str | None = None
    contribution_note: str | None = None
    impact_note: str | None = None
    comparison_note: str | None = None
    project_id: str
    run: dict[str, Any]
    user_input: dict[str, Any]
    agents: list[TransparencyAgentListItem] = Field(default_factory=list)
    selected: TransparencySelected | None = None
    selected_event: InvestigationTimelineItem | None = None
    comparison: list[TransparencyComparisonRow] = Field(default_factory=list)
    communication_graph: dict[str, Any] = Field(default_factory=dict)
    communications: list[dict[str, Any]] = Field(default_factory=list)
    related_links: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False


class AgentProfileIdentity(BaseModel):
    project_id: str
    run_id: str
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    responsibilities: str | None = None
    status: str | None = None
    memory_scope: str | None = None


class AgentProfileConfiguration(BaseModel):
    model: str | None = None
    provider: str | None = None
    model_identifier: str | None = None
    temperature: float | None = None
    memory_scope: str | None = None
    capabilities: list[str] = Field(default_factory=list)
    configuration_status: str = "Configured"
    prompt_status: str = "Configured"
    prompt_note: str | None = None


class AgentProfileActivity(BaseModel):
    activity_count: int = 0
    communications_sent: int = 0
    communications_received: int = 0
    memory_stored: int = 0
    memory_used: int = 0
    model_calls: int = 0
    execution_count: int | None = None
    execution_duration: float | None = None
    evidence_refs: int | None = None
    proposal_count: int = 0
    critique_count: int = 0


class AgentProfileContribution(BaseModel):
    units: int = 0
    percentage: float | None = None
    decision_influence: bool | None = None


class AgentProfileImpact(BaseModel):
    findings: int = 0
    evidence_refs: int | None = None
    proposals: int = 0
    linked_candidates: int = 0
    decision_influence: bool | None = None


class AgentProfileMemory(BaseModel):
    memory_scope: str | None = None
    stored: int = 0
    used: int = 0
    retrieval_count: int = 0
    memory_ids: list[str] = Field(default_factory=list)


class AgentProfileCommunications(BaseModel):
    sent: int = 0
    received: int = 0
    total: int = 0
    communication_ids: list[str] = Field(default_factory=list)
    peer_communication: bool = False


class AgentProfileResponse(BaseModel):
    note: str
    prompt_note: str | None = None
    event_note: str | None = None
    contribution_note: str | None = None
    impact_note: str | None = None
    project_id: str
    run: dict[str, Any]
    identity: AgentProfileIdentity
    configuration: AgentProfileConfiguration
    activity: AgentProfileActivity
    contribution: AgentProfileContribution
    impact: AgentProfileImpact
    memory: AgentProfileMemory
    communications: AgentProfileCommunications
    event: InvestigationTimelineItem | None = None
    timeline: list[InvestigationTimelineItem] = Field(default_factory=list)
    related_links: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False


class AgentActivityItem(BaseModel):
    event_id: str | None = None
    event_type: str | None = None
    category: str | None = None
    stage: str | None = None
    timestamp: str | None = None
    status: str | None = None
    title: str | None = None
    source_kind: str | None = None
    source_event_id: str | None = None


class AgentActivityListItem(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    memory_scope: str | None = None
    activity_count: int = 0
    communication_count: int = 0
    exploration_count: int = 0
    proposal_count: int = 0
    critique_count: int = 0
    execution_count: int | None = None
    memory_stored: int = 0
    memory_used: int = 0
    model_calls: int = 0
    contribution_units: int = 0
    contribution_percentage: float | None = None
    decision_influence: bool | None = None
    decision_influence_count: int | None = None
    current_activity: AgentActivityItem | None = None


class AgentActivityResearchItem(BaseModel):
    event_id: str | None = None
    timestamp: str | None = None
    exploration_type: str | None = None
    evidence_reference_count: int | None = None
    candidate_id: str | None = None
    evidence_references: list[str] = Field(default_factory=list)
    title: str | None = None


class AgentActivitySelected(BaseModel):
    identity: AgentProfileIdentity
    configuration: AgentProfileConfiguration
    current_activity: AgentActivityItem | None = None
    empty_activity: str | None = None
    empty_memory: str | None = None
    empty_research: str | None = None
    timeline: list[AgentActivityItem] = Field(default_factory=list)
    memory: dict[str, Any] = Field(default_factory=dict)
    research: list[AgentActivityResearchItem] = Field(default_factory=list)
    communications: dict[str, Any] = Field(default_factory=dict)
    contribution: dict[str, Any] = Field(default_factory=dict)
    impact: dict[str, Any] = Field(default_factory=dict)


class AgentActivityWorkspaceResponse(BaseModel):
    note: str
    prompt_note: str | None = None
    event_note: str | None = None
    memory_note: str | None = None
    communication_note: str | None = None
    contribution_note: str | None = None
    impact_note: str | None = None
    empty_activity: str | None = None
    empty_graph: str | None = None
    empty_agents: str | None = None
    empty_memory: str | None = None
    empty_research: str | None = None
    project_id: str
    run: dict[str, Any]
    agents: list[AgentActivityListItem] = Field(default_factory=list)
    selected: AgentActivitySelected | None = None
    selected_event: AgentActivityItem | None = None
    collaboration: dict[str, Any] = Field(default_factory=dict)
    related_links: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    limit: int | None = None
    offset: int | None = None


class CollaborationAgentCard(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    activity_count: int = 0
    communication_sent: int | None = None
    communication_received: int | None = None
    communication_total: int | None = None
    peer_count: int = 0
    memory_stored: int = 0
    memory_used: int = 0
    model_calls: int = 0
    execution_count: int | None = None
    contribution_units: int = 0
    contribution_percentage: float | None = None
    decision_influence: bool | None = None


class CollaborationCommunication(BaseModel):
    communication_id: str | None = None
    timestamp: str | None = None
    sender_agent_id: str | None = None
    receiver_agent_id: str | None = None
    communication_type: str | None = None
    related_event_id: str | None = None
    source_kind: str | None = None
    source_event_id: str | None = None
    note: str | None = None


class CollaborationEdge(BaseModel):
    sender_agent_id: str
    receiver_agent_id: str
    count: int = 1
    communication_id: str | None = None
    communication_type: str | None = None
    timestamp: str | None = None
    related_event_id: str | None = None


class AgentCollaborationResponse(BaseModel):
    note: str
    communication_note: str | None = None
    graph_note: str | None = None
    empty_graph: str | None = None
    empty_agents: str | None = None
    empty_communications: str | None = None
    project_id: str
    run: dict[str, Any]
    agents: list[CollaborationAgentCard] = Field(default_factory=list)
    selected_agent: CollaborationAgentCard | None = None
    communications: list[CollaborationCommunication] = Field(default_factory=list)
    collaboration: dict[str, Any] = Field(default_factory=dict)
    selected_communication: CollaborationCommunication | None = None
    selected_event: AgentActivityItem | None = None
    related_links: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False


class ConversationTimelineItem(BaseModel):
    id: str
    timestamp: str | None = None
    category: str | None = None
    type: str | None = None
    stage: str | None = None
    status: str | None = None
    title: str | None = None
    agent_id: str | None = None
    role: str | None = None
    source_kind: str | None = None
    source_event_id: str | None = None
    communication_id: str | None = None
    related_agent_id: str | None = None
    related_event_id: str | None = None
    related_candidate_id: str | None = None
    related_memory_id: str | None = None
    communication_type: str | None = None
    evidence_reference_count: int | None = None
    sender_agent_id: str | None = None
    receiver_agent_id: str | None = None


class ConversationTimelineAgent(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    activity_count: int = 0
    communication_count: int = 0
    memory_stored: int = 0
    memory_used: int = 0


class AgentConversationTimelineResponse(BaseModel):
    note: str
    event_note: str | None = None
    communication_note: str | None = None
    memory_note: str | None = None
    evidence_note: str | None = None
    empty: str | None = None
    empty_communication: str | None = None
    empty_agents: str | None = None
    project_id: str
    run: dict[str, Any]
    agents: list[ConversationTimelineAgent] = Field(default_factory=list)
    selected_agent: ConversationTimelineAgent | None = None
    categories: list[str] = Field(default_factory=list)
    timeline: list[ConversationTimelineItem] = Field(default_factory=list)
    selected_event: ConversationTimelineItem | None = None
    related_links: list[InvestigationRelatedLink] = Field(default_factory=list)
    has_final_result: bool = False
    live: bool = False
    empty_state: str | None = None
    limit: int | None = None
    offset: int | None = None
    total: int | None = None


class ResearchActivityItem(BaseModel):
    event_id: str
    timestamp: str | None = None
    event_type: str | None = None
    category: str | None = None
    title: str | None = None
    stage: str | None = None
    status: str | None = None
    agent_id: str | None = None
    source_kind: str | None = None
    source_event_id: str | None = None
    evidence_reference_count: int | None = None
    evidence_reference_ids: list[str] = Field(default_factory=list)
    source_ids: list[str] = Field(default_factory=list)
    related_memory_id: str | None = None
    related_candidate_id: str | None = None
    context_source_count: int | None = None


class ResearchSourceItem(BaseModel):
    source_id: str
    source_kind: str | None = None
    source_type: str | None = None
    source_event_id: str | None = None
    timestamp: str | None = None
    reference_count: int | None = None


class ResearchEvidenceItem(BaseModel):
    evidence_id: str
    source_kind: str | None = None
    source_id: str | None = None
    related_event_id: str | None = None
    timestamp: str | None = None
    count: int | None = None


class ResearchMemoryItem(BaseModel):
    memory_id: str | None = None
    timestamp: str | None = None
    scope: str | None = None
    memory_type: str | None = None
    source_type: str | None = None
    related_research_event_id: str | None = None
    retrieval_count: int | None = None
    kind: str | None = None


class ResearchCommunicationItem(BaseModel):
    communication_id: str | None = None
    timestamp: str | None = None
    sender_agent_id: str | None = None
    receiver_agent_id: str | None = None
    communication_type: str | None = None
    related_event_id: str | None = None
    note: str | None = None


class ResearchDecisionItem(BaseModel):
    kind: str | None = None
    related_id: str | None = None
    related_event_id: str | None = None
    timestamp: str | None = None
    note: str | None = None


class ResearchAgentCard(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    memory_scope: str | None = None
    research_activity_count: int = 0
    evidence_reference_count: int | None = None
    source_reference_count: int | None = None
    memory_stored: int = 0
    memory_used: int = 0


class ResearchSummary(BaseModel):
    research_activity_count: int = 0
    research_event_count: int = 0
    evidence_reference_count: int | None = None
    source_reference_count: int | None = None
    first_research_at: str | None = None
    last_research_at: str | None = None


class AgentResearchTransparencyResponse(BaseModel):
    note: str
    event_note: str | None = None
    evidence_note: str | None = None
    memory_note: str | None = None
    communication_note: str | None = None
    decision_note: str | None = None
    empty_agent: str | None = None
    empty_research: str | None = None
    empty_evidence: str | None = None
    empty_source: str | None = None
    empty_agents: str | None = None
    project_id: str
    run: dict[str, Any]
    agents: list[ResearchAgentCard] = Field(default_factory=list)
    selected_agent: ResearchAgentCard | None = None
    summary: ResearchSummary | None = None
    research_activities: list[ResearchActivityItem] = Field(default_factory=list)
    sources: list[ResearchSourceItem] = Field(default_factory=list)
    evidence_references: list[ResearchEvidenceItem] = Field(default_factory=list)
    memory_relationships: list[ResearchMemoryItem] = Field(default_factory=list)
    communication_relationships: list[ResearchCommunicationItem] = Field(default_factory=list)
    decision_relationships: list[ResearchDecisionItem] = Field(default_factory=list)
    selected_event: ResearchActivityItem | None = None
    selected_source: ResearchSourceItem | None = None
    related_links: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    empty_state: str | None = None
    limit: int | None = None
    offset: int | None = None
    total: int | None = None


class MemoryTransparencyRecord(BaseModel):
    memory_id: str
    agent_id: str
    run_id: str | None = None
    project_id: str
    timestamp: str | None = None
    created_at: str | None = None
    scope: str | None = None
    memory_type: str | None = None
    source_type: str | None = None
    related_event_id: str | None = None
    related_source_id: str | None = None
    stored: bool | None = None
    used_count: int | None = None
    retrieval_count: int | None = None


class MemoryRetrievalItem(BaseModel):
    event_id: str
    timestamp: str | None = None
    agent_id: str | None = None
    memory_ids: list[str] = Field(default_factory=list)
    retrieval_count: int | None = None
    stage: str | None = None
    status: str | None = None
    source_kind: str | None = None
    category: str | None = None


class MemoryTimelineItem(BaseModel):
    timestamp: str | None = None
    category: str | None = None
    event_id: str | None = None
    memory_ids: list[str] = Field(default_factory=list)
    stage: str | None = None
    status: str | None = None
    memory_id: str | None = None


class MemoryResearchLink(BaseModel):
    research_event_id: str | None = None
    source_id: str | None = None
    timestamp: str | None = None
    evidence_reference_count: int | None = None
    memory_id: str | None = None
    note: str | None = None


class MemoryCommunicationLink(BaseModel):
    communication_id: str | None = None
    timestamp: str | None = None
    sender_agent_id: str | None = None
    receiver_agent_id: str | None = None
    communication_type: str | None = None
    related_event_id: str | None = None
    note: str | None = None


class MemoryAgentCard(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    memory_scope: str | None = None
    memory_count: int = 0
    memory_stored_count: int | None = None
    memory_used_count: int | None = None
    memory_retrieval_count: int | None = None


class MemorySummary(BaseModel):
    memory_stored_count: int | None = None
    memory_retrieval_count: int | None = None
    memory_used_count: int | None = None
    memory_scope: str | None = None
    memory_record_count: int | None = None


class AgentMemoryTransparencyResponse(BaseModel):
    note: str
    memory_note: str | None = None
    communication_note: str | None = None
    event_note: str | None = None
    ownership_note: str | None = None
    related_note: str | None = None
    empty_agents: str | None = None
    empty_activity: str | None = None
    empty_retrieval: str | None = None
    empty_stored_no_retrieval: str | None = None
    empty_retrieval_no_stored: str | None = None
    project_id: str
    run: dict[str, Any]
    agents: list[MemoryAgentCard] = Field(default_factory=list)
    selected_agent: MemoryAgentCard | None = None
    summary: MemorySummary | None = None
    records: list[MemoryTransparencyRecord] = Field(default_factory=list)
    retrievals: list[MemoryRetrievalItem] = Field(default_factory=list)
    timeline: list[MemoryTimelineItem] = Field(default_factory=list)
    research_relationships: list[MemoryResearchLink] = Field(default_factory=list)
    communication_relationships: list[MemoryCommunicationLink] = Field(default_factory=list)
    selected_memory: MemoryTransparencyRecord | None = None
    selected_event: MemoryRetrievalItem | None = None
    related_links: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    empty_state: str | None = None
    limit: int | None = None
    offset: int | None = None
    total: int | None = None


class PerformanceAgentCard(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    activity_count: int | None = None
    contribution_units: int | None = None
    contribution_percentage: float | None = None


class PerformanceComparisonRow(BaseModel):
    agent_id: str
    role: str | None = None
    activity_count: int | None = None
    exploration_count: int | None = None
    proposal_count: int | None = None
    critique_count: int | None = None
    communications_sent: int | None = None
    communications_received: int | None = None
    memory_stored: int | None = None
    memory_used: int | None = None
    contribution_units: int | None = None
    contribution_percentage: float | None = None
    decision_influence: bool | None = None
    finding_count: int | None = None
    model_calls: int | None = None
    execution_count: int | None = None


class AgentPerformanceTransparencyResponse(BaseModel):
    note: str
    event_note: str | None = None
    contribution_note: str | None = None
    impact_note: str | None = None
    comparison_note: str | None = None
    result_note: str | None = None
    live_note: str | None = None
    score_unavailable: str | None = None
    percentage_unavailable: str | None = None
    empty_select: str | None = None
    empty_performance: str | None = None
    empty_contribution: str | None = None
    empty_impact: str | None = None
    empty_agents: str | None = None
    project_id: str
    run: dict[str, Any]
    agents: list[PerformanceAgentCard] = Field(default_factory=list)
    selected_agent: PerformanceAgentCard | None = None
    overview: dict[str, Any] | None = None
    performance: dict[str, Any] | None = None
    performance_score: float | None = None
    contribution: dict[str, Any] | None = None
    impact: dict[str, Any] | None = None
    breakdown: dict[str, Any] | None = None
    comparison: list[PerformanceComparisonRow] = Field(default_factory=list)
    comparison_note_text: str | None = None
    selected_event: dict[str, Any] | None = None
    final_result: dict[str, Any] | None = None
    related_links: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    empty_state: str | None = None
    empty_performance_state: str | None = None
    empty_contribution_state: str | None = None
    empty_impact_state: str | None = None
    percentage_note: str | None = None
    identity: dict[str, Any] | None = None
    configuration: dict[str, Any] | None = None


class DecisionAgentCard(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    proposal_count: int | None = None
    critique_count: int | None = None
    votes_cast: int | None = None
    decision_influence: bool | None = None


class DecisionComparisonRow(BaseModel):
    agent_id: str
    role: str | None = None
    proposal_count: int | None = None
    critique_count: int | None = None
    votes_cast: int | None = None
    contribution_units: int | None = None
    contribution_percentage: float | None = None
    decision_influence: bool | None = None


class AgentDecisionTransparencyResponse(BaseModel):
    note: str
    event_note: str | None = None
    contribution_note: str | None = None
    impact_note: str | None = None
    comparison_note: str | None = None
    result_note: str | None = None
    participation_note: str | None = None
    critique_note: str | None = None
    judge_note: str | None = None
    live_note: str | None = None
    live_records_note: str | None = None
    empty_select: str | None = None
    empty_activity: str | None = None
    empty_proposals: str | None = None
    empty_critiques: str | None = None
    empty_votes: str | None = None
    empty_votes_run: str | None = None
    empty_result: str | None = None
    empty_agents: str | None = None
    project_id: str
    run: dict[str, Any]
    agents: list[DecisionAgentCard] = Field(default_factory=list)
    selected_agent: DecisionAgentCard | None = None
    overview: dict[str, Any] | None = None
    proposals: list[dict[str, Any]] = Field(default_factory=list)
    critiques: list[dict[str, Any]] = Field(default_factory=list)
    votes: list[dict[str, Any]] = Field(default_factory=list)
    timeline: list[dict[str, Any]] = Field(default_factory=list)
    contribution: dict[str, Any] | None = None
    impact: dict[str, Any] | None = None
    comparison: list[DecisionComparisonRow] = Field(default_factory=list)
    selected_event: dict[str, Any] | None = None
    selected_candidate: dict[str, Any] | None = None
    final_result: dict[str, Any] | None = None
    related_links: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    empty_state: str | None = None
    empty_activity_state: str | None = None
    empty_proposals_state: str | None = None
    empty_critiques_state: str | None = None
    empty_votes_state: str | None = None
    identity: dict[str, Any] | None = None
    vote_telemetry_available: bool = False


class EvidenceAgentCard(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    memory_scope: str | None = None
    research_activity_count: int | None = None
    source_count: int | None = None
    evidence_reference_count: int | None = None
    memory_stored: int | None = None
    memory_used: int | None = None


class EvidenceSummary(BaseModel):
    research_activity_count: int | None = None
    source_count: int | None = None
    evidence_reference_count: int | None = None
    memory_count: int | None = None
    communication_count: int | None = None
    first_research_at: str | None = None
    last_research_at: str | None = None


class EvidenceMemoryRecord(BaseModel):
    memory_id: str | None = None
    timestamp: str | None = None
    scope: str | None = None
    memory_type: str | None = None
    source_type: str | None = None
    related_event_id: str | None = None
    retrieval_count: int | None = None
    used_count: int | None = None
    kind: str | None = None


class EvidenceTimelineItem(BaseModel):
    timestamp: str | None = None
    category: str | None = None
    event_id: str | None = None
    agent_id: str | None = None
    source_id: str | None = None
    evidence_id: str | None = None
    memory_id: str | None = None
    communication_id: str | None = None
    related_event_id: str | None = None
    title: str | None = None
    event_type: str | None = None
    source_kind: str | None = None
    evidence_reference_count: int | None = None
    source_count: int | None = None


class AgentEvidenceTransparencyResponse(BaseModel):
    note: str
    event_note: str | None = None
    evidence_note: str | None = None
    memory_note: str | None = None
    communication_note: str | None = None
    decision_note: str | None = None
    live_note: str | None = None
    empty_agent: str | None = None
    empty_research: str | None = None
    empty_evidence: str | None = None
    empty_source: str | None = None
    empty_memory: str | None = None
    empty_communication: str | None = None
    empty_agents: str | None = None
    project_id: str
    run: dict[str, Any]
    agents: list[EvidenceAgentCard] = Field(default_factory=list)
    selected_agent: EvidenceAgentCard | None = None
    summary: EvidenceSummary | None = None
    research_activities: list[ResearchActivityItem] = Field(default_factory=list)
    sources: list[ResearchSourceItem] = Field(default_factory=list)
    evidence_references: list[ResearchEvidenceItem] = Field(default_factory=list)
    memory_records: list[EvidenceMemoryRecord] = Field(default_factory=list)
    communications: list[ResearchCommunicationItem] = Field(default_factory=list)
    timeline: list[EvidenceTimelineItem] = Field(default_factory=list)
    decision_relationships: list[ResearchDecisionItem] = Field(default_factory=list)
    selected_event: ResearchActivityItem | None = None
    selected_source: ResearchSourceItem | None = None
    selected_evidence: ResearchEvidenceItem | None = None
    related_links: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    empty_state: str | None = None
    limit: int | None = None
    offset: int | None = None
    total: int | None = None


class ExecutionAgentCard(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    execution_count: int | None = None
    model_call_count: int | None = None
    duration_ms: float | None = None


class ExecutionSummary(BaseModel):
    execution_count: int | None = None
    execution_start: str | None = None
    execution_end: str | None = None
    duration: float | None = None
    event_count: int | None = None
    model_call_count: int | None = None
    research_count: int | None = None
    communication_count: int | None = None


class ExecutionRecord(BaseModel):
    event_id: str
    timestamp: str | None = None
    agent_id: str | None = None
    status: str | None = None
    duration_ms: float | int | None = None
    event_type: str | None = None


class ExecutionModelCall(BaseModel):
    model_call_id: str
    agent_id: str | None = None
    timestamp: str | None = None
    model: str | None = None
    related_event_id: str | None = None


class ExecutionResearchItem(BaseModel):
    event_id: str
    timestamp: str | None = None
    event_type: str | None = None
    title: str | None = None
    evidence_reference_count: int | None = None
    source_reference_count: int | None = None
    related_event_id: str | None = None


class ExecutionTimelineItem(BaseModel):
    timestamp: str | None = None
    category: str | None = None
    event_type: str | None = None
    title: str | None = None
    event_id: str | None = None
    agent_id: str | None = None
    status: str | None = None
    duration_ms: float | int | None = None
    related_event_id: str | None = None
    evidence_reference_count: int | None = None
    source_reference_count: int | None = None
    note: str | None = None


class ExecutionComparisonRow(BaseModel):
    agent_id: str
    role: str | None = None
    execution_count: int | None = None
    model_calls: int | None = None


class AgentExecutionTransparencyResponse(BaseModel):
    note: str
    event_note: str | None = None
    model_note: str | None = None
    privacy_note: str | None = None
    live_note: str | None = None
    empty_select: str | None = None
    empty_execution: str | None = None
    empty_model: str | None = None
    empty_research: str | None = None
    empty_communication: str | None = None
    empty_agents: str | None = None
    empty_result: str | None = None
    project_id: str
    run: dict[str, Any]
    agents: list[ExecutionAgentCard] = Field(default_factory=list)
    selected_agent: ExecutionAgentCard | None = None
    summary: ExecutionSummary | None = None
    executions: list[ExecutionRecord] = Field(default_factory=list)
    model_calls: list[ExecutionModelCall] = Field(default_factory=list)
    research_activities: list[ExecutionResearchItem] = Field(default_factory=list)
    communications: list[ResearchCommunicationItem] = Field(default_factory=list)
    timeline: list[ExecutionTimelineItem] = Field(default_factory=list)
    comparison: list[ExecutionComparisonRow] = Field(default_factory=list)
    selected_event: ExecutionTimelineItem | None = None
    final_result: dict[str, Any] | None = None
    related_links: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    empty_state: str | None = None
    limit: int | None = None
    offset: int | None = None
    total: int | None = None


class TrustAgentCard(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    trust_score: float | int | None = None
    ledger_matched: int | None = None


class TrustSummary(BaseModel):
    trust_score: float | int | None = None
    trust_status: str | None = None
    reliability_status: str | None = None
    verification_count: int | None = None
    validation_count: int | None = None
    supported: int | None = None
    unsupported: int | None = None
    contradicted: int | None = None
    finding_count: int | None = None
    referenced_source_count: int | None = None


class TrustTimelineItem(BaseModel):
    timestamp: str | None = None
    category: str | None = None
    event_type: str | None = None
    title: str | None = None
    event_id: str | None = None
    agent_id: str | None = None
    scope: str | None = None
    note: str | None = None
    related_event_id: str | None = None


class AgentTrustTransparencyResponse(BaseModel):
    note: str
    event_note: str | None = None
    privacy_note: str | None = None
    evidence_note: str | None = None
    related_note: str | None = None
    live_note: str | None = None
    empty_select: str | None = None
    empty_trust: str | None = None
    empty_validation: str | None = None
    empty_verification: str | None = None
    empty_agents: str | None = None
    empty_result: str | None = None
    project_id: str
    run: dict[str, Any]
    agents: list[TrustAgentCard] = Field(default_factory=list)
    selected_agent: TrustAgentCard | None = None
    summary: TrustSummary | None = None
    run_trust_gate: dict[str, Any] | None = None
    verification: dict[str, Any] | None = None
    validations: list[dict[str, Any]] = Field(default_factory=list)
    referenced_sources: list[dict[str, Any]] = Field(default_factory=list)
    decision_relationships: list[dict[str, Any]] = Field(default_factory=list)
    communications: list[ResearchCommunicationItem] = Field(default_factory=list)
    timeline: list[TrustTimelineItem] = Field(default_factory=list)
    selected_event: TrustTimelineItem | None = None
    final_result: dict[str, Any] | None = None
    related_links: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    empty_state: str | None = None
    limit: int | None = None
    offset: int | None = None
    total: int | None = None


class ContributionAgentCard(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    units: float | int | None = None
    percentage: float | int | None = None


class ContributionSummary(BaseModel):
    units: float | int | None = None
    percentage: float | int | None = None
    percentage_note: str | None = None
    meaningful_event_count: int | None = None
    evidence_reference_count: int | None = None
    proposal_count: int | None = None
    critique_count: int | None = None
    votes_cast: int | None = None


class ContributionActivityInputs(BaseModel):
    meaningful_event_count: int | None = None
    event_types: dict[str, int] = Field(default_factory=dict)
    evidence_ref_count: int | None = None
    proposal_count: int | None = None
    critique_count: int | None = None
    note: str | None = None


class ContributionEvidenceBlock(BaseModel):
    evidence_reference_count: int | None = None
    source_count: int | None = None
    context_pack_count: int | None = None
    finding_count: int | None = None
    note: str | None = None


class ContributionEventRef(BaseModel):
    event_id: str | None = None
    timestamp: str | None = None
    event_type: str | None = None
    note: str | None = None


class ContributionVoting(BaseModel):
    votes_cast: int | None = None
    note: str | None = None
    empty: str | None = None


class ContributionVerification(BaseModel):
    finding_count: int | None = None
    ledger_matched: int | None = None
    supported: int | None = None
    unsupported: int | None = None
    contradicted: int | None = None


class ContributionDecision(BaseModel):
    decision_influence: bool | None = None
    proven: bool | None = None
    selected_candidate_count: int | None = None
    selected_candidate_ids: list[str] = Field(default_factory=list)
    linked_candidate_count: int | None = None
    note: str | None = None


class ContributionComparisonRow(BaseModel):
    agent_id: str
    role: str | None = None
    units: float | int | None = None
    percentage: float | int | None = None
    selected: bool = False


class ContributionTimelineItem(BaseModel):
    timestamp: str | None = None
    category: str | None = None
    event_type: str | None = None
    title: str | None = None
    event_id: str | None = None
    agent_id: str | None = None
    note: str | None = None
    related_event_id: str | None = None


class AgentContributionTransparencyResponse(BaseModel):
    note: str
    event_note: str | None = None
    privacy_note: str | None = None
    evidence_note: str | None = None
    related_note: str | None = None
    influence_note: str | None = None
    addend_note: str | None = None
    formula: str | None = None
    live_note: str | None = None
    empty_select: str | None = None
    empty_contribution: str | None = None
    empty_voting: str | None = None
    empty_voting_agent: str | None = None
    empty_verification: str | None = None
    empty_percentage: str | None = None
    empty_agents: str | None = None
    empty_result: str | None = None
    project_id: str
    run: dict[str, Any]
    agents: list[ContributionAgentCard] = Field(default_factory=list)
    selected_agent: ContributionAgentCard | None = None
    summary: ContributionSummary | None = None
    activity_inputs: ContributionActivityInputs | None = None
    evidence: ContributionEvidenceBlock | None = None
    proposals: list[ContributionEventRef] = Field(default_factory=list)
    critiques: list[ContributionEventRef] = Field(default_factory=list)
    voting: ContributionVoting | None = None
    verification: ContributionVerification | None = None
    decision: ContributionDecision | None = None
    comparison: list[ContributionComparisonRow] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    timeline: list[ContributionTimelineItem] = Field(default_factory=list)
    selected_event: ContributionTimelineItem | None = None
    final_result: dict[str, Any] | None = None
    related_links: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    empty_state: str | None = None
    limit: int | None = None
    offset: int | None = None
    total: int | None = None


class ImpactAgentCard(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    findings_count: int | None = None
    proposal_count: int | None = None
    critique_count: int | None = None
    decision_influence: bool | None = None


class ImpactObservable(BaseModel):
    findings_count: int | None = None
    proposal_count: int | None = None
    critique_count: int | None = None
    linked_candidate_count: int | None = None
    linked_candidate_ids: list[str] = Field(default_factory=list)
    selected_candidate_count: int | None = None
    selected_candidate_ids: list[str] = Field(default_factory=list)
    evidence_ref_count: int | None = None
    unique_evidence_refs: int | None = None
    evidence_refs: list[str] = Field(default_factory=list)


class ImpactInfluence(BaseModel):
    decision_influence: bool | None = None
    decision_influence_label: str | None = None
    note: str | None = None
    empty: str | None = None


class ImpactContribution(BaseModel):
    contribution_units: float | int | None = None
    contribution_percentage: float | int | None = None
    percentage_note: str | None = None
    meaningful_event_count: int | None = None
    evidence_ref_count: int | None = None
    proposal_count: int | None = None
    critique_count: int | None = None
    verification: dict[str, Any] | None = None
    note: str | None = None


class ImpactEvidenceBlock(BaseModel):
    evidence_ref_count: int | None = None
    unique_evidence_refs: int | None = None
    evidence_refs: list[str] = Field(default_factory=list)
    note: str | None = None


class ImpactResearchBlock(BaseModel):
    research_activity_count: int | None = None
    source_count: int | None = None
    evidence_reference_count: int | None = None
    note: str | None = None


class ImpactMemoryBlock(BaseModel):
    memory_count: int | None = None
    memory_stored_count: int | None = None
    note: str | None = None


class ImpactProposalItem(BaseModel):
    event_id: str | None = None
    agent_id: str | None = None
    timestamp: str | None = None
    event_type: str | None = None
    candidate_id: str | None = None
    status: str | None = None
    related_event_id: str | None = None
    note: str | None = None


class ImpactVoting(BaseModel):
    votes_cast: int | None = None
    agent_identity_proven: bool | None = None
    note: str | None = None
    empty: str | None = None


class ImpactRelatedRecord(BaseModel):
    kind: str | None = None
    event_id: str | None = None
    timestamp: str | None = None
    candidate_id: str | None = None
    note: str | None = None


class ImpactComparisonRow(BaseModel):
    agent_id: str
    role: str | None = None
    findings_count: int | None = None
    proposal_count: int | None = None
    decision_influence: bool | None = None
    contribution_units: float | int | None = None
    selected: bool = False


class ImpactTimelineItem(BaseModel):
    timestamp: str | None = None
    category: str | None = None
    event_type: str | None = None
    title: str | None = None
    event_id: str | None = None
    agent_id: str | None = None
    note: str | None = None
    related_event_id: str | None = None
    candidate_id: str | None = None


class ImpactSelectedCandidate(BaseModel):
    candidate_id: str
    status: str | None = None
    note: str | None = None


class AgentImpactTransparencyResponse(BaseModel):
    note: str
    event_note: str | None = None
    privacy_note: str | None = None
    evidence_note: str | None = None
    memory_note: str | None = None
    related_note: str | None = None
    influence_note: str | None = None
    contribution_note: str | None = None
    live_note: str | None = None
    empty_select: str | None = None
    empty_impact: str | None = None
    empty_influence: str | None = None
    empty_voting: str | None = None
    empty_voting_agent: str | None = None
    empty_percentage: str | None = None
    empty_agents: str | None = None
    empty_result: str | None = None
    project_id: str
    run: dict[str, Any]
    agents: list[ImpactAgentCard] = Field(default_factory=list)
    selected_agent: ImpactAgentCard | None = None
    observable_impact: ImpactObservable | None = None
    decision_influence: ImpactInfluence | None = None
    contribution: ImpactContribution | None = None
    evidence: ImpactEvidenceBlock | None = None
    research: ImpactResearchBlock | None = None
    memory: ImpactMemoryBlock | None = None
    proposals: list[ImpactProposalItem] = Field(default_factory=list)
    critiques: list[ImpactProposalItem] = Field(default_factory=list)
    voting: ImpactVoting | None = None
    related_records: list[ImpactRelatedRecord] = Field(default_factory=list)
    communications: list[ResearchCommunicationItem] = Field(default_factory=list)
    comparison: list[ImpactComparisonRow] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    performance_activity_count: int | None = None
    timeline: list[ImpactTimelineItem] = Field(default_factory=list)
    selected_event: ImpactTimelineItem | None = None
    selected_candidate: ImpactSelectedCandidate | None = None
    final_result: dict[str, Any] | None = None
    related_links: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    empty_state: str | None = None
    limit: int | None = None
    offset: int | None = None
    total: int | None = None


class OverviewAgentCard(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    activity_count: int | None = None
    communication_count: int | None = None
    contribution_units: float | int | None = None
    decision_influence: bool | None = None


class OverviewAgentHeader(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    responsibilities: str | None = None
    status: str | None = None
    memory_scope: str | None = None


class OverviewTimelineItem(BaseModel):
    timestamp: str | None = None
    category: str | None = None
    event_type: str | None = None
    title: str | None = None
    event_id: str | None = None
    agent_id: str | None = None
    note: str | None = None
    related_event_id: str | None = None


class AgentObservabilityOverviewResponse(BaseModel):
    note: str
    privacy_note: str | None = None
    event_note: str | None = None
    score_unavailable: str | None = None
    trust_score_unavailable: str | None = None
    live_note: str | None = None
    empty_select: str | None = None
    empty_overview: str | None = None
    empty_agents: str | None = None
    empty_result: str | None = None
    project_id: str
    run: dict[str, Any]
    status: dict[str, Any] | None = None
    agents: list[OverviewAgentCard] = Field(default_factory=list)
    selected_agent: OverviewAgentCard | None = None
    agent: OverviewAgentHeader | None = None
    activity: dict[str, Any] | None = None
    research: dict[str, Any] | None = None
    evidence: dict[str, Any] | None = None
    memory: dict[str, Any] | None = None
    execution: dict[str, Any] | None = None
    performance: dict[str, Any] | None = None
    trust: dict[str, Any] | None = None
    contribution: dict[str, Any] | None = None
    decision: dict[str, Any] | None = None
    impact: dict[str, Any] | None = None
    collaboration: dict[str, Any] | None = None
    timeline: list[OverviewTimelineItem] = Field(default_factory=list)
    selected_event: OverviewTimelineItem | None = None
    final_result: dict[str, Any] | None = None
    navigation: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    empty_state: str | None = None
    limit: int | None = None
    offset: int | None = None
    total: int | None = None


class UnifiedTimelineAgentCard(BaseModel):
    agent_id: str
    role: str | None = None
    viewpoint: str | None = None


class UnifiedTimelineItem(BaseModel):
    id: str
    timestamp: str | None = None
    agent_id: str | None = None
    category: str
    event_id: str | None = None
    event_type: str | None = None
    title: str | None = None
    status: str | None = None
    related_event_id: str | None = None
    related_source_id: str | None = None
    related_memory_id: str | None = None
    related_candidate_id: str | None = None
    communication_id: str | None = None
    model: str | None = None
    sender_agent_id: str | None = None
    receiver_agent_id: str | None = None
    counts: dict[str, Any] | None = None
    note: str | None = None


class AgentUnifiedTimelineResponse(BaseModel):
    note: str
    privacy_note: str | None = None
    related_note: str | None = None
    live_note: str | None = None
    empty_timeline: str | None = None
    empty_agents: str | None = None
    empty_result: str | None = None
    project_id: str
    run: dict[str, Any]
    agent_id: str | None = None
    agents: list[UnifiedTimelineAgentCard] = Field(default_factory=list)
    available_categories: list[str] = Field(default_factory=list)
    category: str | None = None
    timeline: list[UnifiedTimelineItem] = Field(default_factory=list)
    selected_event: UnifiedTimelineItem | None = None
    final_result: dict[str, Any] | None = None
    navigation: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    empty_state: str | None = None
    limit: int | None = None
    offset: int | None = None
    total: int | None = None


class ObservabilitySearchItem(BaseModel):
    id: str
    timestamp: str | None = None
    agent_id: str | None = None
    category: str
    title: str | None = None
    event_id: str | None = None
    event_type: str | None = None
    status: str | None = None
    related_event_id: str | None = None
    related_source_id: str | None = None
    related_memory_id: str | None = None
    related_candidate_id: str | None = None
    communication_id: str | None = None
    model: str | None = None
    counts: dict[str, Any] | None = None
    href: str | None = None
    timeline_href: str | None = None


class AgentObservabilitySearchResponse(BaseModel):
    note: str
    privacy_note: str | None = None
    live_note: str | None = None
    empty_state: str | None = None
    empty_hint: str | None = None
    project_id: str
    run: dict[str, Any]
    agent_id: str | None = None
    agents: list[UnifiedTimelineAgentCard] = Field(default_factory=list)
    available_categories: list[str] = Field(default_factory=list)
    available_statuses: list[str] = Field(default_factory=list)
    category: str | None = None
    query: str | None = None
    status: str | None = None
    items: list[ObservabilitySearchItem] = Field(default_factory=list)
    selected: ObservabilitySearchItem | None = None
    navigation: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    limit: int | None = None
    offset: int | None = None
    total: int | None = None


class AgentAuditRow(BaseModel):
    id: str
    timestamp: str | None = None
    agent_id: str | None = None
    category: str
    title: str | None = None
    status: str | None = None
    event_id: str | None = None
    source_id: str | None = None
    memory_id: str | None = None
    candidate_id: str | None = None
    related_event_id: str | None = None
    record_type: str | None = None
    counts: dict[str, Any] | None = None


class AgentAuditResponse(BaseModel):
    note: str
    privacy_note: str | None = None
    live_note: str | None = None
    empty_state: str | None = None
    empty_filters: str | None = None
    empty_telemetry: str | None = None
    select_agent: str | None = None
    project_id: str
    run_id: str
    run: dict[str, Any]
    agent_id: str | None = None
    agents: list[UnifiedTimelineAgentCard] = Field(default_factory=list)
    available_categories: list[str] = Field(default_factory=list)
    available_statuses: list[str] = Field(default_factory=list)
    filters: dict[str, Any] = Field(default_factory=dict)
    rows: list[AgentAuditRow] = Field(default_factory=list)
    selected: AgentAuditRow | None = None
    final_result: dict[str, Any] | None = None
    navigation: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    limit: int | None = None
    offset: int | None = None
    total: int | None = None


class AgentHealthDomain(BaseModel):
    model_config = {"extra": "allow"}

    name: str
    status: str
    record_count: int | None = None
    message: str | None = None
    first_timestamp: str | None = None
    last_timestamp: str | None = None


class AgentHealthResponse(BaseModel):
    note: str
    privacy_note: str | None = None
    disclaimer: str | None = None
    unavailable_meaning: str | None = None
    live_note: str | None = None
    empty_state: str | None = None
    select_agent: str | None = None
    empty_telemetry: str | None = None
    project_id: str
    run_id: str
    agent_id: str | None = None
    run_status: str | None = None
    run: dict[str, Any]
    agents: list[UnifiedTimelineAgentCard] = Field(default_factory=list)
    domains: list[AgentHealthDomain] = Field(default_factory=list)
    coverage: dict[str, int] = Field(default_factory=dict)
    domains_available: int = 0
    domains_partial: int = 0
    domains_unavailable: int = 0
    final_result: dict[str, Any] | None = None
    navigation: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    limit: int | None = None
    offset: int | None = None
    total: int | None = None


class AgentAlertRow(BaseModel):
    model_config = {"extra": "allow"}

    id: str
    agent_id: str | None = None
    category: str
    severity: str
    title: str | None = None
    message: str | None = None
    timestamp: str | None = None
    event_id: str | None = None
    source_id: str | None = None
    memory_id: str | None = None
    candidate_id: str | None = None
    related_event_id: str | None = None
    status: str | None = None
    href: str | None = None
    alert_type: str | None = None


class AgentAlertsResponse(BaseModel):
    note: str
    privacy_note: str | None = None
    empty_state: str | None = None
    empty_secondary: str | None = None
    select_agent: str | None = None
    live_note: str | None = None
    project_id: str
    run_id: str
    agent_id: str | None = None
    run_status: str | None = None
    run: dict[str, Any]
    agents: list[UnifiedTimelineAgentCard] = Field(default_factory=list)
    alerts: list[AgentAlertRow] = Field(default_factory=list)
    selected: AgentAlertRow | None = None
    filters: dict[str, Any] = Field(default_factory=dict)
    available_severities: list[str] = Field(default_factory=list)
    available_domains: list[str] = Field(default_factory=list)
    final_result: dict[str, Any] | None = None
    navigation: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    limit: int | None = None
    offset: int | None = None
    total: int = 0
    info_count: int = 0
    warning_count: int = 0
    domains_with_alerts: list[str] = Field(default_factory=list)


class AgentObservabilityComparisonRow(BaseModel):
    model_config = {"extra": "allow"}

    agent_id: str
    role: str | None = None
    viewpoint: str | None = None
    status: str | None = None
    activity: dict[str, Any] = Field(default_factory=dict)
    research: dict[str, Any] = Field(default_factory=dict)
    evidence: dict[str, Any] = Field(default_factory=dict)
    memory: dict[str, Any] = Field(default_factory=dict)
    execution: dict[str, Any] = Field(default_factory=dict)
    performance: dict[str, Any] = Field(default_factory=dict)
    trust: dict[str, Any] = Field(default_factory=dict)
    contribution: dict[str, Any] = Field(default_factory=dict)
    decision: dict[str, Any] = Field(default_factory=dict)
    impact: dict[str, Any] = Field(default_factory=dict)
    collaboration: dict[str, Any] = Field(default_factory=dict)
    health: dict[str, Any] = Field(default_factory=dict)
    alerts: dict[str, Any] = Field(default_factory=dict)
    hrefs: dict[str, str] = Field(default_factory=dict)


class AgentObservabilityComparisonResponse(BaseModel):
    note: str
    privacy_note: str | None = None
    disclaimer: str | None = None
    empty_state: str | None = None
    empty_secondary: str | None = None
    select_two: str | None = None
    live_note: str | None = None
    project_id: str
    run_id: str
    run_status: str | None = None
    run: dict[str, Any]
    agent_ids: list[str] = Field(default_factory=list)
    agents: list[UnifiedTimelineAgentCard] = Field(default_factory=list)
    rows: list[AgentObservabilityComparisonRow] = Field(default_factory=list)
    selected_event: dict[str, Any] | None = None
    final_result: dict[str, Any] | None = None
    navigation: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    agent_count: int = 0
    selected_agent_count: int = 0
    final_result_available: bool = False
    limit: int | None = None
    offset: int | None = None
    total: int = 0


class AgentObservabilityDetailResponse(BaseModel):
    model_config = {"extra": "allow"}

    note: str
    privacy_note: str | None = None
    privacy_secondary: str | None = None
    causal_note: str | None = None
    live_note: str | None = None
    empty_select: str | None = None
    empty_detail: str | None = None
    score_unavailable: str | None = None
    trust_score_unavailable: str | None = None
    project_id: str
    run_id: str
    agent: dict[str, Any]
    run_status: str | None = None
    run: dict[str, Any] = Field(default_factory=dict)
    activity: dict[str, Any] = Field(default_factory=dict)
    execution: dict[str, Any] = Field(default_factory=dict)
    research: dict[str, Any] = Field(default_factory=dict)
    evidence: dict[str, Any] = Field(default_factory=dict)
    memory: dict[str, Any] = Field(default_factory=dict)
    performance: dict[str, Any] = Field(default_factory=dict)
    trust: dict[str, Any] = Field(default_factory=dict)
    contribution: dict[str, Any] = Field(default_factory=dict)
    decision: dict[str, Any] = Field(default_factory=dict)
    impact: dict[str, Any] = Field(default_factory=dict)
    collaboration: dict[str, Any] = Field(default_factory=dict)
    health: dict[str, Any] = Field(default_factory=dict)
    alerts: dict[str, Any] = Field(default_factory=dict)
    timeline: list[dict[str, Any]] = Field(default_factory=list)
    selected_event: dict[str, Any] | None = None
    final_result: dict[str, Any] | None = None
    navigation: list[InvestigationRelatedLink] = Field(default_factory=list)
    live: bool = False
    empty_state: str | None = None
    limit: int | None = None
    offset: int | None = None
    total: int | None = None

