export type Mode = "predict" | "solve" | "strategy" | "risk" | "research" | "combined";
export type Profile = "fast" | "standard" | "deep" | "social";

export type Project = {
  id: string;
  name: string;
  saved: boolean;
  created_at: string;
  updated_at: string;
};

export type ProjectSourceRow = {
  id: string;
  filename: string | null;
  uri: string | null;
  source_class: string;
  size_bytes: number | null;
  created_at: string | null;
};

export type Run = {
  id: string;
  project_id: string;
  state: string;
  state_version: number;
  query: string;
  mode: string;
  profile: string;
  running_spend_usd: number;
  estimated_cost_usd: number | null;
  cancel_reason: string | null;
  lease_owner: string | null;
  created_at: string;
  updated_at: string;
};

export type EvidenceSource = {
  id: string;
  uri: string | null;
  title: string | null;
  source_class: string;
  trust_status: string;
  snapshot_version: string | null;
  content: string | null;
  provenance: Record<string, unknown>;
  created_at: string | null;
  fingerprint_sha256: string | null;
  observed_at?: string | null;
  freshness_days?: number | null;
  stale?: boolean;
};

export type EvidenceClaim = {
  id?: string;
  claim?: string;
  status?: string;
  source_ids?: string[];
  verifier?: string;
  resolution_method?: string;
  notes?: string;
  confidence?: number;
};

export type EvidenceResponse = {
  run_id: string;
  snapshot_version: string | null;
  sources: EvidenceSource[];
  claims: EvidenceClaim[];
};

export type ConsistencyBreakdown = {
  evidence_coverage: number;
  judge_agreement: number;
  branch_stability: number;
  verification_pass_rate: number;
  composite?: number | null;
  explainer: string;
};

export type BranchShock = {
  variable: string;
  before?: number | boolean;
  after?: number | boolean;
  description: string;
  sampled?: boolean;
};

export type BranchCard = {
  id: string;
  name: string;
  world_state: Record<string, unknown> & {
    demand_index?: number;
    cost_index?: number;
  };
  shocks: BranchShock[];
  events: { id: string; event_type: string; payload: Record<string, unknown> }[];
  outcome: {
    impact: number | null;
    feasibility: number | null;
    risk: number | null;
    stability: number | null;
  };
};

export type BranchesResponse = {
  run_id: string;
  branches: BranchCard[];
  internal_consistency: ConsistencyBreakdown;
};

export type RunEvent = {
  run_id: string;
  state: string;
  state_version: number;
  stage: string;
  running_spend_usd?: number;
  agent_count?: number;
  evidence_count?: number;
  branch_progress?: { built: number; expected: number };
  event_id?: string;
  emitted_at?: string | null;
  agent_event?: string;
  agent_id?: string | null;
  role?: string | null;
  agent_stage?: string | null;
  receiver?: string;
  message_type?: string;
  memory_count?: number;
  memory_ids?: string[];
  memory_types?: string[];
  memory_scopes?: string[];
  source_types?: string[];
  status?: string;
  duration_ms?: number;
  speaker_id?: string;
  round?: number;
  error?: string;
};

export type AgentIntake = {
  system_prompt: string;
  role_prompt: string;
  user_prompt_shape: string;
  data_inputs: string[];
  memory_scope: string;
  memory_rule: string;
  forbidden_behaviors: string[];
  allowed_tools: string[];
  model_tier: string;
};

export type AgentActivityEvent = {
  run_id: string;
  event_id: string;
  agent_id: string | null;
  agent_name: string | null;
  agent_role: string | null;
  event_type: string;
  timestamp: string | null;
  status: string | null;
  message: string | null;
  payload: Record<string, unknown>;
};

export type AgentActivityGroups = {
  exploration: AgentActivityEvent[];
  conversation: AgentActivityEvent[];
  proposals: AgentActivityEvent[];
  critiques: AgentActivityEvent[];
  memory_retrieval: AgentActivityEvent[];
  other: AgentActivityEvent[];
};

export type AgentActivityCard = {
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  memory_scope: string | null;
  intake: AgentIntake | null;
  activity_count: number;
  event_types: string[];
  activities: AgentActivityGroups;
};

export type AgentActivitySummary = {
  run_id: string;
  agent_count: number;
  active_agents: number;
  total_activity_events: number;
  conversation_event_count: number;
  exploration_event_count: number;
  proposal_event_count: number;
  critic_event_count: number;
};

export type AgentActivityResponse = {
  run_id: string;
  agents: AgentActivityCard[];
  activities: AgentActivityEvent[];
  ungrouped_activities: AgentActivityEvent[];
  summary: AgentActivitySummary;
};

export type CommunicationItem = {
  event_id: string;
  run_id: string;
  message_id: string | null;
  sender_agent_id: string | null;
  receiver: string | null;
  receiver_agent_id: string | null;
  message_type: string | null;
  timestamp: string | null;
  message: string | null;
  trace_id: string | null;
  payload: Record<string, unknown>;
  envelope: Record<string, unknown>;
};

export type CommunicationsResponse = {
  run_id: string;
  communications: CommunicationItem[];
  summary: {
    total_messages: number;
    agent_count: number;
  };
};

export type AgentExecutionMetrics = {
  runs: number | null;
  successes: number | null;
  failures: number | null;
  duration_ms: number | null;
};

export type AgentEvidenceMetrics = {
  context_pack_count: number;
  context_chunk_count: number;
  context_source_count: number;
  evidence_ref_count: number | null;
};

export type AgentModelMetrics = {
  calls: number;
  input_tokens: number | null;
  output_tokens: number | null;
  total_tokens: number | null;
  cost_usd: number | null;
  latency_ms: number | null;
};

export type AgentPerformanceCard = {
  agent_id: string;
  role: string | null;
  activity_count: number;
  activity_by_type: Record<string, number>;
  communications_sent: number;
  communications_received: number;
  exploration_count: number;
  proposal_count: number;
  critique_count: number;
  conversation_count: number;
  context_pack_count: number;
  execution: AgentExecutionMetrics;
  evidence: AgentEvidenceMetrics;
  model: AgentModelMetrics;
};

export type AgentPerformanceResponse = {
  run_id: string;
  agents: AgentPerformanceCard[];
  summary: {
    run_id: string;
    total_agents: number;
    agents_with_activity: number;
    total_activity_events: number;
    total_communications: number;
    total_model_calls: number;
    attributed_model_calls: number;
    total_execution_time_ms: number | null;
  };
};

export type AgentContributionCard = {
  agent_id: string;
  role: string | null;
  contribution_units: number;
  observed_quality_score: number | null;
  contribution_percentage: number | null;
  contribution: {
    activity: { meaningful_event_count: number; event_types: Record<string, number> };
    evidence: {
      context_pack_count: number;
      context_chunk_count: number;
      context_source_count: number;
      evidence_ref_count: number | null;
      finding_count: number | null;
    };
    proposals: { count: number; linked_candidate_count: number };
    critiques: { count: number };
    verification: {
      finding_count: number | null;
      ledger_matched: number | null;
      supported: number | null;
      unsupported: number | null;
      contradicted: number | null;
    };
    decision_influence: {
      proven: boolean;
      selected_candidate_count: number | null;
      selected_candidate_ids: string[];
      votes_cast: number;
    };
    communication: { sent: number; received: number };
    execution: AgentExecutionMetrics;
    model: AgentModelMetrics;
  };
  score_explanation: string;
  limitations: string[];
  formulas: Record<string, string>;
};

export type AgentContributionResponse = {
  run_id: string;
  run_state: string;
  terminal: boolean;
  formulas: Record<string, string>;
  agents: AgentContributionCard[];
  summary: {
    run_id: string;
    agent_count: number;
    agents_with_contribution_units: number;
    contribution_unit_total: number;
    percentages_available: boolean;
    quality_scores_available: boolean;
  };
};

export type AgentTraceSummary = {
  event_count: number;
  memory_count: number;
  evidence_count: number;
  communications_sent: number;
  communications_received: number;
  conversation_turns: number;
  proposals: number;
  critiques: number;
  model_calls: number;
};

export type AgentTraceItem = {
  timestamp: string | null;
  type: string;
  category: string;
  stage: string | null;
  title: string;
  description: string;
  source_event_id: string;
  source_kind: string;
  metadata: Record<string, unknown>;
};

export type AgentJourneyStage = {
  id: string;
  title: string;
  description: string;
  occurred: boolean;
  timestamp: string | null;
};

export type AgentJourneyResponse = {
  run_id: string;
  query: string;
  stages: AgentJourneyStage[];
};

export type AgentTraceResponse = {
  run_id: string;
  agent_id: string;
  agent: {
    agent_id: string;
    role: string | null;
    viewpoint: string | null;
    memory_scope: string | null;
  };
  summary: AgentTraceSummary;
  model_note: string | null;
  timeline: AgentTraceItem[];
  journey: AgentJourneyResponse;
};

export type AgentReplayItem = {
  event_id: string;
  timestamp: string | null;
  type: string;
  stage: string | null;
  title: string;
  message: string | null;
  status: string | null;
  source: string;
  category: string | null;
  metadata: Record<string, unknown>;
};

export type AgentReplaySummary = {
  total_events: number;
  first_event_at: string | null;
  last_event_at: string | null;
  exploration_events: number;
  conversation_events: number;
  communication_events: number;
  memory_retrieval_events: number;
  execution_events: number;
  model_calls: number;
  proposal_events: number;
  critique_events: number;
};

export type AgentReplayJourneyStage = {
  id: string;
  title: string;
  occurred: boolean;
  timestamp: string | null;
};

export type AgentReplayResponse = {
  run_id: string;
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  memory_scope: string | null;
  run_state: string;
  note: string;
  timeline: AgentReplayItem[];
  summary: AgentReplaySummary;
  journey: AgentReplayJourneyStage[];
  filtered_count: number;
  limit: number;
  offset: number;
};

export type DiscussionItem = {
  event_id: string;
  run_id: string;
  timestamp: string | null;
  type: string;
  stage: string | null;
  sender_agent_id: string | null;
  sender_role: string | null;
  receiver_agent_id: string | null;
  receiver_role: string | null;
  message: string | null;
  round: number | string | null;
  related_event_id: string | null;
  addressed_to: string | null;
  message_type: string | null;
};

export type DiscussionResponse = {
  run_id: string;
  items: DiscussionItem[];
  summary: {
    event_count: number;
    participating_agents: number;
    conversations: number;
    communications: number;
    proposals: number;
    critiques: number;
    consensus: number;
  };
  participation: { agent_id: string; messages: number }[];
  filtered_count: number;
  limit: number;
  offset: number;
};

export type AgentImpactCard = {
  agent_id: string;
  role: string | null;
  findings: {
    count: number;
    evidence_ref_count: number;
    unique_evidence_refs: number;
    evidence_refs: string[];
  };
  proposals: {
    count: number;
    linked_candidates: number;
    linked_candidate_ids: string[];
  };
  critique: { count: number };
  decision: {
    linked_candidate_count: number;
    selected_candidate_count: number | null;
    selected_candidate_ids: string[];
    decision_influence: boolean | null;
    explanation: string;
  };
  judging: {
    votes_cast: number;
    agent_identity_proven: boolean;
    note: string;
  };
  final_output: { recommendation_match: boolean | null };
};

export type AgentImpactResponse = {
  run_id: string;
  run_state: string;
  terminal: boolean;
  agents: AgentImpactCard[];
  summary: {
    agents_with_findings: number;
    agents_with_evidence: number;
    agents_with_proposals: number;
    agents_with_linked_candidates: number;
    agents_with_selected_candidates: number;
    total_evidence_refs: number;
    total_proposals: number;
    total_critiques: number;
  };
  limitations: string[];
};

export type AgentComparisonCard = {
  agent_id: string;
  role: string | null;
  memory_scope: string | null;
  activity: {
    activity_count: number;
    exploration_count: number;
    conversation_count: number;
    proposal_count: number;
    critique_count: number;
  };
  communications: { sent: number; received: number };
  execution: {
    count: number | null;
    duration_ms: number | null;
    successes: number | null;
    failures: number | null;
    status: string | null;
  } | null;
  model: {
    calls: number;
    prompt_tokens: number | null;
    completion_tokens: number | null;
    total_tokens: number | null;
    cost_usd: number | null;
    latency_ms: number | null;
  };
  memory: { stored_count: number; used_in_run: number };
  contribution: { units: number; percentage: number | null };
  impact: {
    finding_count: number;
    evidence_ref_count: number | null;
    proposal_count: number;
    linked_candidate_count: number;
    decision_influence: boolean | null;
  };
  discussion: {
    conversation_count: number;
    communication_count: number;
    proposal_count: number;
    critique_count: number;
    consensus_count: number;
  };
};

export type AgentComparisonResponse = {
  run_id: string;
  run_state: string;
  terminal: boolean;
  note: string;
  agents: AgentComparisonCard[];
  summary: {
    agent_count: number;
    total_activity_events: number;
    total_communications: number;
    total_model_calls: number;
    total_memory_used: number;
    total_contribution_units: number;
  };
  filtered_count: number;
  sort_by: string;
  order: string;
  limit: number;
  offset: number;
};

export type RunAnalyticsTimelineItem = {
  event_id: string;
  timestamp: string | null;
  stage: string | null;
  type: string;
  filter_type: string;
  agent_id: string | null;
  role: string | null;
  status: string | null;
  title: string;
  source: string;
  receiver_agent_id: string | null;
  metadata: Record<string, unknown>;
};

export type RunAnalyticsResponse = {
  run_id: string;
  project_id: string;
  run_state: string;
  terminal: boolean;
  note: string;
  overview: {
    agent_count: number;
    active_agents: number;
    completed_agents: number;
    failed_agents: number;
    activity_events: number;
    communications: number;
    conversation_events: number;
    proposal_events: number;
    critique_events: number;
    memory_stored: number;
    memory_used: number;
    model_calls: number;
    model_tokens: number | null;
    execution_count: number | null;
    execution_duration_ms: number | null;
    evidence_ref_count: number;
    candidate_count: number;
  };
  durations: {
    run_duration_ms: number | null;
    execution_duration_ms: number | null;
    model_latency_ms: number | null;
  };
  stages: {
    stage: string;
    occurred: boolean;
    event_count: number;
    agent_count: number;
    first_timestamp: string | null;
    last_timestamp: string | null;
  }[];
  timeline: RunAnalyticsTimelineItem[];
  timeline_count: number;
  agents: {
    agent_id: string;
    role: string | null;
    activity_count: number;
    communications_sent: number;
    communications_received: number;
    memory_used: number;
    model_calls: number;
    execution_duration_ms: number | null;
    contribution_units: number;
    contribution_percentage: number | null;
    evidence_ref_count: number | null;
    proposal_count: number;
    critique_count: number;
    decision_influence: boolean | null;
  }[];
  decision: {
    terminal: boolean;
    recommendation: string | null;
    candidate_count: number;
    selected_candidate_count: number | null;
    linked_proposal_count: number;
    unavailable: boolean;
  };
  data_availability: {
    execution: boolean;
    model_usage: boolean;
    memory: boolean;
    communications: boolean;
    contribution: boolean;
    impact: boolean;
  };
  limit: number;
  offset: number;
};

export type AgentTrendChange = {
  delta: number | null;
  percentage_change: number | null;
  available: boolean;
};

export type AgentTrendRun = {
  run_id: string;
  question: string;
  run_state: string;
  started_at: string | null;
  completed_at: string | null;
  duration: number | null;
  live: boolean;
  terminal: boolean;
  activity_count: number;
  communications_sent: number;
  communications_received: number;
  conversation_count: number;
  exploration_count: number;
  proposal_count: number;
  critique_count: number;
  memory_stored: number;
  memory_used: number;
  model_calls: number;
  model_tokens: number | null;
  model_cost: number | null;
  model_latency: number | null;
  execution_count: number | null;
  execution_duration: number | null;
  evidence_ref_count: number | null;
  contribution_units: number;
  contribution_percentage: number | null;
  decision_influence: boolean | null;
  changes: Record<string, AgentTrendChange>;
};

export type AgentTrendsResponse = {
  project_id: string;
  note: string;
  agent: { agent_id: string; role: string | null; memory_scope: string | null } | null;
  agents: { agent_id: string }[];
  runs: AgentTrendRun[];
  summary: {
    run_count: number;
    total_activity: number;
    total_communications: number;
    total_memory_used: number;
    total_model_calls: number;
    total_execution_duration: number | null;
    total_contribution_units: number;
  };
  sort_by: string;
  order: string;
  filtered_count: number;
  limit: number;
  offset: number;
};

export type RunCompareNumeric = {
  run_a_value: number | null;
  run_b_value: number | null;
  delta: number | null;
  percentage_change: number | null;
  comparable: boolean;
};

export type RunCompareBoolean = {
  run_a_value: boolean | null;
  run_b_value: boolean | null;
  changed: boolean | null;
};

export type RunCompareMeta = {
  run_id: string;
  project_id: string;
  question: string;
  state: string;
  started_at: string | null;
  completed_at: string | null;
  duration: number | null;
  agent_count: number;
  live: boolean;
  terminal: boolean;
};

export type RunCompareResponse = {
  note: string;
  project_id: string;
  run_a: RunCompareMeta;
  run_b: RunCompareMeta;
  metrics: Record<string, RunCompareNumeric>;
  decision_influence: RunCompareBoolean;
  agents: {
    agent_id: string;
    role: string | null;
    status: string;
    metrics: Record<string, RunCompareNumeric>;
    decision_influence: RunCompareBoolean;
  }[];
  summary: {
    metrics_increased: string[];
    metrics_decreased: string[];
    metrics_unchanged: string[];
    metrics_not_comparable: string[];
    agents_added: string[];
    agents_removed: string[];
    agents_present_in_both: string[];
  };
};

export type ProjectRunHistoryChange = {
  previous: number | null;
  current: number | null;
  delta: number | null;
  percentage_change: number | null;
  comparable: boolean;
  direction: string;
};

export type ProjectRunHistoryRun = {
  run_id: string;
  project_id: string;
  question: string;
  state: string;
  started_at: string | null;
  completed_at: string | null;
  duration: number | null;
  agent_count: number;
  live: boolean;
  terminal: boolean;
  activity_count: number;
  communication_count: number;
  conversation_count: number;
  exploration_count: number;
  proposal_count: number;
  critique_count: number;
  memory_stored: number;
  memory_used: number;
  model_calls: number;
  model_tokens: number | null;
  model_cost: number | null;
  execution_count: number | null;
  execution_duration: number | null;
  evidence_refs: number | null;
  candidate_count: number;
  contribution_units: number;
  contribution_percentage: number | null;
  decision_influence: boolean | null;
  changes: Record<string, ProjectRunHistoryChange>;
};

export type ProjectRunHistoryResponse = {
  project_id: string;
  note: string;
  runs: ProjectRunHistoryRun[];
  summary: {
    total_runs: number;
    completed_runs: number;
    failed_runs: number;
    cancelled_runs: number;
    degraded_runs: number;
    active_runs: number;
    synthesizing_runs: number;
    total_activity: number;
    total_communications: number;
    total_model_calls: number;
    total_memory_used: number;
    total_execution_duration: number | null;
    total_evidence_refs: number | null;
  };
  trends: Record<
    string,
    {
      increased: number;
      decreased: number;
      unchanged: number;
      not_comparable: number;
      latest_delta: number | null;
      latest_percentage_change: number | null;
      latest_direction: string | null;
      comparable: boolean;
    }
  >;
  state_distribution: Record<string, number>;
  sort_by: string;
  order: string;
  filtered_count: number;
  limit: number;
  offset: number;
};

export type ProjectRunAnalyticsRun = {
  run_id: string;
  question: string;
  state: string;
  started_at: string | null;
  completed_at: string | null;
  duration: number | null;
  agent_count: number;
  live: boolean;
  terminal: boolean;
  activity_count: number;
  communications: number;
  memory_used: number;
  memory_stored: number;
  model_calls: number;
  model_tokens: number | null;
  model_cost: number | null;
  model_latency: number | null;
  execution_count: number | null;
  execution_duration: number | null;
  evidence_refs: number | null;
  candidate_count: number;
  conversation_count: number;
  exploration_count: number;
  proposal_count: number;
  critique_count: number;
  steer_count: number;
  contribution_units: number;
  contribution_percentage: number | null;
  decision_influence: boolean | null;
  changes: Record<string, ProjectRunHistoryChange>;
};

export type ProjectRunAnalyticsResponse = {
  note: string;
  project_id: string;
  summary: {
    project_id: string;
    total_runs: number;
    completed_runs: number;
    failed_runs: number;
    cancelled_runs: number;
    degraded_runs: number;
    active_runs: number;
    synthesizing_runs: number;
    activity_count: number;
    communication_count: number;
    conversation_count: number;
    exploration_count: number;
    proposal_count: number;
    critique_count: number;
    steer_count: number;
    memory_stored: number;
    memory_used: number;
    model_calls: number;
    model_tokens: number | null;
    model_cost: number | null;
    model_latency: number | null;
    execution_count: number | null;
    execution_duration: number | null;
    evidence_refs: number | null;
    candidate_count: number;
  };
  runs: ProjectRunAnalyticsRun[];
  trends: ProjectRunHistoryResponse["trends"];
  state_distribution: Record<string, number>;
  sort_by: string;
  order: string;
  filtered_count: number;
  limit: number;
  offset: number;
  live: boolean;
};

export type ProjectOverviewSummary = {
  project_id: string;
  total_runs: number;
  completed_runs: number;
  failed_runs: number;
  cancelled_runs: number;
  degraded_runs: number;
  active_runs: number;
  synthesizing_runs: number;
  agent_count: number;
  activity_count: number;
  communications: number;
  conversations: number;
  explorations: number;
  proposals: number;
  critiques: number;
  steer: number;
  memory_stored: number;
  memory_used: number;
  model_calls: number;
  model_tokens: number | null;
  execution_count: number | null;
  execution_duration: number | null;
  evidence_refs: number | null;
  candidate_count: number;
};

export type ProjectOverviewAgent = {
  agent_id: string;
  run_count: number;
  activity_count: number;
  communications_sent: number;
  communications_received: number;
  memory_used: number;
  model_calls: number;
  execution_count: number | null;
  execution_duration: number | null;
  evidence_refs: number | null;
  contribution_units: number;
  contribution_percentage: number | null;
  decision_influence_count: number | null;
};

export type ProjectOverviewActivityItem = {
  event_id: string | null;
  run_id: string;
  timestamp: string | null;
  category: string;
  title: string | null;
  agent_id: string | null;
  stage: string | null;
};

export type ProjectOverviewResponse = {
  note: string;
  project_id: string;
  summary: ProjectOverviewSummary;
  runs: ProjectRunAnalyticsRun[];
  agents: ProjectOverviewAgent[];
  activity: ProjectOverviewActivityItem[];
  trends: ProjectRunHistoryResponse["trends"];
  state_distribution: Record<string, number>;
  live: boolean;
  run_limit: number;
  agent_limit: number;
  filtered_run_count: number;
};

export type DrilldownSummary = {
  activity_count: number;
  communications: number;
  memory_used: number;
  model_calls: number;
  model_tokens: number | null;
  execution_count: number | null;
  execution_duration: number | null;
  evidence_refs: number | null;
  contribution_units: number | null;
  contribution_percentage: number | null;
  decision_influence: boolean | null;
  agent_count: number | null;
  run_count: number | null;
  candidate_count: number | null;
};

export type DrilldownRun = {
  run_id: string;
  state: string;
  question: string | null;
  started_at: string | null;
  completed_at: string | null;
  duration: number | null;
  live: boolean;
  terminal: boolean;
  agent_count: number;
  activity_count: number;
  communications: number;
  conversations: number;
  explorations: number;
  proposals: number;
  critiques: number;
  memory_used: number;
  memory_stored: number;
  model_calls: number;
  model_tokens: number | null;
  execution_count: number | null;
  execution_duration: number | null;
  evidence_refs: number | null;
  candidate_count: number;
};

export type DrilldownAgent = {
  agent_id: string;
  role: string | null;
  memory_scope: string | null;
  viewpoint?: string | null;
  activity_count: number;
  communications: number;
  communications_sent: number;
  communications_received: number;
  memory_stored: number;
  memory_used: number;
  model_calls: number;
  model_tokens: number | null;
  model_cost: number | null;
  model_latency: number | null;
  execution_count: number | null;
  execution_duration: number | null;
  evidence_refs: number | null;
  contribution_units: number;
  contribution_percentage: number | null;
  decision_influence: boolean | null;
};

export type DrilldownEvent = {
  event_id: string | null;
  type: string | null;
  stage: string | null;
  timestamp: string | null;
  status: string | null;
  title: string | null;
  source_kind: string | null;
  source_event_id: string | null;
  agent_id: string | null;
  role: string | null;
  run_id: string | null;
  related_ids: string[];
  metadata: Record<string, unknown>;
};

export type ObservabilityDrilldownResponse = {
  note: string;
  level: string;
  project: { project_id: string; name: string | null };
  run: DrilldownRun | null;
  agent: DrilldownAgent | null;
  event: DrilldownEvent | null;
  navigation: Record<string, string | null>;
  summary: DrilldownSummary;
  related: {
    evidence: string[] | null;
    candidate: string[] | null;
    communication: boolean | null;
    memory: string[] | null;
    performance: boolean | null;
    discussion: boolean | null;
    notes: string[];
  } | null;
  runs: { run_id: string; question: string | null; state: string | null; started_at: string | null; live: boolean }[];
  agents: DrilldownAgent[];
  events: DrilldownEvent[];
  live: boolean;
  limit: number;
  offset: number;
  filtered_count: number;
  contribution_note: string | null;
  impact_note: string | null;
  event_note: string | null;
};

export type InvestigationTimelineItem = {
  event_id: string | null;
  timestamp: string | null;
  category: string | null;
  title: string | null;
  stage: string | null;
  status: string | null;
  type: string | null;
};

export type ObservabilityInvestigationResponse = {
  note: string;
  event_note: string | null;
  level: string;
  project: {
    project_id: string;
    name: string | null;
    run_count: number | null;
    selected_run_id: string | null;
    selected_agent_id: string | null;
    selected_event_id: string | null;
  };
  run: DrilldownRun | null;
  agent: DrilldownAgent | null;
  event: DrilldownEvent | null;
  related: ObservabilityDrilldownResponse["related"];
  related_links: { label: string; href: string }[];
  navigation: Record<string, string | null>;
  runs: ObservabilityDrilldownResponse["runs"];
  agents: DrilldownAgent[];
  timeline: InvestigationTimelineItem[];
  live: boolean;
  contribution_note: string | null;
  impact_note: string | null;
};

export type TransparencyAgentListItem = {
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  activity_count: number;
  status: string | null;
};

export type TransparencyTimelineItem = {
  event_id: string | null;
  timestamp: string | null;
  category: string | null;
  title: string | null;
  stage: string | null;
  status: string | null;
  type: string | null;
};

export type AgentTransparencyResponse = {
  note: string;
  prompt_note: string | null;
  event_note: string | null;
  contribution_note: string | null;
  impact_note: string | null;
  comparison_note: string | null;
  project_id: string;
  run: {
    run_id: string;
    project_id: string;
    state: string;
    question: string | null;
    started_at: string | null;
    live: boolean;
    terminal: boolean;
  };
  user_input: {
    question: string | null;
    documents: {
      id: string;
      filename: string | null;
      document_type: string | null;
      source_class: string | null;
      created_at: string | null;
    }[];
  };
  agents: TransparencyAgentListItem[];
  selected: {
    identity: {
      agent_id: string;
      role: string | null;
      viewpoint: string | null;
      memory_scope: string | null;
      run_id: string;
      status: string | null;
      started_at: string | null;
    };
    configuration: {
      role: string | null;
      viewpoint: string | null;
      responsibilities: string | null;
      expertise: string[];
      prompt_status: string;
      prompt_note: string | null;
    };
    memory: {
      stored: number;
      used: number;
      memory_scope: string | null;
      records: {
        memory_id: string | null;
        kind: string;
        timestamp: string | null;
        memory_scope?: string | null;
        memory_type?: string | null;
        source_type?: string | null;
      }[];
      retrievals: {
        memory_id: string | null;
        memory_ids?: (string | null)[];
        kind: string;
        timestamp: string | null;
        memory_count?: number | null;
        event_id?: string | null;
      }[];
    };
    collected: {
      title: string;
      source: string | null;
      source_identifier: string | null;
      evidence_reference_count: number | null;
      evidence_references: string[];
      status: string | null;
      timestamp: string | null;
      event_id: string | null;
      related_candidate_id: string | null;
    }[];
    performance: {
      model_calls: number;
      model_tokens: number | null;
      model_latency: number | null;
      execution_count: number | null;
      execution_duration: number | null;
    };
    contribution: { units: number; percentage: number | null };
    impact: {
      proposals: number;
      linked_candidates: number;
      decision_influence: boolean | null;
      findings: number;
      evidence_refs: number | null;
    };
    communications: {
      sent: number;
      received: number;
      items: {
        event_id: string | null;
        communication_id: string | null;
        sender_agent_id: string | null;
        receiver: string | null;
        timestamp: string | null;
        message_type: string | null;
        status: string | null;
        related_event_id: string | null;
      }[];
    };
    activity_count: number;
    timeline: TransparencyTimelineItem[];
  } | null;
  selected_event: TransparencyTimelineItem | null;
  comparison: {
    agent_id: string;
    role: string | null;
    activity_count: number;
    communications: number;
    memory_used: number;
    model_calls: number;
    execution_count: number | null;
    contribution_units: number;
    contribution_percentage: number | null;
    decision_influence: boolean | null;
  }[];
  communication_graph: {
    nodes: { agent_id: string }[];
    edges: { from: string; to: string; count: number }[];
  };
  communications: {
    event_id: string | null;
    communication_id: string | null;
    sender_agent_id: string | null;
    receiver: string | null;
    timestamp: string | null;
    message_type: string | null;
    status: string | null;
    related_event_id: string | null;
  }[];
  related_links: { label: string; href: string }[];
  live: boolean;
};

export type AgentProfileResponse = {
  note: string;
  prompt_note: string | null;
  event_note: string | null;
  contribution_note: string | null;
  impact_note: string | null;
  project_id: string;
  run: AgentTransparencyResponse["run"];
  identity: {
    project_id: string;
    run_id: string;
    agent_id: string;
    role: string | null;
    viewpoint: string | null;
    responsibilities: string | null;
    status: string | null;
    memory_scope: string | null;
  };
  configuration: {
    model: string | null;
    provider: string | null;
    model_identifier: string | null;
    temperature: number | null;
    memory_scope: string | null;
    capabilities: string[];
    configuration_status: string;
    prompt_status: string;
    prompt_note: string | null;
  };
  activity: {
    activity_count: number;
    communications_sent: number;
    communications_received: number;
    memory_stored: number;
    memory_used: number;
    model_calls: number;
    execution_count: number | null;
    execution_duration: number | null;
    evidence_refs: number | null;
    proposal_count: number;
    critique_count: number;
  };
  contribution: { units: number; percentage: number | null; decision_influence: boolean | null };
  impact: {
    findings: number;
    evidence_refs: number | null;
    proposals: number;
    linked_candidates: number;
    decision_influence: boolean | null;
  };
  memory: {
    memory_scope: string | null;
    stored: number;
    used: number;
    retrieval_count: number;
    memory_ids: string[];
  };
  communications: {
    sent: number;
    received: number;
    total: number;
    communication_ids: string[];
    peer_communication: boolean;
  };
  event: TransparencyTimelineItem | null;
  timeline: TransparencyTimelineItem[];
  related_links: { label: string; href: string }[];
  live: boolean;
};

export type AgentActivityItem = {
  event_id: string | null;
  event_type: string | null;
  category: string | null;
  stage: string | null;
  timestamp: string | null;
  status: string | null;
  title: string | null;
  source_kind: string | null;
  source_event_id: string | null;
};

export type AgentActivityListItem = {
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  memory_scope: string | null;
  activity_count: number;
  communication_count: number;
  exploration_count: number;
  proposal_count: number;
  critique_count: number;
  execution_count: number | null;
  memory_stored: number;
  memory_used: number;
  model_calls: number;
  contribution_units: number;
  contribution_percentage: number | null;
  decision_influence: boolean | null;
  decision_influence_count: number | null;
  current_activity: AgentActivityItem | null;
};

export type AgentActivityWorkspaceResponse = {
  note: string;
  prompt_note: string | null;
  event_note: string | null;
  memory_note: string | null;
  communication_note: string | null;
  contribution_note: string | null;
  impact_note: string | null;
  empty_activity: string | null;
  empty_graph: string | null;
  empty_agents: string | null;
  empty_memory: string | null;
  empty_research: string | null;
  project_id: string;
  run: {
    run_id: string;
    project_id: string;
    question: string | null;
    state: string;
    started_at: string | null;
    completed_at: string | null;
    duration: number | null;
    live: boolean;
    terminal: boolean;
  };
  agents: AgentActivityListItem[];
  selected: {
    identity: AgentProfileResponse["identity"];
    configuration: AgentProfileResponse["configuration"];
    current_activity: AgentActivityItem | null;
    empty_activity: string | null;
    empty_memory?: string | null;
    empty_research?: string | null;
    timeline: AgentActivityItem[];
    memory: {
      note?: string;
      memory_scope: string | null;
      stored: number;
      used: number;
      retrieval_count: number;
      records: {
        memory_id: string | null;
        timestamp: string | null;
        scope: string | null;
        memory_type: string | null;
        source_type: string | null;
      }[];
      retrievals: {
        memory_id: string | null;
        memory_ids: string[];
        timestamp: string | null;
        retrieval_count: number | null;
        event_id: string | null;
      }[];
    };
    research: {
      event_id: string | null;
      timestamp: string | null;
      exploration_type: string | null;
      evidence_reference_count: number | null;
      candidate_id: string | null;
      evidence_references: string[];
      title: string | null;
    }[];
    communications: {
      note?: string;
      sent: number;
      received: number;
      total: number;
      peer_communication: boolean;
      items: {
        communication_id: string | null;
        timestamp: string | null;
        sender: string | null;
        receiver: string | null;
        communication_type: string | null;
        related_event_id: string | null;
      }[];
    };
    contribution: {
      label?: string;
      units: number;
      percentage: number | null;
      decision_influence: boolean | null;
    };
    impact: {
      label?: string;
      findings: number;
      evidence_refs: number | null;
      proposals: number;
      linked_candidates: number;
      decision_influence: boolean | null;
    };
  } | null;
  selected_event: AgentActivityItem | null;
  collaboration: {
    note?: string;
    nodes: { agent_id: string }[];
    edges: {
      communication_id: string | null;
      sender_agent_id: string;
      receiver_agent_id: string;
      communication_type: string | null;
      timestamp: string | null;
      related_event_id: string | null;
    }[];
  };
  related_links: { label: string; href: string }[];
  live: boolean;
  limit: number | null;
  offset: number | null;
};

export type CollaborationAgentCard = {
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  activity_count: number;
  communication_sent: number | null;
  communication_received: number | null;
  communication_total: number | null;
  peer_count: number;
  memory_stored: number;
  memory_used: number;
  model_calls: number;
  execution_count: number | null;
  contribution_units: number;
  contribution_percentage: number | null;
  decision_influence: boolean | null;
};

export type CollaborationCommunication = {
  communication_id: string | null;
  timestamp: string | null;
  sender_agent_id: string | null;
  receiver_agent_id: string | null;
  communication_type: string | null;
  related_event_id: string | null;
  source_kind: string | null;
  source_event_id: string | null;
  note?: string | null;
};

export type AgentCollaborationResponse = {
  note: string;
  communication_note: string | null;
  graph_note: string | null;
  empty_graph: string | null;
  empty_agents: string | null;
  empty_communications: string | null;
  project_id: string;
  run: AgentActivityWorkspaceResponse["run"];
  agents: CollaborationAgentCard[];
  selected_agent: CollaborationAgentCard | null;
  communications: CollaborationCommunication[];
  collaboration: {
    note?: string;
    nodes: { agent_id: string }[];
    edges: {
      sender_agent_id: string;
      receiver_agent_id: string;
      count?: number;
      communication_id: string | null;
      communication_type: string | null;
      timestamp: string | null;
      related_event_id: string | null;
    }[];
  };
  selected_communication: CollaborationCommunication | null;
  selected_event: AgentActivityItem | null;
  related_links: { label: string; href: string }[];
  live: boolean;
};

export type ConversationTimelineItem = {
  id: string;
  timestamp: string | null;
  category: string | null;
  type: string | null;
  stage: string | null;
  status: string | null;
  title: string | null;
  agent_id: string | null;
  role: string | null;
  source_kind: string | null;
  source_event_id: string | null;
  communication_id: string | null;
  related_agent_id: string | null;
  related_event_id: string | null;
  related_candidate_id: string | null;
  related_memory_id: string | null;
  communication_type: string | null;
  evidence_reference_count: number | null;
  sender_agent_id: string | null;
  receiver_agent_id: string | null;
};

export type ConversationTimelineAgent = {
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  activity_count: number;
  communication_count: number;
  memory_stored: number;
  memory_used: number;
};

export type AgentConversationTimelineResponse = {
  note: string;
  event_note: string | null;
  communication_note: string | null;
  memory_note: string | null;
  evidence_note: string | null;
  empty: string | null;
  empty_communication: string | null;
  empty_agents: string | null;
  project_id: string;
  run: AgentActivityWorkspaceResponse["run"];
  agents: ConversationTimelineAgent[];
  selected_agent: ConversationTimelineAgent | null;
  categories: string[];
  timeline: ConversationTimelineItem[];
  selected_event: ConversationTimelineItem | null;
  related_links: { label: string; href: string }[];
  has_final_result: boolean;
  live: boolean;
  empty_state: string | null;
  limit: number | null;
  offset: number | null;
  total: number | null;
};

export type ResearchActivityItem = {
  event_id: string;
  timestamp: string | null;
  event_type: string | null;
  category: string | null;
  title: string | null;
  stage: string | null;
  status: string | null;
  agent_id: string | null;
  source_kind: string | null;
  source_event_id: string | null;
  evidence_reference_count: number | null;
  evidence_reference_ids: string[];
  source_ids: string[];
  related_memory_id: string | null;
  related_candidate_id: string | null;
  context_source_count: number | null;
};

export type ResearchSourceItem = {
  source_id: string;
  source_kind: string | null;
  source_type: string | null;
  source_event_id: string | null;
  timestamp: string | null;
  reference_count: number | null;
};

export type ResearchEvidenceItem = {
  evidence_id: string;
  source_kind: string | null;
  source_id: string | null;
  related_event_id: string | null;
  timestamp: string | null;
  count: number | null;
};

export type ResearchMemoryItem = {
  memory_id: string | null;
  timestamp: string | null;
  scope: string | null;
  memory_type: string | null;
  source_type: string | null;
  related_research_event_id: string | null;
  retrieval_count: number | null;
  kind: string | null;
};

export type ResearchCommunicationItem = {
  communication_id: string | null;
  timestamp: string | null;
  sender_agent_id: string | null;
  receiver_agent_id: string | null;
  communication_type: string | null;
  related_event_id: string | null;
  note: string | null;
};

export type ResearchDecisionItem = {
  kind: string | null;
  related_id: string | null;
  related_event_id: string | null;
  timestamp: string | null;
  note: string | null;
};

export type ResearchAgentCard = {
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  memory_scope: string | null;
  research_activity_count: number;
  evidence_reference_count: number | null;
  source_reference_count: number | null;
  memory_stored: number;
  memory_used: number;
};

export type AgentResearchTransparencyResponse = {
  note: string;
  event_note: string | null;
  evidence_note: string | null;
  memory_note: string | null;
  communication_note: string | null;
  decision_note: string | null;
  empty_agent: string | null;
  empty_research: string | null;
  empty_evidence: string | null;
  empty_source: string | null;
  empty_agents: string | null;
  project_id: string;
  run: AgentActivityWorkspaceResponse["run"];
  agents: ResearchAgentCard[];
  selected_agent: ResearchAgentCard | null;
  summary: {
    research_activity_count: number;
    research_event_count: number;
    evidence_reference_count: number | null;
    source_reference_count: number | null;
    first_research_at: string | null;
    last_research_at: string | null;
  } | null;
  research_activities: ResearchActivityItem[];
  sources: ResearchSourceItem[];
  evidence_references: ResearchEvidenceItem[];
  memory_relationships: ResearchMemoryItem[];
  communication_relationships: ResearchCommunicationItem[];
  decision_relationships: ResearchDecisionItem[];
  selected_event: ResearchActivityItem | null;
  selected_source: ResearchSourceItem | null;
  related_links: { label: string; href: string }[];
  live: boolean;
  empty_state: string | null;
  limit: number | null;
  offset: number | null;
  total: number | null;
};

export type MemoryTransparencyRecord = {
  memory_id: string;
  agent_id: string;
  run_id: string | null;
  project_id: string;
  timestamp: string | null;
  created_at: string | null;
  scope: string | null;
  memory_type: string | null;
  source_type: string | null;
  related_event_id: string | null;
  related_source_id: string | null;
  stored: boolean | null;
  used_count: number | null;
  retrieval_count: number | null;
};

export type MemoryRetrievalItem = {
  event_id: string;
  timestamp: string | null;
  agent_id: string | null;
  memory_ids: string[];
  retrieval_count: number | null;
  stage: string | null;
  status: string | null;
  source_kind: string | null;
  category: string | null;
};

export type MemoryTimelineItem = {
  timestamp: string | null;
  category: string | null;
  event_id: string | null;
  memory_ids: string[];
  stage: string | null;
  status: string | null;
  memory_id: string | null;
};

export type MemoryAgentCard = {
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  memory_scope: string | null;
  memory_count: number;
  memory_stored_count: number | null;
  memory_used_count: number | null;
  memory_retrieval_count: number | null;
};

export type AgentMemoryTransparencyResponse = {
  note: string;
  memory_note: string | null;
  communication_note: string | null;
  event_note: string | null;
  ownership_note: string | null;
  related_note: string | null;
  empty_agents: string | null;
  empty_activity: string | null;
  empty_retrieval: string | null;
  empty_stored_no_retrieval: string | null;
  empty_retrieval_no_stored: string | null;
  project_id: string;
  run: AgentActivityWorkspaceResponse["run"];
  agents: MemoryAgentCard[];
  selected_agent: MemoryAgentCard | null;
  summary: {
    memory_stored_count: number | null;
    memory_retrieval_count: number | null;
    memory_used_count: number | null;
    memory_scope: string | null;
    memory_record_count: number | null;
  } | null;
  records: MemoryTransparencyRecord[];
  retrievals: MemoryRetrievalItem[];
  timeline: MemoryTimelineItem[];
  research_relationships: {
    research_event_id: string | null;
    source_id: string | null;
    timestamp: string | null;
    evidence_reference_count: number | null;
    memory_id: string | null;
    note: string | null;
  }[];
  communication_relationships: {
    communication_id: string | null;
    timestamp: string | null;
    sender_agent_id: string | null;
    receiver_agent_id: string | null;
    communication_type: string | null;
    related_event_id: string | null;
    note: string | null;
  }[];
  selected_memory: MemoryTransparencyRecord | null;
  selected_event: MemoryRetrievalItem | null;
  related_links: { label: string; href: string }[];
  live: boolean;
  empty_state: string | null;
  limit: number | null;
  offset: number | null;
  total: number | null;
};

export type PerformanceAgentCard = {
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  activity_count: number | null;
  contribution_units: number | null;
  contribution_percentage: number | null;
};

export type PerformanceComparisonRow = {
  agent_id: string;
  role: string | null;
  activity_count: number | null;
  exploration_count: number | null;
  proposal_count: number | null;
  critique_count: number | null;
  communications_sent: number | null;
  communications_received: number | null;
  memory_stored: number | null;
  memory_used: number | null;
  contribution_units: number | null;
  contribution_percentage: number | null;
  decision_influence: boolean | null;
  finding_count: number | null;
  model_calls: number | null;
  execution_count: number | null;
};

export type AgentPerformanceTransparencyResponse = {
  note: string;
  event_note: string | null;
  contribution_note: string | null;
  impact_note: string | null;
  comparison_note: string | null;
  result_note: string | null;
  live_note: string | null;
  score_unavailable: string | null;
  percentage_unavailable: string | null;
  empty_select: string | null;
  empty_performance: string | null;
  empty_contribution: string | null;
  empty_impact: string | null;
  empty_agents: string | null;
  project_id: string;
  run: AgentActivityWorkspaceResponse["run"];
  agents: PerformanceAgentCard[];
  selected_agent: PerformanceAgentCard | null;
  overview: Record<string, unknown> | null;
  performance: Record<string, unknown> | null;
  performance_score: number | null;
  contribution: Record<string, unknown> | null;
  impact: Record<string, unknown> | null;
  breakdown: Record<string, unknown> | null;
  comparison: PerformanceComparisonRow[];
  comparison_note_text: string | null;
  selected_event: {
    event_id: string | null;
    timestamp: string | null;
    event_type: string | null;
    category: string | null;
    stage: string | null;
    status: string | null;
    title: string | null;
    source_kind: string | null;
    note: string | null;
  } | null;
  final_result: {
    available: boolean;
    status: string;
    href: string;
    note: string;
  } | null;
  related_links: { label: string; href: string }[];
  live: boolean;
  empty_state: string | null;
  empty_performance_state: string | null;
  empty_contribution_state: string | null;
  empty_impact_state: string | null;
  percentage_note: string | null;
  identity: Record<string, unknown> | null;
  configuration: {
    model: string | null;
    provider: string | null;
    model_identifier: string | null;
    temperature: number | null;
    prompt_note: string | null;
  } | null;
};

export type DecisionAgentCard = {
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  proposal_count: number | null;
  critique_count: number | null;
  votes_cast: number | null;
  decision_influence: boolean | null;
};

export type DecisionComparisonRow = {
  agent_id: string;
  role: string | null;
  proposal_count: number | null;
  critique_count: number | null;
  votes_cast: number | null;
  contribution_units: number | null;
  contribution_percentage: number | null;
  decision_influence: boolean | null;
};

export type AgentDecisionTransparencyResponse = {
  note: string;
  event_note: string | null;
  contribution_note: string | null;
  impact_note: string | null;
  comparison_note: string | null;
  result_note: string | null;
  participation_note: string | null;
  critique_note: string | null;
  judge_note: string | null;
  live_note: string | null;
  live_records_note: string | null;
  empty_select: string | null;
  empty_activity: string | null;
  empty_proposals: string | null;
  empty_critiques: string | null;
  empty_votes: string | null;
  empty_votes_run: string | null;
  empty_result: string | null;
  empty_agents: string | null;
  project_id: string;
  run: AgentActivityWorkspaceResponse["run"];
  agents: DecisionAgentCard[];
  selected_agent: DecisionAgentCard | null;
  overview: Record<string, unknown> | null;
  proposals: Record<string, unknown>[];
  critiques: Record<string, unknown>[];
  votes: Record<string, unknown>[];
  timeline: Record<string, unknown>[];
  contribution: Record<string, unknown> | null;
  impact: Record<string, unknown> | null;
  comparison: DecisionComparisonRow[];
  selected_event: Record<string, unknown> | null;
  selected_candidate: Record<string, unknown> | null;
  final_result: {
    available: boolean;
    status: string;
    href: string;
    note: string;
    output_id: string | null;
    recorded_at: string | null;
  } | null;
  related_links: { label: string; href: string }[];
  live: boolean;
  empty_state: string | null;
  empty_activity_state: string | null;
  empty_proposals_state: string | null;
  empty_critiques_state: string | null;
  empty_votes_state: string | null;
  identity: Record<string, unknown> | null;
  vote_telemetry_available: boolean;
};

export type EvidenceAgentCard = {
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  memory_scope: string | null;
  research_activity_count: number | null;
  source_count: number | null;
  evidence_reference_count: number | null;
  memory_stored: number | null;
  memory_used: number | null;
};

export type EvidenceTimelineItem = {
  timestamp: string | null;
  category: string | null;
  event_id: string | null;
  agent_id: string | null;
  source_id: string | null;
  evidence_id: string | null;
  memory_id: string | null;
  communication_id: string | null;
  related_event_id: string | null;
  title: string | null;
  event_type: string | null;
  source_kind: string | null;
  evidence_reference_count: number | null;
  source_count: number | null;
};

export type AgentEvidenceTransparencyResponse = {
  note: string;
  event_note: string | null;
  evidence_note: string | null;
  memory_note: string | null;
  communication_note: string | null;
  decision_note: string | null;
  live_note: string | null;
  empty_agent: string | null;
  empty_research: string | null;
  empty_evidence: string | null;
  empty_source: string | null;
  empty_memory: string | null;
  empty_communication: string | null;
  empty_agents: string | null;
  project_id: string;
  run: AgentActivityWorkspaceResponse["run"];
  agents: EvidenceAgentCard[];
  selected_agent: EvidenceAgentCard | null;
  summary: {
    research_activity_count: number | null;
    source_count: number | null;
    evidence_reference_count: number | null;
    memory_count: number | null;
    communication_count: number | null;
    first_research_at: string | null;
    last_research_at: string | null;
  } | null;
  research_activities: ResearchActivityItem[];
  sources: ResearchSourceItem[];
  evidence_references: ResearchEvidenceItem[];
  memory_records: {
    memory_id: string | null;
    timestamp: string | null;
    scope: string | null;
    memory_type: string | null;
    source_type: string | null;
    related_event_id: string | null;
    retrieval_count: number | null;
    used_count: number | null;
    kind: string | null;
  }[];
  communications: ResearchCommunicationItem[];
  timeline: EvidenceTimelineItem[];
  decision_relationships: ResearchDecisionItem[];
  selected_event: ResearchActivityItem | null;
  selected_source: ResearchSourceItem | null;
  selected_evidence: ResearchEvidenceItem | null;
  related_links: { label: string; href: string }[];
  live: boolean;
  empty_state: string | null;
  limit: number | null;
  offset: number | null;
  total: number | null;
};

export type ExecutionAgentCard = {
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  execution_count: number | null;
  model_call_count: number | null;
  duration_ms: number | null;
};

export type ExecutionTimelineItem = {
  timestamp: string | null;
  category: string | null;
  event_type: string | null;
  title: string | null;
  event_id: string | null;
  agent_id: string | null;
  status: string | null;
  duration_ms: number | null;
  related_event_id: string | null;
  evidence_reference_count: number | null;
  source_reference_count: number | null;
  note?: string | null;
};

export type AgentExecutionTransparencyResponse = {
  note: string;
  event_note: string | null;
  model_note: string | null;
  privacy_note: string | null;
  live_note: string | null;
  empty_select: string | null;
  empty_execution: string | null;
  empty_model: string | null;
  empty_research: string | null;
  empty_communication: string | null;
  empty_agents: string | null;
  empty_result: string | null;
  project_id: string;
  run: AgentActivityWorkspaceResponse["run"];
  agents: ExecutionAgentCard[];
  selected_agent: ExecutionAgentCard | null;
  summary: {
    execution_count: number | null;
    execution_start: string | null;
    execution_end: string | null;
    duration: number | null;
    event_count: number | null;
    model_call_count: number | null;
    research_count: number | null;
    communication_count: number | null;
  } | null;
  executions: {
    event_id: string;
    timestamp: string | null;
    agent_id: string | null;
    status: string | null;
    duration_ms: number | null;
    event_type: string | null;
  }[];
  model_calls: {
    model_call_id: string;
    agent_id: string | null;
    timestamp: string | null;
    model: string | null;
    related_event_id: string | null;
  }[];
  research_activities: {
    event_id: string;
    timestamp: string | null;
    event_type: string | null;
    title: string | null;
    evidence_reference_count: number | null;
    source_reference_count: number | null;
    related_event_id: string | null;
  }[];
  communications: ResearchCommunicationItem[];
  timeline: ExecutionTimelineItem[];
  comparison: {
    agent_id: string;
    role: string | null;
    execution_count: number | null;
    model_calls: number | null;
  }[];
  selected_event: ExecutionTimelineItem | null;
  final_result: {
    available: boolean;
    status: string;
    href: string;
    note: string;
    output_id: string | null;
    recorded_at: string | null;
  } | null;
  related_links: { label: string; href: string }[];
  live: boolean;
  empty_state: string | null;
  limit: number | null;
  offset: number | null;
  total: number | null;
};

export type TrustAgentCard = {
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  trust_score: number | null;
  ledger_matched: number | null;
};

export type TrustTimelineItem = {
  timestamp: string | null;
  category: string | null;
  event_type: string | null;
  title: string | null;
  event_id: string | null;
  agent_id: string | null;
  scope: string | null;
  note: string | null;
  related_event_id: string | null;
};

export type AgentTrustTransparencyResponse = {
  note: string;
  event_note: string | null;
  privacy_note: string | null;
  evidence_note: string | null;
  related_note: string | null;
  live_note: string | null;
  empty_select: string | null;
  empty_trust: string | null;
  empty_validation: string | null;
  empty_verification: string | null;
  empty_agents: string | null;
  empty_result: string | null;
  project_id: string;
  run: AgentActivityWorkspaceResponse["run"];
  agents: TrustAgentCard[];
  selected_agent: TrustAgentCard | null;
  summary: {
    trust_score: number | null;
    trust_status: string | null;
    reliability_status: string | null;
    verification_count: number | null;
    validation_count: number | null;
    supported: number | null;
    unsupported: number | null;
    contradicted: number | null;
    finding_count: number | null;
    referenced_source_count: number | null;
  } | null;
  run_trust_gate: {
    scope: string | null;
    available: boolean;
    event_id: string | null;
    timestamp: string | null;
    trusted: number | null;
    quarantined: number | null;
    rejected: number | null;
    deduplicated: number | null;
    snapshot_version: string | null;
    note: string | null;
  } | null;
  verification: {
    finding_count: number | null;
    ledger_matched: number | null;
    supported: number | null;
    unsupported: number | null;
    contradicted: number | null;
  } | null;
  validations: Record<string, unknown>[];
  referenced_sources: {
    source_id: string;
    trust_status: string | null;
    source_class: string | null;
    timestamp: string | null;
    note: string | null;
  }[];
  decision_relationships: {
    event_id: string | null;
    timestamp: string | null;
    event_type: string | null;
    note: string | null;
  }[];
  communications: ResearchCommunicationItem[];
  timeline: TrustTimelineItem[];
  selected_event: TrustTimelineItem | null;
  final_result: {
    available: boolean;
    status: string;
    href: string;
    note: string;
    output_id: string | null;
    recorded_at: string | null;
  } | null;
  related_links: { label: string; href: string }[];
  live: boolean;
  empty_state: string | null;
  limit: number | null;
  offset: number | null;
  total: number | null;
};

export type ContributionAgentCard = {
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  units: number | null;
  percentage: number | null;
};

export type ContributionTimelineItem = {
  timestamp: string | null;
  category: string | null;
  event_type: string | null;
  title: string | null;
  event_id: string | null;
  agent_id: string | null;
  note: string | null;
  related_event_id: string | null;
};

export type AgentContributionTransparencyResponse = {
  note: string;
  event_note: string | null;
  privacy_note: string | null;
  evidence_note: string | null;
  related_note: string | null;
  influence_note: string | null;
  addend_note: string | null;
  formula: string | null;
  live_note: string | null;
  empty_select: string | null;
  empty_contribution: string | null;
  empty_voting: string | null;
  empty_voting_agent: string | null;
  empty_verification: string | null;
  empty_percentage: string | null;
  empty_agents: string | null;
  empty_result: string | null;
  project_id: string;
  run: AgentActivityWorkspaceResponse["run"];
  agents: ContributionAgentCard[];
  selected_agent: ContributionAgentCard | null;
  summary: {
    units: number | null;
    percentage: number | null;
    percentage_note: string | null;
    meaningful_event_count: number | null;
    evidence_reference_count: number | null;
    proposal_count: number | null;
    critique_count: number | null;
    votes_cast: number | null;
  } | null;
  activity_inputs: {
    meaningful_event_count: number | null;
    event_types: Record<string, number>;
    evidence_ref_count: number | null;
    proposal_count: number | null;
    critique_count: number | null;
    note: string | null;
  } | null;
  evidence: {
    evidence_reference_count: number | null;
    source_count: number | null;
    context_pack_count: number | null;
    finding_count: number | null;
    note: string | null;
  } | null;
  proposals: { event_id: string | null; timestamp: string | null; event_type: string | null; note: string | null }[];
  critiques: { event_id: string | null; timestamp: string | null; event_type: string | null; note: string | null }[];
  voting: { votes_cast: number | null; note: string | null; empty: string | null } | null;
  verification: {
    finding_count: number | null;
    ledger_matched: number | null;
    supported: number | null;
    unsupported: number | null;
    contradicted: number | null;
  } | null;
  decision: {
    decision_influence: boolean | null;
    proven: boolean | null;
    selected_candidate_count: number | null;
    selected_candidate_ids: string[];
    linked_candidate_count: number | null;
    note: string | null;
  } | null;
  comparison: {
    agent_id: string;
    role: string | null;
    units: number | null;
    percentage: number | null;
    selected: boolean;
  }[];
  limitations: string[];
  timeline: ContributionTimelineItem[];
  selected_event: ContributionTimelineItem | null;
  final_result: {
    available: boolean;
    status: string;
    href: string;
    note: string;
    output_id: string | null;
    recorded_at: string | null;
  } | null;
  related_links: { label: string; href: string }[];
  live: boolean;
  empty_state: string | null;
  limit: number | null;
  offset: number | null;
  total: number | null;
};

export type ImpactAgentCard = {
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  findings_count: number | null;
  proposal_count: number | null;
  critique_count: number | null;
  decision_influence: boolean | null;
};

export type ImpactTimelineItem = {
  timestamp: string | null;
  category: string | null;
  event_type: string | null;
  title: string | null;
  event_id: string | null;
  agent_id: string | null;
  note: string | null;
  related_event_id: string | null;
  candidate_id: string | null;
};

export type AgentImpactTransparencyResponse = {
  note: string;
  event_note: string | null;
  privacy_note: string | null;
  evidence_note: string | null;
  memory_note: string | null;
  related_note: string | null;
  influence_note: string | null;
  contribution_note: string | null;
  live_note: string | null;
  empty_select: string | null;
  empty_impact: string | null;
  empty_influence: string | null;
  empty_voting: string | null;
  empty_voting_agent: string | null;
  empty_percentage: string | null;
  empty_agents: string | null;
  empty_result: string | null;
  project_id: string;
  run: AgentActivityWorkspaceResponse["run"];
  agents: ImpactAgentCard[];
  selected_agent: ImpactAgentCard | null;
  observable_impact: {
    findings_count: number | null;
    proposal_count: number | null;
    critique_count: number | null;
    linked_candidate_count: number | null;
    linked_candidate_ids: string[];
    selected_candidate_count: number | null;
    selected_candidate_ids: string[];
    evidence_ref_count: number | null;
    unique_evidence_refs: number | null;
    evidence_refs: string[];
  } | null;
  decision_influence: {
    decision_influence: boolean | null;
    decision_influence_label: string | null;
    note: string | null;
    empty: string | null;
  } | null;
  contribution: {
    contribution_units: number | null;
    contribution_percentage: number | null;
    percentage_note: string | null;
    meaningful_event_count: number | null;
    evidence_ref_count: number | null;
    proposal_count: number | null;
    critique_count: number | null;
    verification: Record<string, number | null> | null;
    note: string | null;
  } | null;
  evidence: {
    evidence_ref_count: number | null;
    unique_evidence_refs: number | null;
    evidence_refs: string[];
    note: string | null;
  } | null;
  research: {
    research_activity_count: number | null;
    source_count: number | null;
    evidence_reference_count: number | null;
    note: string | null;
  } | null;
  memory: { memory_count: number | null; memory_stored_count: number | null; note: string | null } | null;
  proposals: {
    event_id: string | null;
    agent_id: string | null;
    timestamp: string | null;
    event_type: string | null;
    candidate_id: string | null;
    status: string | null;
    related_event_id: string | null;
    note: string | null;
  }[];
  critiques: {
    event_id: string | null;
    agent_id: string | null;
    timestamp: string | null;
    event_type: string | null;
    candidate_id: string | null;
    related_event_id: string | null;
    note: string | null;
  }[];
  voting: {
    votes_cast: number | null;
    agent_identity_proven: boolean | null;
    note: string | null;
    empty: string | null;
  } | null;
  related_records: {
    kind: string | null;
    event_id: string | null;
    timestamp: string | null;
    candidate_id: string | null;
    note: string | null;
  }[];
  communications: ResearchCommunicationItem[];
  comparison: {
    agent_id: string;
    role: string | null;
    findings_count: number | null;
    proposal_count: number | null;
    decision_influence: boolean | null;
    contribution_units: number | null;
    selected: boolean;
  }[];
  limitations: string[];
  performance_activity_count: number | null;
  timeline: ImpactTimelineItem[];
  selected_event: ImpactTimelineItem | null;
  selected_candidate: { candidate_id: string; status: string | null; note: string | null } | null;
  final_result: {
    available: boolean;
    status: string;
    href: string;
    note: string;
    output_id: string | null;
    recorded_at: string | null;
  } | null;
  related_links: { label: string; href: string }[];
  live: boolean;
  empty_state: string | null;
  limit: number | null;
  offset: number | null;
  total: number | null;
};

export type OverviewAgentCard = {
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  activity_count: number | null;
  communication_count: number | null;
  contribution_units: number | null;
  decision_influence: boolean | null;
};

export type OverviewTimelineItem = {
  timestamp: string | null;
  category: string | null;
  event_type: string | null;
  title: string | null;
  event_id: string | null;
  agent_id: string | null;
  note: string | null;
  related_event_id: string | null;
};

export type AgentObservabilityOverviewResponse = {
  note: string;
  privacy_note: string | null;
  event_note: string | null;
  score_unavailable: string | null;
  trust_score_unavailable: string | null;
  live_note: string | null;
  empty_select: string | null;
  empty_overview: string | null;
  empty_agents: string | null;
  empty_result: string | null;
  project_id: string;
  run: AgentActivityWorkspaceResponse["run"];
  status: { state: string | null; live: boolean; terminal: boolean; live_note: string | null } | null;
  agents: OverviewAgentCard[];
  selected_agent: OverviewAgentCard | null;
  agent: {
    agent_id: string;
    role: string | null;
    viewpoint: string | null;
    responsibilities: string | null;
    status: string | null;
    memory_scope: string | null;
  } | null;
  activity: Record<string, number | string | null> | null;
  research: Record<string, number | string | null> | null;
  evidence: Record<string, number | string | null> | null;
  memory: Record<string, number | string | null> | null;
  execution: Record<string, number | string | null> | null;
  performance: Record<string, number | string | boolean | null> | null;
  trust: Record<string, number | string | boolean | null> | null;
  contribution: {
    contribution_units?: number | null;
    contribution_percentage?: number | null;
    percentage_note?: string | null;
    meaningful_event_count?: number | null;
    evidence_ref_count?: number | null;
    proposal_count?: number | null;
    critique_count?: number | null;
    verification?: Record<string, number | null> | null;
    note?: string | null;
    href?: string | null;
  } | null;
  decision: Record<string, number | string | boolean | null> | null;
  impact: Record<string, number | string | boolean | null> | null;
  collaboration: Record<string, number | string | boolean | null> | null;
  timeline: OverviewTimelineItem[];
  selected_event: OverviewTimelineItem | null;
  final_result: {
    available: boolean;
    status: string | null;
    href: string | null;
    note: string | null;
    output_id: string | null;
    recorded_at: string | null;
  } | null;
  navigation: { label: string; href: string }[];
  live: boolean;
  empty_state: string | null;
  limit: number | null;
  offset: number | null;
  total: number | null;
};

export type UnifiedTimelineItem = {
  id: string;
  timestamp: string | null;
  agent_id: string | null;
  category: string;
  event_id: string | null;
  event_type: string | null;
  title: string | null;
  status: string | null;
  related_event_id: string | null;
  related_source_id: string | null;
  related_memory_id: string | null;
  related_candidate_id: string | null;
  communication_id: string | null;
  model: string | null;
  sender_agent_id: string | null;
  receiver_agent_id: string | null;
  counts: Record<string, number | null> | null;
  note: string | null;
};

export type AgentUnifiedTimelineResponse = {
  note: string;
  privacy_note: string | null;
  related_note: string | null;
  live_note: string | null;
  empty_timeline: string | null;
  empty_agents: string | null;
  empty_result: string | null;
  project_id: string;
  run: AgentActivityWorkspaceResponse["run"];
  agent_id: string | null;
  agents: { agent_id: string; role: string | null; viewpoint: string | null }[];
  available_categories: string[];
  category: string | null;
  timeline: UnifiedTimelineItem[];
  selected_event: UnifiedTimelineItem | null;
  final_result: {
    available: boolean;
    status: string | null;
    href: string | null;
    note: string | null;
    output_id: string | null;
    recorded_at: string | null;
  } | null;
  navigation: { label: string; href: string }[];
  live: boolean;
  empty_state: string | null;
  limit: number | null;
  offset: number | null;
  total: number | null;
};

export type ObservabilitySearchItem = {
  id: string;
  timestamp: string | null;
  agent_id: string | null;
  category: string;
  title: string | null;
  event_id: string | null;
  event_type: string | null;
  status: string | null;
  related_event_id: string | null;
  related_source_id: string | null;
  related_memory_id: string | null;
  related_candidate_id: string | null;
  communication_id: string | null;
  model: string | null;
  counts: Record<string, number | null> | null;
  href: string | null;
  timeline_href: string | null;
};

export type AgentObservabilitySearchResponse = {
  note: string;
  privacy_note: string | null;
  live_note: string | null;
  empty_state: string | null;
  empty_hint: string | null;
  project_id: string;
  run: AgentActivityWorkspaceResponse["run"];
  agent_id: string | null;
  agents: { agent_id: string; role: string | null; viewpoint: string | null }[];
  available_categories: string[];
  available_statuses: string[];
  category: string | null;
  query: string | null;
  status: string | null;
  items: ObservabilitySearchItem[];
  selected: ObservabilitySearchItem | null;
  navigation: { label: string; href: string }[];
  live: boolean;
  limit: number | null;
  offset: number | null;
  total: number | null;
};

export type AgentAuditRow = {
  id: string;
  timestamp: string | null;
  agent_id: string | null;
  category: string;
  title: string | null;
  status: string | null;
  event_id: string | null;
  source_id: string | null;
  memory_id: string | null;
  candidate_id: string | null;
  related_event_id: string | null;
  record_type: string | null;
  counts: Record<string, number | null> | null;
};

export type AgentAuditResponse = {
  note: string;
  privacy_note: string | null;
  live_note: string | null;
  empty_state: string | null;
  empty_filters: string | null;
  empty_telemetry: string | null;
  select_agent: string | null;
  project_id: string;
  run_id: string;
  run: AgentActivityWorkspaceResponse["run"];
  agent_id: string | null;
  agents: { agent_id: string; role: string | null; viewpoint: string | null }[];
  available_categories: string[];
  available_statuses: string[];
  filters: { category: string | null; status: string | null; from: string | null; to: string | null };
  rows: AgentAuditRow[];
  selected: AgentAuditRow | null;
  final_result: {
    available: boolean;
    status: string | null;
    href: string | null;
    note: string | null;
  } | null;
  navigation: { label: string; href: string }[];
  live: boolean;
  limit: number | null;
  offset: number | null;
  total: number | null;
};

export type AgentHealthDomain = {
  name: string;
  status: "available" | "partial" | "unavailable" | string;
  record_count: number | null;
  message: string | null;
  first_timestamp?: string | null;
  last_timestamp?: string | null;
  [key: string]: unknown;
};

export type AgentHealthResponse = {
  note: string;
  privacy_note: string | null;
  disclaimer: string | null;
  unavailable_meaning: string | null;
  live_note: string | null;
  empty_state: string | null;
  select_agent: string | null;
  empty_telemetry: string | null;
  project_id: string;
  run_id: string;
  agent_id: string | null;
  run_status: string | null;
  run: AgentActivityWorkspaceResponse["run"];
  agents: { agent_id: string; role: string | null; viewpoint: string | null }[];
  domains: AgentHealthDomain[];
  coverage: { available: number; partial: number; unavailable: number };
  domains_available: number;
  domains_partial: number;
  domains_unavailable: number;
  final_result: {
    available: boolean;
    status: string | null;
    href: string | null;
    note: string | null;
  } | null;
  navigation: { label: string; href: string }[];
  live: boolean;
  limit: number | null;
  offset: number | null;
  total: number | null;
};

export type AgentAlertRow = {
  id: string;
  agent_id: string | null;
  category: string;
  severity: string;
  title: string | null;
  message: string | null;
  timestamp: string | null;
  event_id: string | null;
  source_id: string | null;
  memory_id: string | null;
  candidate_id: string | null;
  related_event_id: string | null;
  status: string | null;
  href: string | null;
  alert_type?: string | null;
  [key: string]: unknown;
};

export type AgentAlertsResponse = {
  note: string;
  privacy_note: string | null;
  empty_state: string | null;
  empty_secondary: string | null;
  select_agent: string | null;
  live_note: string | null;
  project_id: string;
  run_id: string;
  agent_id: string | null;
  run_status: string | null;
  run: AgentActivityWorkspaceResponse["run"];
  agents: { agent_id: string; role: string | null; viewpoint: string | null }[];
  alerts: AgentAlertRow[];
  selected: AgentAlertRow | null;
  filters: { severity: string | null; domain: string | null; from: string | null; to: string | null };
  available_severities: string[];
  available_domains: string[];
  final_result: {
    available: boolean;
    status: string | null;
    href: string | null;
    note: string | null;
  } | null;
  navigation: { label: string; href: string }[];
  live: boolean;
  limit: number | null;
  offset: number | null;
  total: number;
  info_count: number;
  warning_count: number;
  domains_with_alerts: string[];
};

export type AgentObservabilityComparisonRow = {
  agent_id: string;
  role: string | null;
  viewpoint: string | null;
  status: string | null;
  activity: Record<string, number | null>;
  research: Record<string, number | null>;
  evidence: Record<string, number | null>;
  memory: Record<string, number | null>;
  execution: Record<string, number | string | null>;
  performance: { performance_score: number | null; status: string | null; score_note?: string | null };
  trust: Record<string, number | boolean | string | null>;
  contribution: {
    contribution_units: number | null;
    contribution_percentage: number | null;
    percentage_note?: string | null;
  };
  decision: Record<string, number | boolean | null>;
  impact: Record<string, number | boolean | null>;
  collaboration: Record<string, number | null>;
  health: { available_domains: number | null; partial_domains: number | null; unavailable_domains: number | null };
  alerts: { info_count: number | null; warning_count: number | null };
  hrefs: Record<string, string>;
};

export type AgentObservabilityComparisonResponse = {
  note: string;
  privacy_note: string | null;
  disclaimer: string | null;
  empty_state: string | null;
  empty_secondary: string | null;
  select_two: string | null;
  live_note: string | null;
  project_id: string;
  run_id: string;
  run_status: string | null;
  run: AgentActivityWorkspaceResponse["run"];
  agent_ids: string[];
  agents: { agent_id: string; role: string | null; viewpoint: string | null }[];
  rows: AgentObservabilityComparisonRow[];
  selected_event: {
    event_id: string;
    agent_id: string | null;
    timestamp: string | null;
    event_type: string | null;
    category: string | null;
    status: string | null;
  } | null;
  final_result: {
    available: boolean;
    status: string | null;
    href: string | null;
    note: string | null;
  } | null;
  navigation: { label: string; href: string }[];
  live: boolean;
  agent_count: number;
  selected_agent_count: number;
  final_result_available: boolean;
  limit: number | null;
  offset: number | null;
  total: number;
};

export type AgentObservabilityDetailResponse = {
  note: string;
  privacy_note: string | null;
  privacy_secondary: string | null;
  causal_note: string | null;
  live_note: string | null;
  empty_select: string | null;
  empty_detail: string | null;
  score_unavailable: string | null;
  trust_score_unavailable: string | null;
  project_id: string;
  run_id: string;
  agent: {
    id: string;
    agent_id?: string;
    role: string | null;
    viewpoint: string | null;
    responsibilities: string | null;
    status: string | null;
  };
  run_status: string | null;
  run: AgentActivityWorkspaceResponse["run"];
  activity: Record<string, number | string | null>;
  execution: Record<string, number | string | null>;
  research: Record<string, number | string | null>;
  evidence: Record<string, number | string | null>;
  memory: Record<string, number | string | null>;
  performance: Record<string, number | string | null>;
  trust: Record<string, number | string | boolean | null>;
  contribution: Record<string, number | string | boolean | object | null>;
  decision: Record<string, number | string | boolean | null>;
  impact: Record<string, number | string | boolean | null>;
  collaboration: Record<string, number | string | boolean | null>;
  health: {
    domains_available: number | null;
    domains_partial: number | null;
    domains_unavailable: number | null;
    href?: string | null;
  };
  alerts: {
    info_count: number | null;
    warning_count: number | null;
    available?: boolean | null;
    href?: string | null;
  };
  timeline: Array<{
    id?: string | null;
    event_id?: string | null;
    timestamp: string | null;
    category?: string | null;
    event_type?: string | null;
    title?: string | null;
    agent_id?: string | null;
    href?: string | null;
    [key: string]: unknown;
  }>;
  selected_event: Record<string, unknown> | null;
  final_result: {
    available: boolean;
    status: string | null;
    href: string | null;
    note: string | null;
  } | null;
  navigation: { label: string; href: string }[];
  live: boolean;
  empty_state: string | null;
  limit: number | null;
  offset: number | null;
  total: number | null;
};

export type HistoricalAgentRun = {
  run_id: string;
  project_id: string;
  question: string;
  run_status: string;
  terminal: boolean;
  live: boolean;
  started_at: string | null;
  completed_at: string | null;
  agent: {
    agent_id: string;
    role: string | null;
    viewpoint: string | null;
    memory_scope: string | null;
  };
  activity: {
    total: number;
    exploration: number;
    conversation: number;
    proposal: number;
    critique: number;
    steer: number;
  };
  communications: { sent: number; received: number };
  memory: { stored: number; used: number };
  execution: { count: number | null; total_duration_ms: number | null };
  model: { calls: number; tokens: number | null; cost: number | null; latency_ms: number | null };
  evidence: {
    findings: number;
    evidence_ref_count: number | null;
    unique_evidence_ref_count: number | null;
  };
  contribution: { units: number; percentage: number | null };
  impact: {
    findings: number;
    evidence_ref_count: number;
    proposals: number;
    linked_candidates: number;
    decision_influence: boolean | null;
  };
  discussion: { participation_count: number };
};

export type HistoricalAgentSummary = {
  agent_id: string;
  project_id: string;
  run_count: number;
  completed_run_count: number;
  failed_run_count: number;
  total_activity: number;
  total_communications_sent: number;
  total_communications_received: number;
  total_memory_used: number;
  total_memory_stored: number;
  total_model_calls: number;
  total_tokens: number | null;
  total_cost: number | null;
  total_execution_count: number | null;
  total_execution_duration_ms: number | null;
  total_findings: number;
  total_evidence_refs: number | null;
  total_proposals: number;
  total_critiques: number;
  completed_run_contribution_units: number;
  average_contribution_percentage: number | null;
  decision_influence_count: number | null;
};

export type HistoricalAgentResponse = {
  project_id: string;
  agent_id: string;
  note: string;
  summary: HistoricalAgentSummary;
  runs: HistoricalAgentRun[];
  filtered_count: number;
  sort_by: string;
  order: string;
  limit: number;
  offset: number;
};

export type HistoricalProjectAgentsResponse = {
  project_id: string;
  note: string;
  agents: {
    agent_id: string;
    role: string | null;
    run_count: number;
    last_started_at: string | null;
    last_run_id: string | null;
  }[];
  filtered_count: number;
  limit: number;
  offset: number;
};

export type ProjectObservatoryAgentRow = {
  agent_id: string;
  latest_role: string | null;
  run_count: number;
  completed_run_count: number;
  failed_run_count: number;
  activity: {
    total: number;
    exploration: number;
    conversation: number;
    proposal: number;
    critique: number;
    steer: number;
  };
  communications: { sent: number; received: number };
  memory: { stored: number; used: number };
  model: { calls: number; tokens: number | null; cost: number | null; latency_ms: number | null };
  execution: { count: number | null; duration_ms: number | null };
  evidence: { findings: number; unique_refs: number | null };
  contribution: {
    units: number;
    percentage_available_run_count: number;
    average_percentage: number | null;
  };
  impact: {
    proposals: number;
    linked_candidates: number;
    decision_influence_count: number | null;
  };
  discussion: { participation_count: number };
};

export type ProjectObservatoryRunAgentMetric = {
  agent_id: string;
  role: string | null;
  activity: number;
  communications: number;
  memory_used: number;
  model_calls: number;
  evidence_refs: number | null;
  contribution_percentage: number | null;
  decision_influence: boolean | null;
};

export type ProjectObservatoryRunRow = {
  run_id: string;
  question: string;
  status: string;
  started_at: string | null;
  live: boolean;
  agent_metrics: ProjectObservatoryRunAgentMetric[];
};

export type ProjectAgentObservatoryResponse = {
  project_id: string;
  note: string;
  runs: {
    items: ProjectObservatoryRunRow[];
    total: number;
    limit: number;
    offset: number;
  };
  agents: {
    items: ProjectObservatoryAgentRow[];
    total: number;
    limit: number;
    offset: number;
  };
  summary: {
    run_count: number;
    agent_count: number;
    completed_run_count: number;
    failed_run_count: number;
    total_activity_events: number;
    total_communications: number;
    total_memory_used: number;
    total_model_calls: number;
    total_evidence_refs: number | null;
  };
  sort_by: string;
  order: string;
};

export type AgentMemoryItem = {
  id: string;
  agent_id: string;
  project_id: string;
  run_id: string | null;
  memory_scope: string;
  memory_type: string;
  content: string;
  source_type: string | null;
  source_id: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type AgentMemoryResponse = {
  agent_id: string;
  project_id: string;
  run_id: string | null;
  memory_count: number;
  limit: number;
  offset: number;
  memories: AgentMemoryItem[];
};

export type AgentSpecPayload = {
  id: string;
  role: string;
  objective: string;
  viewpoint?: string;
  memory_scope?: string;
  intake?: AgentIntake | null;
};

export type ArenaCandidate = {
  id: string;
  family: string;
  status: string;
  summary?: string;
  critic: { defects?: { item?: string; defect?: string }[]; no_defect_record?: string | null }[];
  pairwise: { wins: number; losses: number };
  disagreement: boolean;
  verification: { claim: string; status: string }[];
  scores: Record<string, number>;
};

export type DecisionPack = {
  run_id: string;
  recommendation: string;
  rationale: string[];
  second_best: string | null;
  expected_outcomes: {
    branch: string;
    summary: string;
    impact?: number | null;
    feasibility?: number | null;
    risk?: number | null;
    stability?: number | null;
  }[];
  evidence_refs: string[];
  assumptions: string[];
  risks: { title: string; severity: string; mitigation?: string | null }[];
  unknowns: string[];
  internal_consistency: ConsistencyBreakdown;
  decision_flip_conditions: string[];
  metadata: Record<string, unknown>;
};

function apiBase(): string {
  const fromEnv = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  if (typeof window !== "undefined") {
    return `${window.location.protocol}//${window.location.hostname}:8000`;
  }
  return "http://localhost:8000";
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase()}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(detail || `${response.status} ${response.statusText}`);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export const api = {
  health: () => request<{ status: string }>("/health"),
  listProjects: () => request<Project[]>("/v1/projects"),
  listProjectSources: (projectId: string) =>
    request<ProjectSourceRow[]>(`/v1/projects/${projectId}/sources`),
  createProject: (name: string) =>
    request<Project>("/v1/projects", { method: "POST", body: JSON.stringify({ name }) }),
  getProject: (id: string) => request<Project>(`/v1/projects/${id}`),
  getProjectAgentHistoryRoster: (
    projectId: string,
    params?: { agent_id?: string; limit?: number; offset?: number },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<HistoricalProjectAgentsResponse>(`/v1/projects/${projectId}/agents/history${suffix}`);
  },
  getProjectAgentHistory: (
    projectId: string,
    agentId: string,
    params?: { sort_by?: string; order?: string; limit?: number; offset?: number },
  ) => {
    const query = new URLSearchParams();
    if (params?.sort_by) query.set("sort_by", params.sort_by);
    if (params?.order) query.set("order", params.order);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<HistoricalAgentResponse>(
      `/v1/projects/${projectId}/agents/${encodeURIComponent(agentId)}/history${suffix}`,
    );
  },
  getProjectAgentObservatory: (
    projectId: string,
    params?: {
      run_limit?: number;
      agent_limit?: number;
      run_offset?: number;
      agent_offset?: number;
      sort_by?: string;
      order?: string;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.run_limit != null) query.set("run_limit", String(params.run_limit));
    if (params?.agent_limit != null) query.set("agent_limit", String(params.agent_limit));
    if (params?.run_offset != null) query.set("run_offset", String(params.run_offset));
    if (params?.agent_offset != null) query.set("agent_offset", String(params.agent_offset));
    if (params?.sort_by) query.set("sort_by", params.sort_by);
    if (params?.order) query.set("order", params.order);
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<ProjectAgentObservatoryResponse>(
      `/v1/projects/${projectId}/agents/observatory${suffix}`,
    );
  },
  getProjectAgentTrends: (
    projectId: string,
    params?: {
      agent_id?: string;
      run_limit?: number;
      run_offset?: number;
      from?: string;
      to?: string;
      sort_by?: string;
      order?: string;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.run_limit != null) query.set("run_limit", String(params.run_limit));
    if (params?.run_offset != null) query.set("run_offset", String(params.run_offset));
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.sort_by) query.set("sort_by", params.sort_by);
    if (params?.order) query.set("order", params.order);
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentTrendsResponse>(`/v1/projects/${projectId}/agents/trends${suffix}`);
  },
  getProjectRunHistory: (
    projectId: string,
    params?: {
      limit?: number;
      offset?: number;
      from?: string;
      to?: string;
      state?: string;
      sort_by?: string;
      order?: string;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.state) query.set("state", params.state);
    if (params?.sort_by) query.set("sort_by", params.sort_by);
    if (params?.order) query.set("order", params.order);
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<ProjectRunHistoryResponse>(`/v1/projects/${projectId}/runs/history${suffix}`);
  },
  getProjectRunAnalytics: (
    projectId: string,
    params?: {
      limit?: number;
      offset?: number;
      from?: string;
      to?: string;
      state?: string;
      sort_by?: string;
      order?: string;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.state) query.set("state", params.state);
    if (params?.sort_by) query.set("sort_by", params.sort_by);
    if (params?.order) query.set("order", params.order);
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<ProjectRunAnalyticsResponse>(`/v1/projects/${projectId}/runs/analytics${suffix}`);
  },
  getProjectObservability: (
    projectId: string,
    params?: {
      run_limit?: number;
      agent_limit?: number;
      from?: string;
      to?: string;
      state?: string;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.run_limit != null) query.set("run_limit", String(params.run_limit));
    if (params?.agent_limit != null) query.set("agent_limit", String(params.agent_limit));
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.state) query.set("state", params.state);
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<ProjectOverviewResponse>(`/v1/projects/${projectId}/observability${suffix}`);
  },
  getObservabilityDrilldown: (
    projectId: string,
    params?: {
      run_id?: string;
      agent_id?: string;
      event_id?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.run_id) query.set("run_id", params.run_id);
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<ObservabilityDrilldownResponse>(
      `/v1/projects/${projectId}/observability/drilldown${suffix}`,
    );
  },
  getProjectInvestigation: (
    projectId: string,
    params?: {
      run_id?: string;
      agent_id?: string;
      event_id?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.run_id) query.set("run_id", params.run_id);
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<ObservabilityInvestigationResponse>(
      `/v1/projects/${projectId}/observability/investigation${suffix}`,
    );
  },
  getAgentTransparency: (
    projectId: string,
    runId: string,
    params?: { agent_id?: string; event_id?: string },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentTransparencyResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/transparency${suffix}`,
    );
  },
  getAgentProfile: (projectId: string, runId: string, agentId: string, params?: { event_id?: string }) => {
    const query = new URLSearchParams();
    if (params?.event_id) query.set("event_id", params.event_id);
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentProfileResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/${encodeURIComponent(agentId)}/profile${suffix}`,
    );
  },
  getAgentActivityWorkspace: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
      limit?: number;
      offset?: number;
      event_type?: string;
      stage?: string;
      from?: string;
      to?: string;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    if (params?.event_type) query.set("event_type", params.event_type);
    if (params?.stage) query.set("stage", params.stage);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentActivityWorkspaceResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/activity${suffix}`,
    );
  },
  getAgentCollaboration: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      communication_id?: string;
      event_id?: string;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.communication_id) query.set("communication_id", params.communication_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentCollaborationResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/collaboration${suffix}`,
    );
  },
  getAgentConversationTimeline: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
      category?: string;
      from?: string;
      to?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.category) query.set("category", params.category);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentConversationTimelineResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/conversation-timeline${suffix}`,
    );
  },
  getAgentResearchTransparency: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
      source_id?: string;
      from?: string;
      to?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.source_id) query.set("source_id", params.source_id);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentResearchTransparencyResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/research${suffix}`,
    );
  },
  getAgentMemoryTransparency: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      memory_id?: string;
      event_id?: string;
      source_type?: string;
      scope?: string;
      from?: string;
      to?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.memory_id) query.set("memory_id", params.memory_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.source_type) query.set("source_type", params.source_type);
    if (params?.scope) query.set("scope", params.scope);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentMemoryTransparencyResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/memory${suffix}`,
    );
  },
  getAgentPerformanceTransparency: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentPerformanceTransparencyResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/performance${suffix}`,
    );
  },
  getAgentDecisionTransparency: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
      candidate_id?: string;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.candidate_id) query.set("candidate_id", params.candidate_id);
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentDecisionTransparencyResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/decision${suffix}`,
    );
  },
  getAgentEvidenceTransparency: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
      source_id?: string;
      evidence_id?: string;
      from?: string;
      to?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.source_id) query.set("source_id", params.source_id);
    if (params?.evidence_id) query.set("evidence_id", params.evidence_id);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentEvidenceTransparencyResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/evidence${suffix}`,
    );
  },
  getAgentExecutionTransparency: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
      from?: string;
      to?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentExecutionTransparencyResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/execution${suffix}`,
    );
  },
  getAgentTrustTransparency: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
      from?: string;
      to?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentTrustTransparencyResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/trust${suffix}`,
    );
  },
  getAgentContributionTransparency: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
      from?: string;
      to?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentContributionTransparencyResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/contribution${suffix}`,
    );
  },
  getAgentImpactTransparency: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
      candidate_id?: string;
      from?: string;
      to?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.candidate_id) query.set("candidate_id", params.candidate_id);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentImpactTransparencyResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/impact${suffix}`,
    );
  },
  getAgentObservabilityOverview: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
      from?: string;
      to?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentObservabilityOverviewResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/overview${suffix}`,
    );
  },
  getAgentUnifiedTimeline: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
      from?: string;
      to?: string;
      category?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.category) query.set("category", params.category);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentUnifiedTimelineResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/timeline${suffix}`,
    );
  },
  getAgentObservabilitySearch: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
      category?: string;
      query?: string;
      from?: string;
      to?: string;
      status?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.category) query.set("category", params.category);
    if (params?.query) query.set("query", params.query);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.status) query.set("status", params.status);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentObservabilitySearchResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/search${suffix}`,
    );
  },
  getAgentAudit: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
      category?: string;
      from?: string;
      to?: string;
      status?: string;
      limit?: number;
      offset?: number;
      format?: "json" | "csv";
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.category) query.set("category", params.category);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.status) query.set("status", params.status);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    if (params?.format) query.set("format", params.format);
    const suffix = query.size ? `?${query.toString()}` : "";
    if (params?.format === "csv") {
      return fetch(`${apiBase()}/v1/projects/${projectId}/runs/${runId}/agents/audit${suffix}`, { cache: "no-store" }).then(
        async (response) => {
          if (!response.ok) {
            throw new Error((await response.text()) || `${response.status} ${response.statusText}`);
          }
          return response.text();
        },
      );
    }
    return request<AgentAuditResponse>(`/v1/projects/${projectId}/runs/${runId}/agents/audit${suffix}`);
  },
  getAgentHealth: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
      from?: string;
      to?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentHealthResponse>(`/v1/projects/${projectId}/runs/${runId}/agents/health${suffix}`);
  },
  getAgentAlerts: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
      from?: string;
      to?: string;
      severity?: string;
      domain?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.severity) query.set("severity", params.severity);
    if (params?.domain) query.set("domain", params.domain);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentAlertsResponse>(`/v1/projects/${projectId}/runs/${runId}/agents/alerts${suffix}`);
  },
  getAgentObservabilityComparison: (
    projectId: string,
    runId: string,
    params?: {
      agent_ids?: string[];
      event_id?: string;
      from?: string;
      to?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    for (const id of params?.agent_ids || []) query.append("agent_ids", id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentObservabilityComparisonResponse>(
      `/v1/projects/${projectId}/runs/${runId}/agents/comparison${suffix}`,
    );
  },
  getAgentObservabilityDetail: (
    projectId: string,
    runId: string,
    params?: {
      agent_id?: string;
      event_id?: string;
      from?: string;
      to?: string;
      limit?: number;
      offset?: number;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentObservabilityDetailResponse>(`/v1/projects/${projectId}/runs/${runId}/agents/detail${suffix}`);
  },
  listRuns: (projectId: string) => request<Run[]>(`/v1/projects/${projectId}/runs`),
  createRun: (body: Record<string, unknown>) =>
    request<Run>("/v1/runs", { method: "POST", body: JSON.stringify(body) }),
  getRun: (id: string) => request<Run>(`/v1/runs/${id}`),
  getEvidence: (runId: string) => request<EvidenceResponse>(`/v1/runs/${runId}/evidence`),
  getBranches: (runId: string) => request<BranchesResponse>(`/v1/runs/${runId}/branches`),
  getAgents: (runId: string) =>
    request<{ run_id: string; agents: AgentSpecPayload[]; agent_count: number }>(
      `/v1/runs/${runId}/agents`,
    ),
  getAgentActivity: (runId: string) =>
    request<AgentActivityResponse>(`/v1/runs/${runId}/agent-activity`),
  getAgentActivityForAgent: (runId: string, agentId: string) =>
    request<{
      run_id: string;
      agent: {
        agent_id: string;
        role: string | null;
        viewpoint: string | null;
        memory_scope: string | null;
        intake: AgentIntake | null;
      };
      activity_count: number;
      event_types: string[];
      activities: AgentActivityGroups;
      events: AgentActivityEvent[];
    }>(`/v1/runs/${runId}/agents/${encodeURIComponent(agentId)}/activity`),
  getCommunications: (runId: string) =>
    request<CommunicationsResponse>(`/v1/runs/${runId}/communications`),
  getAgentCommunications: (runId: string, agentId: string) =>
    request<CommunicationsResponse & { agent_id: string }>(
      `/v1/runs/${runId}/agents/${encodeURIComponent(agentId)}/communications`,
    ),
  getAgentPerformance: (runId: string) =>
    request<AgentPerformanceResponse>(`/v1/runs/${runId}/agent-performance`),
  getAgentPerformanceForAgent: (runId: string, agentId: string) =>
    request<{ run_id: string; agent: AgentPerformanceCard }>(
      `/v1/runs/${runId}/agents/${encodeURIComponent(agentId)}/performance`,
    ),
  getAgentContribution: (runId: string) =>
    request<AgentContributionResponse>(`/v1/runs/${runId}/agent-contribution`),
  getAgentContributionForAgent: (runId: string, agentId: string) =>
    request<{
      run_id: string;
      run_state: string;
      terminal: boolean;
      formulas: Record<string, string>;
      agent: AgentContributionCard;
    }>(`/v1/runs/${runId}/agents/${encodeURIComponent(agentId)}/contribution`),
  getAgentJourney: (runId: string) =>
    request<AgentJourneyResponse>(`/v1/runs/${runId}/agent-journey`),
  getAgentTrace: (runId: string, agentId: string) =>
    request<AgentTraceResponse>(
      `/v1/runs/${runId}/agents/${encodeURIComponent(agentId)}/trace`,
    ),
  getAgentReplay: (
    runId: string,
    agentId: string,
    params?: {
      limit?: number;
      offset?: number;
      event_type?: string;
      stage?: string;
      from?: string;
      to?: string;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    if (params?.event_type) query.set("event_type", params.event_type);
    if (params?.stage) query.set("stage", params.stage);
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentReplayResponse>(
      `/v1/runs/${runId}/agents/${encodeURIComponent(agentId)}/replay${suffix}`,
    );
  },
  getAgentImpact: (runId: string) =>
    request<AgentImpactResponse>(`/v1/runs/${runId}/agent-impact`),
  getAgentImpactForAgent: (runId: string, agentId: string) =>
    request<{
      run_id: string;
      run_state: string;
      terminal: boolean;
      agent: AgentImpactCard;
      limitations: string[];
    }>(`/v1/runs/${runId}/agents/${encodeURIComponent(agentId)}/impact`),
  getAgentComparison: (
    runId: string,
    params?: { agent_id?: string; sort_by?: string; order?: string; limit?: number; offset?: number },
  ) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.sort_by) query.set("sort_by", params.sort_by);
    if (params?.order) query.set("order", params.order);
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentComparisonResponse>(`/v1/runs/${runId}/agent-comparison${suffix}`);
  },
  getAgentComparisonForAgent: (runId: string, agentId: string) =>
    request<{
      run_id: string;
      run_state: string;
      terminal: boolean;
      note: string;
      agent: AgentComparisonCard;
      summary: AgentComparisonResponse["summary"];
    }>(`/v1/runs/${runId}/agents/${encodeURIComponent(agentId)}/comparison`),
  getRunAnalytics: (runId: string, params?: { limit?: number; offset?: number }) => {
    const query = new URLSearchParams();
    if (params?.limit != null) query.set("limit", String(params.limit));
    if (params?.offset != null) query.set("offset", String(params.offset));
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<RunAnalyticsResponse>(`/v1/runs/${runId}/analytics${suffix}`);
  },
  compareRuns: (runId: string, otherRunId: string) =>
    request<RunCompareResponse>(`/v1/runs/${runId}/compare/${otherRunId}`),
  getDiscussion: (runId: string, params?: { agent_id?: string; type?: string; stage?: string }) => {
    const query = new URLSearchParams();
    if (params?.agent_id) query.set("agent_id", params.agent_id);
    if (params?.type) query.set("type", params.type);
    if (params?.stage) query.set("stage", params.stage);
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<DiscussionResponse>(`/v1/runs/${runId}/discussion${suffix}`);
  },
  getAgentMemory: (
    runId: string,
    agentId: string,
    params?: { memory_type?: string; project_wide?: boolean; q?: string },
  ) => {
    const query = new URLSearchParams();
    if (params?.memory_type) query.set("memory_type", params.memory_type);
    if (params?.project_wide) query.set("project_wide", "true");
    if (params?.q) query.set("q", params.q);
    const suffix = query.size ? `?${query.toString()}` : "";
    return request<AgentMemoryResponse>(
      `/v1/runs/${runId}/agents/${encodeURIComponent(agentId)}/memory${suffix}`,
    );
  },
  getAgentMemoryContext: (runId: string, agentId: string) =>
    request<{
      agent_id: string;
      run_id: string;
      project_id: string;
      source: string;
      count: number;
      memories: {
        id: string;
        memory_type: string | null;
        memory_scope: string | null;
        source_type: string | null;
        content: string;
      }[];
      formatted: string;
    }>(`/v1/runs/${runId}/agents/${encodeURIComponent(agentId)}/memory/context`),
  getConversation: (runId: string) =>
    request<{
      run_id: string;
      turns: {
        round: number | string;
        speaker_id: string;
        speaker_role: string;
        text: string;
        addressed_to?: string;
        kind?: string;
      }[];
    }>(`/v1/runs/${runId}/conversation`),
  getCandidates: (runId: string) =>
    request<{ run_id: string; candidates: ArenaCandidate[] }>(`/v1/runs/${runId}/candidates`),
  getResult: (runId: string) => request<DecisionPack>(`/v1/runs/${runId}/result`),
  getProgress: (runId: string) =>
    request<{
      run_id: string;
      state: string;
      agent_count: number;
      evidence_count: number;
      branch_progress: { built: number; expected: number };
    }>(`/v1/runs/${runId}/progress`),
  steerRun: (runId: string, note: string) =>
    request<{ accepted: boolean; state: string }>(`/v1/runs/${runId}/steer`, {
      method: "POST",
      body: JSON.stringify({ note }),
    }),
  cancelRun: (id: string, reason = "user_cancelled") =>
    request<Run>(`/v1/runs/${id}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  uploadSource: async (projectId: string, file: File, sourceClass: string) => {
    const body = new FormData();
    body.append("file", file);
    body.append("source_class", sourceClass);
    const response = await fetch(`${apiBase()}/v1/projects/${projectId}/sources`, {
      method: "POST",
      body,
      cache: "no-store",
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(detail || `${response.status} ${response.statusText}`);
    }
    return (await response.json()) as {
      id: string;
      filename: string | null;
      staged_chunks: number;
      source_class: string;
    };
  },
  uploadSourceUrl: async (projectId: string, url: string, sourceClass: string) => {
    const body = new FormData();
    body.append("url", url);
    body.append("source_class", sourceClass);
    const response = await fetch(`${apiBase()}/v1/projects/${projectId}/sources`, {
      method: "POST",
      body,
      cache: "no-store",
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(detail || `${response.status} ${response.statusText}`);
    }
    return (await response.json()) as {
      id: string;
      filename: string | null;
      staged_chunks: number;
      source_class: string;
    };
  },
  eventsUrl: (runId: string) => `${apiBase()}/v1/runs/${runId}/events`,
};
