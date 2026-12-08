import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentComparisonPanel } from "./AgentComparisonPanel";
import type { AgentComparisonCard, AgentComparisonResponse } from "@/lib/api";

const card = (overrides?: Partial<AgentComparisonCard>): AgentComparisonCard => ({
  agent_id: "launch-marketing",
  role: "domain_expert",
  memory_scope: "team",
  activity: {
    activity_count: 3,
    exploration_count: 1,
    conversation_count: 1,
    proposal_count: 1,
    critique_count: 0,
  },
  communications: { sent: 2, received: 1 },
  execution: { count: 1, duration_ms: 1234, successes: 1, failures: 0, status: "completed" },
  model: {
    calls: 2,
    prompt_tokens: null,
    completion_tokens: null,
    total_tokens: null,
    cost_usd: null,
    latency_ms: null,
  },
  memory: { stored_count: 4, used_in_run: 2 },
  contribution: { units: 5, percentage: 10 },
  impact: {
    finding_count: 1,
    evidence_ref_count: 2,
    proposal_count: 1,
    linked_candidate_count: 1,
    decision_influence: true,
  },
  discussion: {
    conversation_count: 1,
    communication_count: 2,
    proposal_count: 1,
    critique_count: 0,
    consensus_count: 0,
  },
  ...overrides,
});

const risk = card({
  agent_id: "launch-risk",
  role: "critic",
  activity: {
    activity_count: 1,
    exploration_count: 0,
    conversation_count: 0,
    proposal_count: 0,
    critique_count: 1,
  },
  communications: { sent: 0, received: 0 },
  execution: null,
  model: {
    calls: 0,
    prompt_tokens: null,
    completion_tokens: null,
    total_tokens: null,
    cost_usd: null,
    latency_ms: null,
  },
  memory: { stored_count: 0, used_in_run: 0 },
  contribution: { units: 1, percentage: null },
  impact: {
    finding_count: 0,
    evidence_ref_count: null,
    proposal_count: 0,
    linked_candidate_count: 0,
    decision_influence: null,
  },
});

const pack = (agents: AgentComparisonCard[], terminal = true): AgentComparisonResponse => ({
  run_id: "run-1",
  run_state: terminal ? "SYNTHESIZING" : "EXPLORING",
  terminal,
  note: "Agent comparison is an observational aggregation of persisted run data. It is not a ranking or intelligence evaluation.",
  agents,
  summary: {
    agent_count: agents.length,
    total_activity_events: 137,
    total_communications: 20,
    total_model_calls: 38,
    total_memory_used: 10,
    total_contribution_units: 50,
  },
  filtered_count: agents.length,
  sort_by: "agent_id",
  order: "asc",
  limit: 100,
  offset: 0,
});

describe("AgentComparisonPanel", () => {
  it("renders comparison without ranking language", () => {
    render(<AgentComparisonPanel pack={pack([card(), risk])} />);
    expect(screen.getByTestId("agent-comparison")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("agent-comparison")).toHaveTextContent("Observable metrics");
    expect(screen.getByTestId("comparison-explanation")).toHaveTextContent(
      "do not measure intelligence, reasoning quality, or agent value",
    );
    expect(screen.queryByText(/ranking/i)).toBeNull();
    expect(screen.queryByText(/best agent/i)).toBeNull();
    expect(screen.queryByText(/leaderboard/i)).toBeNull();
    expect(screen.getByTestId("comparison-table")).toBeTruthy();
    expect(screen.getByTestId("comparison-cards")).toBeTruthy();
  });

  it("filters to one agent against run totals", () => {
    render(<AgentComparisonPanel pack={pack([card(), risk])} />);
    fireEvent.change(screen.getByLabelText("Filter agent"), { target: { value: "launch-marketing" } });
    expect(screen.getByTestId("comparison-focus")).toHaveTextContent("Activity");
    expect(screen.getByTestId("comparison-focus")).toHaveTextContent("137");
    expect(screen.getByTestId("comparison-focus")).toHaveTextContent("2");
    expect(screen.getByTestId("comparison-focus")).toHaveTextContent("10%");
    expect(screen.queryByText(/intelligence/i)).toBeTruthy();
    expect(screen.queryByText(/10% of the intelligence/i)).toBeNull();
  });

  it("sorts by factual fields", () => {
    render(<AgentComparisonPanel pack={pack([card(), risk])} />);
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "activity_count" } });
    fireEvent.change(screen.getByLabelText("Sort order"), { target: { value: "desc" } });
    const rows = screen.getAllByTestId(/comparison-row-/);
    expect(rows[0]).toHaveTextContent("launch-marketing");
  });

  it("handles loading, error, empty, live, and terminal states", () => {
    const { rerender } = render(<AgentComparisonPanel pack={null} />);
    expect(screen.getByTestId("comparison-empty")).toHaveTextContent("No comparison data");
    rerender(<AgentComparisonPanel pack={null} loading />);
    expect(screen.getByTestId("comparison-loading")).toBeTruthy();
    rerender(<AgentComparisonPanel pack={null} error="Unable to load comparison." />);
    expect(screen.getByTestId("comparison-error")).toHaveTextContent("Unable to load comparison.");
    rerender(<AgentComparisonPanel pack={pack([], true)} />);
    expect(screen.getByTestId("comparison-empty")).toHaveTextContent("No agents found");
    rerender(<AgentComparisonPanel pack={pack([card()], false)} />);
    expect(screen.getByTestId("comparison-live")).toHaveTextContent("● Live");
    rerender(<AgentComparisonPanel pack={pack([card()], true)} />);
    expect(screen.getByTestId("comparison-complete")).toHaveTextContent("Run completed");
  });

  it("renders null and zero metrics distinctly", () => {
    render(<AgentComparisonPanel pack={pack([risk])} />);
    expect(screen.getByTestId("comparison-row-launch-risk")).toHaveTextContent("Not available for this run.");
    expect(screen.getByTestId("comparison-row-launch-risk")).toHaveTextContent("0");
  });

  it("refreshes from the comparison API when live events arrive", async () => {
    const loadComparison = vi.fn().mockResolvedValue(
      pack([card({ activity: { ...card().activity, activity_count: 9 } })]),
    );
    const { rerender } = render(
      <AgentComparisonPanel
        pack={pack([card()])}
        runId="run-1"
        liveTick={0}
        loadComparison={loadComparison}
      />,
    );
    await waitFor(() => expect(loadComparison).toHaveBeenCalled());
    rerender(
      <AgentComparisonPanel
        pack={pack([card()])}
        runId="run-1"
        liveTick={1}
        loadComparison={loadComparison}
      />,
    );
    await waitFor(() => expect(loadComparison.mock.calls.length).toBeGreaterThanOrEqual(2));
    await waitFor(() =>
      expect(screen.getByTestId("comparison-row-launch-marketing")).toHaveTextContent("9"),
    );
  });
});
