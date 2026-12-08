import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ProjectRunAnalytics } from "./ProjectRunAnalytics";
import type { ProjectRunAnalyticsResponse, ProjectRunAnalyticsRun } from "@/lib/api";

const runRow = (overrides?: Partial<ProjectRunAnalyticsRun>): ProjectRunAnalyticsRun => ({
  run_id: "run-2",
  question: "Should we launch?",
  state: "SYNTHESIZING",
  started_at: "2026-02-01T00:00:00.000Z",
  completed_at: "2026-02-01T01:00:00.000Z",
  duration: 3600000,
  agent_count: 1,
  live: false,
  terminal: true,
  activity_count: 12,
  communications: 3,
  memory_used: 2,
  memory_stored: 1,
  model_calls: 3,
  model_tokens: 10,
  model_cost: 0.01,
  model_latency: 9,
  execution_count: 1,
  execution_duration: 12,
  evidence_refs: 2,
  candidate_count: 1,
  conversation_count: 8,
  exploration_count: 1,
  proposal_count: 1,
  critique_count: 0,
  steer_count: 0,
  contribution_units: 5,
  contribution_percentage: 100,
  decision_influence: true,
  changes: {
    activity: {
      previous: 8,
      current: 12,
      delta: 4,
      percentage_change: 50,
      comparable: true,
      direction: "increased",
    },
  },
  ...overrides,
});

const payload = (overrides?: Partial<ProjectRunAnalyticsResponse>): ProjectRunAnalyticsResponse => ({
  note: "recorded observability",
  project_id: "p1",
  summary: {
    project_id: "p1",
    total_runs: 2,
    completed_runs: 1,
    failed_runs: 0,
    cancelled_runs: 0,
    degraded_runs: 0,
    active_runs: 0,
    synthesizing_runs: 1,
    activity_count: 12,
    communication_count: 3,
    conversation_count: 8,
    exploration_count: 1,
    proposal_count: 1,
    critique_count: 0,
    steer_count: 0,
    memory_stored: 1,
    memory_used: 2,
    model_calls: 3,
    model_tokens: 10,
    model_cost: 0.01,
    model_latency: 9,
    execution_count: 1,
    execution_duration: 12,
    evidence_refs: 2,
    candidate_count: 1,
  },
  runs: [runRow()],
  trends: {},
  state_distribution: { SYNTHESIZING: 1 },
  sort_by: "started_at",
  order: "desc",
  filtered_count: 1,
  limit: 20,
  offset: 0,
  live: false,
  ...overrides,
});

describe("ProjectRunAnalytics", () => {
  it("renders loading and error", () => {
    const { rerender } = render(
      <ProjectRunAnalytics projectId="p1" data={null} loading onSelectRun={() => undefined} onRetry={() => undefined} />,
    );
    expect(screen.getByTestId("project-analytics-loading")).toBeTruthy();
    const onRetry = vi.fn();
    rerender(
      <ProjectRunAnalytics
        projectId="p1"
        data={null}
        error="Unable to load project run analytics."
        onSelectRun={() => undefined}
        onRetry={onRetry}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("renders empty, cards, states, table, delta, and links", () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <ProjectRunAnalytics
        projectId="p1"
        data={payload({ runs: [], summary: { ...payload().summary, total_runs: 0 } })}
        onSelectRun={onSelect}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("project-analytics-empty")).toBeTruthy();
    rerender(
      <ProjectRunAnalytics
        projectId="p1"
        data={payload()}
        selectedRunId="run-2"
        onSelectRun={onSelect}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("project-analytics-summary")).toHaveTextContent("Total Runs");
    expect(screen.getByTestId("project-analytics-states")).toHaveTextContent("Completed");
    expect(screen.getByTestId("project-analytics-activity")).toHaveTextContent("Conversations");
    expect(screen.getByTestId("project-analytics-telemetry")).toHaveTextContent("Memory Stored");
    expect(screen.getByTestId("project-analytics-table")).toHaveTextContent("Should we launch?");
    expect(screen.getByTestId("project-analytics-delta")).toHaveTextContent("8 → 12");
    expect(screen.getByTestId("project-analytics-delta")).toHaveTextContent(
      "Activity increased by 4 recorded events.",
    );
    expect(screen.getByRole("link", { name: "Analytics" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/analytics",
    );
    expect(screen.getByRole("link", { name: "Comparison" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/compare",
    );
    expect(screen.getByRole("link", { name: "Agents" })).toHaveAttribute("href", "/workspace/p1/runs/run-2/agents");
    expect(screen.getByRole("link", { name: "Replay" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/replay",
    );
    fireEvent.click(screen.getByTestId("project-analytics-row-run-2"));
    expect(onSelect).toHaveBeenCalledWith("run-2");
    expect(screen.queryByText(/intelligence score/i)).toBeNull();
    expect(screen.queryByText(/best agent/i)).toBeNull();
  });

  it("renders filters, pagination, null, zero, and connection states", () => {
    const onState = vi.fn();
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
    });
    const { rerender } = render(
      <ProjectRunAnalytics
        projectId="p1"
        data={payload({
          runs: [live],
          live: true,
          filtered_count: 40,
          summary: { ...payload().summary, execution_count: null, evidence_refs: null, model_tokens: null },
        })}
        selectedRunId="run-live"
        connection="live"
        onSelectRun={() => undefined}
        onRetry={() => undefined}
        onState={onState}
        onPage={onPage}
        onSort={vi.fn()}
        onRange={vi.fn()}
        onDates={vi.fn()}
      />,
    );
    expect(screen.getByTestId("project-analytics-row-run-live")).toHaveTextContent("● Live");
    expect(screen.getByTestId("project-analytics-live")).toHaveTextContent("● Live");
    expect(screen.getByTestId("project-analytics-telemetry")).toHaveTextContent("Not available for this run");
    fireEvent.change(screen.getByLabelText("State"), { target: { value: "failed" } });
    expect(onState).toHaveBeenCalledWith("failed");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onPage).toHaveBeenCalledWith(20);
    rerender(
      <ProjectRunAnalytics
        projectId="p1"
        data={payload({ runs: [live], live: true })}
        selectedRunId="run-live"
        connection="interrupted"
        onSelectRun={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("project-analytics-live")).toHaveTextContent("Connection interrupted");
    rerender(
      <ProjectRunAnalytics
        projectId="p1"
        data={payload({ runs: [live], live: true })}
        selectedRunId="run-live"
        connection="restored"
        onSelectRun={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("project-analytics-live")).toHaveTextContent("Live updates restored");
  });
});
