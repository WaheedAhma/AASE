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

export type RunEvent = {
  run_id: string;
  state: string;
  state_version: number;
  stage: string;
  running_spend_usd?: number;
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
  cancelRun: (id: string) =>
    request<Run>(`/v1/runs/${id}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason: "user_cancelled" }),
    }),
  eventsUrl: (runId: string) => `${API_BASE}/v1/runs/${runId}/events`,
};
