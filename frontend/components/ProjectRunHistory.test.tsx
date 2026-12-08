import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ProjectRunHistory } from "./ProjectRunHistory";
import type { ProjectRunHistoryResponse, ProjectRunHistoryRun } from "@/lib/api";

const runRow = (overrides?: Partial<ProjectRunHistoryRun>): ProjectRunHistoryRun => ({
  run_id: "run-2",
  project_id: "p1",
  question: "Should we launch?",
  state: "SYNTHESIZING",
  started_at: "2026-02-01T00:00:00.000Z",
  completed_at: "2026-02-01T01:00:00.000Z",
  duration: 3600000,
  agent_count: 1,
  live: false,
  terminal: true,
  activity_count: 8,
  communication_count: 3,
  conversation_count: 8,
  exploration_count: 0,
  proposal_count: 0,
  critique_count: 0,
  memory_stored: 1,
  memory_used: 2,
  model_calls: 3,
  model_tokens: 10,
  model_cost: 0.01,
  execution_count: 1,
  execution_duration: 12,
  evidence_refs: 2,
  candidate_count: 1,
  contribution_units: 5,
  contribution_percentage: 100,
  decision_influence: true,
  changes: {
    activity: {
      previous: 5,
      current: 8,
      delta: 3,
      percentage_change: 60,
      comparable: true,
      direction: "increased",
    },
  },
  ...overrides,
});

const payload = (overrides?: Partial<ProjectRunHistoryResponse>): ProjectRunHistoryResponse => ({
  project_id: "p1",
  note: "recorded activity",
  runs: [runRow()],
  summary: {
    total_runs: 1,
    completed_runs: 1,
    failed_runs: 0,
    cancelled_runs: 0,
    degraded_runs: 0,
    active_runs: 0,
    synthesizing_runs: 1,
    total_activity: 8,
    total_communications: 3,
    total_model_calls: 3,
    total_memory_used: 2,
    total_execution_duration: 12,
    total_evidence_refs: 2,
  },
  trends: {
    activity: {
      increased: 1,
      decreased: 0,
      unchanged: 0,
      not_comparable: 0,
      latest_delta: 3,
      latest_percentage_change: 60,
      latest_direction: "increased",
      comparable: true,
    },
  },
  state_distribution: { SYNTHESIZING: 1 },
  sort_by: "started_at",
  order: "desc",
  filtered_count: 1,
  limit: 20,
  offset: 0,
  ...overrides,
});

describe("ProjectRunHistory", () => {
  it("renders loading and error", () => {
    const { rerender } = render(
      <ProjectRunHistory
        projectId="p1"
        data={null}
        loading
        onSelectRun={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("run-history-loading")).toBeTruthy();
    const onRetry = vi.fn();
    rerender(
      <ProjectRunHistory
        projectId="p1"
        data={null}
        error="Unable to load run history."
        onSelectRun={() => undefined}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByTestId("run-history-error")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("renders empty, summary, table, charts, details, and links", () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <ProjectRunHistory
        projectId="p1"
        data={payload({ runs: [], summary: { ...payload().summary, total_runs: 0 } })}
        onSelectRun={onSelect}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("run-history-empty")).toBeTruthy();
    rerender(
      <ProjectRunHistory
        projectId="p1"
        data={payload()}
        selectedRunId="run-2"
        compareRunId="run-1"
        onSelectRun={onSelect}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("run-history-summary")).toHaveTextContent("Total Runs");
    expect(screen.getByTestId("run-history-summary")).toHaveTextContent("0");
    expect(screen.getByTestId("run-history-table")).toHaveTextContent("Should we launch?");
    expect(screen.getByTestId("run-history-row-run-2")).toHaveTextContent("Completed");
    expect(screen.getByTestId("run-history-chart-activity-over-runs").querySelector('[title$=": 8"]')).toBeTruthy();
    expect(screen.getByText(/Charts show recorded activity, not agent quality or intelligence/)).toBeTruthy();
    expect(screen.getByTestId("run-history-detail")).toHaveTextContent("Run details");
    expect(screen.getByRole("link", { name: "Analytics" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/analytics",
    );
    expect(screen.getByRole("link", { name: "Comparison" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/compare?other=run-1",
    );
    expect(screen.getByRole("link", { name: "Agent Observatory" })).toHaveAttribute(
      "href",
      "/workspace/p1/agents/observatory",
    );
    fireEvent.click(screen.getByTestId("run-history-row-run-2"));
    expect(onSelect).toHaveBeenCalledWith("run-2");
    expect(screen.queryByText(/best run/i)).toBeNull();
    expect(screen.queryByText(/intelligence score/i)).toBeNull();
  });

  it("renders filters, pagination, null, zero, and live state", () => {
    const onState = vi.fn();
    const onSort = vi.fn();
    const onRange = vi.fn();
    const onDates = vi.fn();
    const onPage = vi.fn();
    const live = runRow({
      run_id: "run-live",
      live: true,
      terminal: false,
      state: "EXPLORING",
      activity_count: 0,
      model_calls: 0,
      model_tokens: null,
      evidence_refs: null,
      execution_duration: null,
      contribution_percentage: null,
      decision_influence: null,
    });
    render(
      <ProjectRunHistory
        projectId="p1"
        data={payload({
          runs: [live],
          filtered_count: 40,
          limit: 20,
          offset: 0,
          summary: { ...payload().summary, total_execution_duration: null },
        })}
        selectedRunId="run-live"
        onSelectRun={() => undefined}
        onRetry={() => undefined}
        onState={onState}
        onSort={onSort}
        onRange={onRange}
        onDates={onDates}
        onPage={onPage}
      />,
    );
    expect(screen.getByTestId("run-history-row-run-live")).toHaveTextContent("● Live");
    expect(screen.getByTestId("run-history-detail")).toHaveTextContent("Not available");
    expect(screen.getByTestId("run-history-summary")).toHaveTextContent("Not available");
    expect(screen.getByTestId("run-history-live")).toHaveTextContent("● Live");
    fireEvent.change(screen.getByLabelText("State"), { target: { value: "failed" } });
    expect(onState).toHaveBeenCalledWith("failed");
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "activity_count" } });
    expect(onSort).toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Run range"), { target: { value: "10" } });
    expect(onRange).toHaveBeenCalledWith(10);
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-01-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-02-01" } });
    expect(onDates).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onPage).toHaveBeenCalledWith(20);
    expect(screen.queryByText("sk-secret")).toBeNull();
  });

  it("refreshes live data while preserving the selected run", async () => {
    const loadHistory = vi.fn().mockResolvedValue(payload({ runs: [runRow({ run_id: "run-2", live: true, terminal: false })] }));
    render(
      <ProjectRunHistory
        projectId="p1"
        data={payload({ runs: [runRow({ run_id: "run-2", live: true, terminal: false })] })}
        selectedRunId="run-2"
        liveTick={1}
        connection="live"
        loadHistory={loadHistory}
        onSelectRun={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("run-history-row-run-2")).toBeTruthy();
    expect(await screen.findByTestId("run-history-detail")).toBeTruthy();
    expect(loadHistory).toHaveBeenCalled();
  });
});
