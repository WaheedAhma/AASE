import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HistoricalAgentPanel } from "./HistoricalAgentPanel";
import type { HistoricalAgentResponse, HistoricalAgentRun, HistoricalProjectAgentsResponse } from "@/lib/api";

const runRow = (overrides?: Partial<HistoricalAgentRun>): HistoricalAgentRun => ({
  run_id: "run-1",
  project_id: "p1",
  question: "Should we launch?",
  run_status: "SYNTHESIZING",
  terminal: true,
  live: false,
  started_at: "2026-01-02T00:00:00.000Z",
  completed_at: "2026-01-02T01:00:00.000Z",
  agent: {
    agent_id: "launch-marketing",
    role: "domain_expert",
    viewpoint: "growth",
    memory_scope: "team",
  },
  activity: { total: 3, exploration: 1, conversation: 1, proposal: 1, critique: 0, steer: 0 },
  communications: { sent: 2, received: 1 },
  memory: { stored: 4, used: 2 },
  execution: { count: 1, total_duration_ms: 12 },
  model: { calls: 2, tokens: 10, cost: 0.01, latency_ms: 40 },
  evidence: { findings: 1, evidence_ref_count: 2, unique_evidence_ref_count: 2 },
  contribution: { units: 5, percentage: 10 },
  impact: {
    findings: 1,
    evidence_ref_count: 2,
    proposals: 1,
    linked_candidates: 1,
    decision_influence: true,
  },
  discussion: { participation_count: 3 },
  ...overrides,
});

const history = (overrides?: Partial<HistoricalAgentResponse>): HistoricalAgentResponse => ({
  project_id: "p1",
  agent_id: "launch-marketing",
  note: "not a ranking",
  summary: {
    agent_id: "launch-marketing",
    project_id: "p1",
    run_count: 2,
    completed_run_count: 1,
    failed_run_count: 0,
    total_activity: 3,
    total_communications_sent: 2,
    total_communications_received: 1,
    total_memory_stored: 4,
    total_memory_used: 2,
    total_model_calls: 2,
    total_tokens: 10,
    total_cost: 0.01,
    total_execution_count: 1,
    total_execution_duration_ms: 12,
    total_findings: 1,
    total_evidence_refs: 2,
    total_proposals: 1,
    total_critiques: 0,
    completed_run_contribution_units: 5,
    average_contribution_percentage: 10,
    decision_influence_count: 1,
  },
  runs: [runRow()],
  filtered_count: 1,
  sort_by: "started_at",
  order: "desc",
  limit: 50,
  offset: 0,
  ...overrides,
});

const roster: HistoricalProjectAgentsResponse = {
  project_id: "p1",
  note: "not a ranking",
  agents: [
    {
      agent_id: "launch-marketing",
      role: "domain_expert",
      run_count: 2,
      last_started_at: "2026-01-02T00:00:00.000Z",
      last_run_id: "run-1",
    },
    {
      agent_id: "launch-risk",
      role: "critic",
      run_count: 1,
      last_started_at: null,
      last_run_id: "run-2",
    },
  ],
  filtered_count: 2,
  limit: 50,
  offset: 0,
};

describe("HistoricalAgentPanel", () => {
  it("renders selector, summary, trends, table, and run links", () => {
    render(
      <HistoricalAgentPanel
        projectId="p1"
        roster={roster}
        history={history()}
        onSelectAgent={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByLabelText("Select agent")).toBeTruthy();
    expect(screen.getByTestId("history-summary")).toHaveTextContent("Runs");
    expect(screen.getByTestId("history-summary")).toHaveTextContent("Activity");
    expect(screen.getByTestId("history-trends")).toHaveTextContent("Activity by Run");
    expect(screen.getByTestId("history-table")).toHaveTextContent("domain_expert");
    expect(screen.getByTestId("history-row-run-1")).toHaveTextContent("10%");
    expect(screen.getByTestId("history-row-run-1")).toHaveTextContent("Linked");
    fireEvent.click(screen.getByText("Should we launch?"));
    expect(screen.getByTestId("history-run-links")).toHaveTextContent("Analytics");
    expect(screen.getByRole("link", { name: "Analytics" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-1/analytics",
    );
    expect(screen.queryByText(/best agent/i)).toBeNull();
    expect(screen.queryByText(/intelligence/i)).toBeNull();
  });

  it("handles empty, loading, error, live, null, and zero values", () => {
    const onSelect = vi.fn();
    const onRetry = vi.fn();
    const { rerender } = render(
      <HistoricalAgentPanel
        projectId="p1"
        roster={roster}
        history={null}
        onSelectAgent={onSelect}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByTestId("history-empty-select")).toHaveTextContent(
      "Select an agent to view historical activity.",
    );
    fireEvent.change(screen.getByLabelText("Select agent"), { target: { value: "launch-risk" } });
    expect(onSelect).toHaveBeenCalledWith("launch-risk");
    rerender(
      <HistoricalAgentPanel
        projectId="p1"
        roster={roster}
        history={null}
        loading
        onSelectAgent={onSelect}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByTestId("history-loading")).toHaveTextContent("Loading historical agent data");
    rerender(
      <HistoricalAgentPanel
        projectId="p1"
        roster={roster}
        history={null}
        error="Unable to load historical agent data."
        onSelectAgent={onSelect}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByTestId("history-error")).toHaveTextContent("Unable to load historical agent data.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
    const live = runRow({
      live: true,
      terminal: false,
      run_status: "EXPLORING",
      contribution: { units: 1, percentage: null },
      impact: { ...runRow().impact, decision_influence: null },
      evidence: { findings: 0, evidence_ref_count: null, unique_evidence_ref_count: null },
      communications: { sent: 0, received: 0 },
    });
    rerender(
      <HistoricalAgentPanel
        projectId="p1"
        roster={roster}
        history={history({
          runs: [live],
          summary: { ...history().summary, completed_run_count: 0, run_count: 1, total_evidence_refs: null },
        })}
        onSelectAgent={onSelect}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByTestId("history-live")).toHaveTextContent("● Live");
    expect(screen.getByTestId("history-row-run-1")).toHaveTextContent("Not available");
    expect(screen.getByTestId("history-row-run-1")).toHaveTextContent("0");
    expect(screen.getByTestId("history-incomplete")).toHaveTextContent(
      "completed-run metrics are not yet available",
    );
  });

  it("supports sorting and pagination controls", () => {
    const onSort = vi.fn();
    const onPage = vi.fn();
    render(
      <HistoricalAgentPanel
        projectId="p1"
        roster={roster}
        history={history({ filtered_count: 80, offset: 0, limit: 50 })}
        onSelectAgent={() => undefined}
        onRetry={() => undefined}
        onSort={onSort}
        onPage={onPage}
      />,
    );
    fireEvent.change(screen.getByLabelText("Sort history"), { target: { value: "activity" } });
    expect(onSort).toHaveBeenCalledWith("activity", "desc");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onPage).toHaveBeenCalledWith(50);
  });

  it("refreshes history when live events arrive", async () => {
    const loadHistory = vi.fn().mockResolvedValue(history({ summary: { ...history().summary, total_activity: 9 } }));
    const { rerender } = render(
      <HistoricalAgentPanel
        projectId="p1"
        roster={roster}
        history={history()}
        liveTick={0}
        loadHistory={loadHistory}
        onSelectAgent={() => undefined}
        onRetry={() => undefined}
      />,
    );
    await waitFor(() => expect(loadHistory).toHaveBeenCalled());
    rerender(
      <HistoricalAgentPanel
        projectId="p1"
        roster={roster}
        history={history()}
        liveTick={1}
        loadHistory={loadHistory}
        onSelectAgent={() => undefined}
        onRetry={() => undefined}
      />,
    );
    await waitFor(() => expect(loadHistory.mock.calls.length).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(screen.getByTestId("history-summary")).toHaveTextContent("9"));
  });
});
