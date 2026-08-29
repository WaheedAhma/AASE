export type Mode = "predict" | "solve" | "strategy" | "risk" | "research" | "combined";
export type Profile = "fast" | "standard" | "deep" | "social";

export type Project = {
  id: string;
  name: string;
  saved: boolean;
  created_at: string;
  updated_at: string;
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
};

export type AgentSpecPayload = {
  id: string;
  role: string;
  objective: string;
  viewpoint?: string;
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

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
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
  createProject: (name: string) =>
    request<Project>("/v1/projects", { method: "POST", body: JSON.stringify({ name }) }),
  getProject: (id: string) => request<Project>(`/v1/projects/${id}`),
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
    const response = await fetch(`${API_BASE}/v1/projects/${projectId}/sources`, {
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
  eventsUrl: (runId: string) => `${API_BASE}/v1/runs/${runId}/events`,
};
