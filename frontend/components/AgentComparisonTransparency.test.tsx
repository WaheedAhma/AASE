import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentComparisonTransparency } from "./AgentComparisonTransparency";
import type { AgentObservabilityComparisonResponse, AgentObservabilityComparisonRow } from "@/lib/api";

const row = (overrides?: Partial<AgentObservabilityComparisonRow>): AgentObservabilityComparisonRow => ({
  agent_id: "launch-marketing",
  role: "Marketing Analyst",
  viewpoint: null,
  status: "active",
  activity: { event_count: 3, meaningful_activity_count: 2, research_count: 1, communication_count: 1, proposal_count: 1, critique_count: 0 },
  research: { research_count: 1, source_count: 0, evidence_reference_count: 1 },
  evidence: { evidence_reference_count: 1, source_count: 0 },
  memory: { stored_count: 1, retrieved_count: null, used_count: null },
  execution: { execution_count: 0, duration_ms: null, model_call_count: 2, start_timestamp: null, end_timestamp: null },
  performance: { performance_score: null, status: "available", score_note: "Performance score: Not available for this run" },
  trust: { finding_count: 1, ledger_matched: null, trust_score: null, score_note: "Trust score: Not available for this run" },
  contribution: {
    contribution_units: 2,
    contribution_percentage: null,
    percentage_note: "Contribution percentage is not available until the run has a terminal denominator.",
  },
  decision: { proposal_count: 1, critique_count: 0, votes_cast: 0, decision_influence: null },
  impact: { findings_count: 1, proposal_count: 1, critique_count: 0, related_candidate_count: 1, decision_influence: null },
  collaboration: { communication_count: 1, peer_count: null },
  health: { available_domains: 8, partial_domains: 4, unavailable_domains: 3 },
  alerts: { info_count: 2, warning_count: 0 },
  hrefs: {
    health: "/workspace/p1/runs/run-2/agents/health?agent=launch-marketing",
    alerts: "/workspace/p1/runs/run-2/agents/alerts?agent=launch-marketing",
  },
  ...overrides,
});

const payload = (overrides?: Partial<AgentObservabilityComparisonResponse>): AgentObservabilityComparisonResponse => ({
  note: "Observable comparison. These values describe recorded telemetry for the selected agents. They are not quality scores or rankings.",
  privacy_note: "Only observable comparison metadata is shown. Private reasoning and content are excluded.",
  disclaimer: "These values describe recorded telemetry. They are not quality scores or rankings.",
  empty_state: null,
  empty_secondary: "This run does not currently contain observable agent records.",
  select_two: "Select at least two agents to compare.",
  live_note: "The run is still in progress. Comparison data may change.",
  project_id: "p1",
  run_id: "run-2",
  run_status: "SYNTHESIZING",
  run: {
    run_id: "run-2",
    project_id: "p1",
    question: "Should we launch?",
    state: "SYNTHESIZING",
    started_at: "2026-02-01T00:00:00.000Z",
    completed_at: "2026-02-01T01:00:00.000Z",
    duration: 3600000,
    live: false,
    terminal: true,
  },
  agent_ids: ["launch-marketing", "launch-sales"],
  agents: [
    { agent_id: "launch-marketing", role: "Marketing Analyst", viewpoint: null },
    { agent_id: "launch-sales", role: "Sales Analyst", viewpoint: null },
  ],
  rows: [row(), row({ agent_id: "launch-sales", role: "Sales Analyst", hrefs: { health: "/workspace/p1/runs/run-2/agents/health?agent=launch-sales" } })],
  selected_event: null,
  final_result: {
    available: true,
    status: "Final result available",
    href: "/workspace/p1/runs/run-2",
    note: "Final result available",
  },
  navigation: [{ label: "Alerts", href: "/workspace/p1/runs/run-2/agents/alerts" }],
  live: false,
  agent_count: 2,
  selected_agent_count: 2,
  final_result_available: true,
  limit: 200,
  offset: 0,
  total: 2,
  ...overrides,
});

const handlers = {
  onToggleAgent: vi.fn(),
  onSelectEvent: vi.fn(),
  onRetry: vi.fn(),
};

describe("AgentComparisonTransparency", () => {
  it("shows loading, error, empty, and no-agent states", () => {
    const { rerender } = render(<AgentComparisonTransparency projectId="p1" runId="run-2" data={null} loading {...handlers} />);
    expect(screen.getByTestId("agent-comparison-loading")).toHaveTextContent("Loading agent comparison");
    rerender(<AgentComparisonTransparency projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} />);
    expect(screen.getByTestId("agent-comparison-error")).toHaveTextContent("The requested observability view was not found.");
    rerender(<AgentComparisonTransparency projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("agent-comparison-empty")).toHaveTextContent("Comparison information is not available for this run.");
    rerender(
      <AgentComparisonTransparency
        projectId="p1"
        runId="run-2"
        data={payload({ agents: [], rows: [], agent_count: 0, selected_agent_count: 0, empty_state: "No agents are available for comparison." })}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("agent-comparison-agents")).toHaveTextContent("No agents are available for comparison.");
    expect(screen.getByTestId("agent-comparison-agents")).toHaveTextContent("This run does not currently contain observable agent records.");
  });

  it("renders multiple agents, table, unavailable scores, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onToggle = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentComparisonTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentIds={["launch-marketing", "launch-sales"]}
        viewState={{ view: "comparison", run: "run-2", agents: ["launch-marketing", "launch-sales"] }}
        onToggleAgent={onToggle}
        onSelectEvent={vi.fn()}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("agent-comparison-workspace")).toHaveTextContent("Agent Comparison");
    expect(screen.getByTestId("agent-comparison-disclaimer")).toHaveTextContent("not quality scores or rankings");
    expect(screen.getByTestId("agent-comparison-privacy")).toHaveTextContent("Only observable comparison metadata is shown");
    expect(screen.getByTestId("agent-comparison-table")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("agent-comparison-table")).toHaveTextContent("launch-sales");
    expect(screen.getByTestId("agent-comparison-table")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("agent-comparison-detail")).toHaveTextContent("Contribution percentage is not available until the run has a terminal denominator.");
    expect(screen.getByTestId("agent-comparison-row-launch-marketing")).toHaveTextContent("0");
    expect(screen.getByTestId("agent-comparison-detail")).toHaveTextContent("Alerts — info 2");
    expect(screen.getByTestId("agent-comparison-result")).toHaveTextContent("Final result available");
    expect(screen.getByTestId("agent-comparison-live")).toHaveTextContent("Run completed");
    expect(screen.queryByText(/winner/i)).toBeNull();
    expect(screen.queryByText(/best agent/i)).toBeNull();
    expect(screen.queryByText(/#1/)).toBeNull();
    expect(screen.getByRole("link", { name: "health" })).toHaveAttribute("href", "/workspace/p1/runs/run-2/agents/health?agent=launch-marketing");
    fireEvent.click(within(screen.getByTestId("agent-comparison-agents")).getByRole("button", { name: "launch-sales" }));
    expect(onToggle).toHaveBeenCalledWith("launch-sales");
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("agent-comparison-share-status")).toHaveTextContent("View link copied"));
    expect(writeText.mock.calls[0][0]).toContain("/agents/comparison");
    expect(writeText.mock.calls[0][0]).toContain("agent=launch-marketing");
    expect(writeText.mock.calls[0][0]).toContain("agent=launch-sales");
    expect(writeText.mock.calls[0][0]).not.toContain("view=");
  });

  it("shows one-agent copy, live refresh, interrupted, restored, and event requires agent", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const one = payload({
      selected_agent_count: 1,
      rows: [row()],
      agent_ids: ["launch-marketing"],
      live: true,
      final_result: { available: false, status: "Final result is not available yet.", href: "/workspace/p1/runs/run-2", note: "The run is still in progress. Comparison data may change." },
      selected_event: { event_id: "e-explore", agent_id: "launch-marketing", timestamp: "2026-02-01T00:00:00.000Z", event_type: "exploration", category: "exploration", status: null },
    });
    one.run = { ...one.run, terminal: false, live: true, state: "EXPLORING" };
    const loadComparison = vi.fn().mockResolvedValue(payload({ live: true }));
    const { rerender } = render(
      <AgentComparisonTransparency
        projectId="p1"
        runId="run-2"
        data={one}
        selectedAgentIds={["launch-marketing"]}
        connection="interrupted"
        viewState={{ view: "comparison", run: "run-2", agent: "launch-marketing" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("agent-comparison-one")).toHaveTextContent("Select at least two agents to compare.");
    expect(screen.getByTestId("agent-comparison-event")).toHaveTextContent("e-explore");
    expect(screen.getByTestId("agent-comparison-result")).toHaveTextContent("Final result is not available yet.");
    expect(screen.getByTestId("agent-comparison-live")).toHaveTextContent("Connection interrupted");
    const restored = payload({ live: true });
    restored.run = { ...restored.run, terminal: false, live: true, state: "EXPLORING" };
    rerender(
      <AgentComparisonTransparency
        projectId="p1"
        runId="run-2"
        data={restored}
        selectedAgentIds={["launch-marketing", "launch-sales"]}
        connection="restored"
        liveTick={1}
        loadComparison={loadComparison}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("agent-comparison-live")).toHaveTextContent("Live updates restored");
    await waitFor(() => expect(loadComparison).toHaveBeenCalled());
    rerender(
      <AgentComparisonTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedEventId="e-explore"
        viewState={{ view: "comparison", run: "run-2", event: "e-explore" }}
        {...handlers}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("agent-comparison-share-status")).toHaveTextContent("View link copied"));
    expect(writeText.mock.calls[0][0]).toContain("/agents/comparison");
    expect(writeText.mock.calls[0][0]).not.toContain("event=");
  });
});
