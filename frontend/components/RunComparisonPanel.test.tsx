import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RunComparisonPanel } from "./RunComparisonPanel";
import type { Run, RunCompareNumeric, RunCompareResponse } from "@/lib/api";

const num = (
  a: number | null,
  b: number | null,
  extras?: Partial<RunCompareNumeric>,
): RunCompareNumeric => {
  const comparable = a !== null && b !== null;
  const delta = comparable ? (b as number) - (a as number) : null;
  const percentage_change = comparable && a !== 0 ? (100 * (delta as number)) / Math.abs(a as number) : null;
  return {
    run_a_value: a,
    run_b_value: b,
    delta,
    percentage_change,
    comparable,
    ...extras,
  };
};

const payload = (overrides?: Partial<RunCompareResponse>): RunCompareResponse => ({
  note: "descriptive comparison",
  project_id: "p1",
  run_a: {
    run_id: "run-a",
    project_id: "p1",
    question: "First",
    state: "SYNTHESIZING",
    started_at: "2026-01-01T00:00:00.000Z",
    completed_at: "2026-01-01T01:00:00.000Z",
    duration: 3600000,
    agent_count: 1,
    live: false,
    terminal: true,
  },
  run_b: {
    run_id: "run-b",
    project_id: "p1",
    question: "Second",
    state: "SYNTHESIZING",
    started_at: "2026-02-01T00:00:00.000Z",
    completed_at: "2026-02-01T01:00:00.000Z",
    duration: 3000000,
    agent_count: 1,
    live: false,
    terminal: true,
  },
  metrics: {
    activity_total: num(5, 8),
    communications_total: num(2, 4),
    model_calls: num(2, 4),
    memory_used: num(4, 4),
    execution_duration: num(120, 95),
    evidence_refs: { run_a_value: null, run_b_value: 1, delta: null, percentage_change: null, comparable: false },
    contribution_units: num(1, 3),
    model_tokens: num(0, 8),
  },
  decision_influence: { run_a_value: false, run_b_value: true, changed: true },
  agents: [
    {
      agent_id: "launch-marketing",
      role: "domain_expert",
      status: "present_in_both",
      metrics: {
        activity: num(5, 8),
        communications: num(2, 4),
        memory_used: num(1, 1),
        model_calls: num(2, 4),
        evidence_refs: num(1, 2),
        contribution_units: num(1, 3),
      },
      decision_influence: { run_a_value: false, run_b_value: true, changed: true },
    },
    {
      agent_id: "launch-risk",
      role: "critic",
      status: "only_in_run_a",
      metrics: {
        activity: { run_a_value: 1, run_b_value: null, delta: null, percentage_change: null, comparable: false },
      },
      decision_influence: { run_a_value: false, run_b_value: null, changed: null },
    },
    {
      agent_id: "launch-new",
      role: "analyst",
      status: "only_in_run_b",
      metrics: {
        activity: { run_a_value: null, run_b_value: 2, delta: null, percentage_change: null, comparable: false },
      },
      decision_influence: { run_a_value: null, run_b_value: false, changed: null },
    },
  ],
  summary: {
    metrics_increased: ["activity_total", "communications_total", "model_calls", "contribution_units"],
    metrics_decreased: ["execution_duration"],
    metrics_unchanged: ["memory_used"],
    metrics_not_comparable: ["evidence_refs"],
    agents_added: ["launch-new"],
    agents_removed: ["launch-risk"],
    agents_present_in_both: ["launch-marketing"],
  },
  ...overrides,
});

const runs: Run[] = [
  {
    id: "run-a",
    project_id: "p1",
    state: "SYNTHESIZING",
    state_version: 1,
    query: "First",
    mode: "combined",
    profile: "fast",
    running_spend_usd: 0,
    estimated_cost_usd: null,
    cancel_reason: null,
    lease_owner: null,
    created_at: "",
    updated_at: "",
  },
  {
    id: "run-b",
    project_id: "p1",
    state: "SYNTHESIZING",
    state_version: 1,
    query: "Second",
    mode: "combined",
    profile: "fast",
    running_spend_usd: 0,
    estimated_cost_usd: null,
    cancel_reason: null,
    lease_owner: null,
    created_at: "",
    updated_at: "",
  },
];

describe("RunComparisonPanel", () => {
  it("renders loading and error", () => {
    const { rerender } = render(
      <RunComparisonPanel
        projectId="p1"
        data={null}
        runs={runs}
        loading
        selectedA="run-a"
        selectedB="run-b"
        onSelectA={() => undefined}
        onSelectB={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("compare-loading")).toBeTruthy();
    const onRetry = vi.fn();
    rerender(
      <RunComparisonPanel
        projectId="p1"
        data={null}
        runs={runs}
        error="Unable to load run comparison."
        selectedA="run-a"
        selectedB="run-b"
        onSelectA={() => undefined}
        onSelectB={() => undefined}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByTestId("compare-error")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("renders empty when no second run and uses selectors", () => {
    const onSelectB = vi.fn();
    render(
      <RunComparisonPanel
        projectId="p1"
        data={null}
        runs={runs.slice(0, 1)}
        selectedA="run-a"
        selectedB=""
        onSelectA={() => undefined}
        onSelectB={onSelectB}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("compare-empty")).toHaveTextContent("No second run available");
  });

  it("renders summary, tables, change groups, links, and live/terminal copy", () => {
    const onSelectA = vi.fn();
    const onSelectB = vi.fn();
    render(
      <RunComparisonPanel
        projectId="p1"
        data={payload()}
        runs={runs}
        selectedA="run-a"
        selectedB="run-b"
        onSelectA={onSelectA}
        onSelectB={onSelectB}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("compare-summary")).toHaveTextContent("5 → 8");
    expect(screen.getByTestId("compare-card-activity_total")).toHaveTextContent("↑ increased");
    expect(screen.getByTestId("compare-card-execution_duration")).toHaveTextContent("↓ decreased");
    expect(screen.getByTestId("compare-card-memory_used")).toHaveTextContent("→ unchanged");
    expect(screen.getByTestId("compare-card-evidence_refs")).toHaveTextContent("Not comparable");
    expect(screen.getByTestId("compare-metric-activity_total")).toHaveTextContent("+3");
    expect(screen.getByTestId("compare-metric-model_tokens")).toHaveTextContent("—");
    expect(screen.getByTestId("compare-metric-model_tokens").querySelector("[title]")?.getAttribute("title")).toContain(
      "previous value is zero",
    );
    expect(screen.getByTestId("compare-increased")).toHaveTextContent("Activity: 5 → 8 (+3)");
    expect(screen.getByTestId("compare-decreased")).toHaveTextContent("Execution");
    expect(screen.getByTestId("compare-unchanged")).toHaveTextContent("Memory used: 4 → 4");
    expect(screen.getByTestId("compare-not-comparable")).toHaveTextContent("unavailable in Run A");
    expect(screen.getByTestId("compare-agent-launch-marketing")).toHaveTextContent("Both runs");
    expect(screen.getByTestId("compare-agent-launch-risk")).toHaveTextContent("Only Run A");
    expect(screen.getByTestId("compare-agent-launch-new")).toHaveTextContent("Only Run B");
    expect(screen.getByTestId("compare-live-a")).toHaveTextContent("Run completed");
    const analytics = screen.getAllByRole("link", { name: "Analytics" });
    expect(analytics[0]).toHaveAttribute("href", "/workspace/p1/runs/run-a/analytics");
    expect(analytics[1]).toHaveAttribute("href", "/workspace/p1/runs/run-b/analytics");
    expect(screen.getAllByRole("link", { name: "Discussion" })[0]).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-a/agents/discussion",
    );
    fireEvent.change(screen.getByLabelText("Run B"), { target: { value: "run-b" } });
    expect(onSelectB).toHaveBeenCalledWith("run-b");
    expect(screen.queryByText(/best agent/i)).toBeNull();
    expect(screen.queryByText(/intelligence/i)).toBeNull();
  });

  it("renders live, zero, and null values", () => {
    render(
      <RunComparisonPanel
        projectId="p1"
        data={payload({
          run_b: {
            run_id: "run-b",
            project_id: "p1",
            question: "Second",
            state: "EXPLORING",
            started_at: null,
            completed_at: null,
            duration: null,
            agent_count: 1,
            live: true,
            terminal: false,
          },
          metrics: {
            activity_total: num(0, 0),
            model_calls: num(0, 0),
            evidence_refs: { run_a_value: null, run_b_value: null, delta: null, percentage_change: null, comparable: false },
          },
        })}
        runs={runs}
        selectedA="run-a"
        selectedB="run-b"
        onSelectA={() => undefined}
        onSelectB={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("compare-live-b")).toHaveTextContent("● Live");
    expect(screen.getByTestId("compare-metric-activity_total")).toHaveTextContent("0");
    expect(screen.getByTestId("compare-metric-evidence_refs")).toHaveTextContent("Not available");
  });
});
