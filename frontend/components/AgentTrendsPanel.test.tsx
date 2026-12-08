import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentTrendsPanel } from "./AgentTrendsPanel";
import type { AgentTrendRun, AgentTrendsResponse } from "@/lib/api";

const change = (delta: number | null, available = true, percentage_change: number | null = null) => ({
  delta,
  percentage_change,
  available,
});

const runRow = (overrides?: Partial<AgentTrendRun>): AgentTrendRun => ({
  run_id: "run-2",
  question: "Should we launch?",
  run_state: "SYNTHESIZING",
  started_at: "2026-02-01T00:00:00.000Z",
  completed_at: "2026-02-01T01:00:00.000Z",
  duration: 3600000,
  live: false,
  terminal: true,
  activity_count: 8,
  communications_sent: 2,
  communications_received: 1,
  conversation_count: 8,
  exploration_count: 0,
  proposal_count: 0,
  critique_count: 0,
  memory_stored: 1,
  memory_used: 2,
  model_calls: 3,
  model_tokens: 10,
  model_cost: 0.01,
  model_latency: 40,
  execution_count: 1,
  execution_duration: 12,
  evidence_ref_count: 2,
  contribution_units: 5,
  contribution_percentage: 10,
  decision_influence: true,
  changes: {
    activity_count: change(3, true, 60),
    communications: change(2),
    memory_used: change(-1),
    model_calls: change(0),
  },
  ...overrides,
});

const payload = (overrides?: Partial<AgentTrendsResponse>): AgentTrendsResponse => ({
  project_id: "p1",
  note: "recorded observability",
  agent: { agent_id: "launch-marketing", role: "domain_expert", memory_scope: "team" },
  agents: [{ agent_id: "launch-marketing" }, { agent_id: "launch-risk" }],
  runs: [runRow()],
  summary: {
    run_count: 1,
    total_activity: 8,
    total_communications: 3,
    total_memory_used: 2,
    total_model_calls: 3,
    total_execution_duration: 12,
    total_contribution_units: 5,
  },
  sort_by: "started_at",
  order: "desc",
  filtered_count: 1,
  limit: 20,
  offset: 0,
  ...overrides,
});

describe("AgentTrendsPanel", () => {
  it("renders loading and error states", () => {
    const { rerender } = render(
      <AgentTrendsPanel
        projectId="p1"
        data={null}
        loading
        onSelectAgent={() => undefined}
        onSelectRun={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("trends-loading")).toBeTruthy();
    const onRetry = vi.fn();
    rerender(
      <AgentTrendsPanel
        projectId="p1"
        data={null}
        error="Unable to load agent trends."
        onSelectAgent={() => undefined}
        onSelectRun={() => undefined}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByTestId("trends-error")).toHaveTextContent("Unable to load agent trends.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("renders empty selector, summary, table, charts, and deep links", () => {
    const onSelectAgent = vi.fn();
    const onSelectRun = vi.fn();
    const { rerender } = render(
      <AgentTrendsPanel
        projectId="p1"
        data={payload({ agent: null, runs: [] })}
        onSelectAgent={onSelectAgent}
        onSelectRun={onSelectRun}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("trends-empty")).toHaveTextContent("Select an agent");
    fireEvent.change(screen.getByLabelText("Select Agent"), { target: { value: "launch-risk" } });
    expect(onSelectAgent).toHaveBeenCalledWith("launch-risk");
    rerender(
      <AgentTrendsPanel
        projectId="p1"
        data={payload()}
        selectedRunId="run-2"
        onSelectAgent={onSelectAgent}
        onSelectRun={onSelectRun}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("trends-summary")).toHaveTextContent("Runs Observed");
    expect(screen.getByTestId("trends-summary")).toHaveTextContent("Recorded totals across the selected runs.");
    expect(screen.getByTestId("trends-table")).toHaveTextContent("Should we launch?");
    expect(screen.getByTestId("trends-chart-activity-over-time")).toBeTruthy();
    expect(screen.getByTestId("trends-chart-model-calls-over-time")).toBeTruthy();
    expect(screen.getByTestId("trends-chart-memory-usage-over-time")).toBeTruthy();
    expect(screen.getByTestId("trends-chart-contribution-units-over-time")).toBeTruthy();
    expect(screen.getByTestId("trends-run-detail")).toHaveTextContent("Run Details");
    expect(screen.getByRole("link", { name: "Analytics" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/analytics",
    );
    expect(screen.getByRole("link", { name: "Agent Workspace" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents",
    );
    expect(screen.getByRole("link", { name: "Replay" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/replay?agent=launch-marketing",
    );
    expect(screen.getByTestId("trends-changes")).toHaveTextContent("+3");
    expect(screen.getByTestId("trends-activity-change-copy")).toHaveTextContent(
      "Activity changed by +3 compared with the previous available run.",
    );
    expect(screen.queryByText(/intelligence score/i)).toBeNull();
    expect(screen.queryByText(/best agent/i)).toBeNull();
    expect(screen.getByText(/do not measure intelligence/i)).toBeTruthy();
  });

  it("renders null, zero, live, date, range, and sort controls", () => {
    const onRange = vi.fn();
    const onSort = vi.fn();
    const onDates = vi.fn();
    const onSelectRun = vi.fn();
    const live = runRow({
      run_id: "run-live",
      live: true,
      terminal: false,
      run_state: "EXPLORING",
      contribution_percentage: null,
      decision_influence: null,
      model_calls: 0,
      model_tokens: null,
      model_cost: null,
      model_latency: null,
      execution_count: null,
      execution_duration: null,
      evidence_ref_count: null,
      activity_count: 0,
      changes: { activity_count: change(null, false) },
    });
    render(
      <AgentTrendsPanel
        projectId="p1"
        data={payload({ runs: [live] })}
        selectedRunId="run-live"
        onSelectAgent={() => undefined}
        onSelectRun={onSelectRun}
        onRetry={() => undefined}
        onRange={onRange}
        onSort={onSort}
        onDates={onDates}
      />,
    );
    expect(screen.getByTestId("trends-live-run-live")).toHaveTextContent("● Live");
    expect(screen.getByTestId("trends-row-run-live")).toHaveTextContent("—");
    expect(screen.getByTestId("trends-run-detail")).toHaveTextContent("Calls");
    expect(screen.getByTestId("trends-run-detail")).toHaveTextContent("0");
    expect(screen.getByTestId("trends-run-detail")).toHaveTextContent("Not available");
    expect(screen.getByTestId("trends-run-detail")).toHaveTextContent(
      "Contribution percentage is available after the run reaches a terminal state.",
    );
    expect(screen.getByTestId("trends-changes")).toHaveTextContent("No comparable previous value");
    fireEvent.change(screen.getByLabelText("Run range"), { target: { value: "5" } });
    expect(onRange).toHaveBeenCalledWith(5);
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "activity_count" } });
    expect(onSort).toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-01-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-02-01" } });
    expect(onDates).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("trends-row-run-live"));
    expect(onSelectRun).toHaveBeenCalledWith("run-live");
    expect(screen.queryByText("sk-secret")).toBeNull();
    expect(screen.queryByText("chain_of_thought")).toBeNull();
  });

  it("refreshes live data without dropping the selected run", async () => {
    const loadTrends = vi.fn().mockResolvedValue(
      payload({
        runs: [runRow({ run_id: "run-2", live: true, terminal: false, activity_count: 9 })],
      }),
    );
    render(
      <AgentTrendsPanel
        projectId="p1"
        data={payload({ runs: [runRow({ run_id: "run-2", live: true, terminal: false })] })}
        selectedRunId="run-2"
        liveTick={1}
        connection="live"
        loadTrends={loadTrends}
        onSelectAgent={() => undefined}
        onSelectRun={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("trends-row-run-2")).toBeTruthy();
    expect(await screen.findByTestId("trends-run-detail")).toBeTruthy();
    expect(loadTrends).toHaveBeenCalled();
  });
});
