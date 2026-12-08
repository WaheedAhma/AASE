import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentPerformanceTransparency } from "./AgentPerformanceTransparency";
import type { AgentPerformanceTransparencyResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentPerformanceTransparencyResponse>): AgentPerformanceTransparencyResponse => ({
  note: "Agent performance shows recorded execution, contribution, and impact metadata for this run. It does not measure intelligence, reasoning quality, or agent value.",
  event_note: "Only observable metadata is shown. Hidden reasoning and private content are excluded.",
  contribution_note: "Contribution reflects recorded activity using the existing project formula.",
  impact_note: "Impact reflects recorded evidence and persisted proposal relationships.",
  comparison_note: "Agent comparison is an observational aggregation of persisted run data. It is not a ranking or intelligence evaluation.",
  result_note: "Agent contribution is observable through existing contribution and impact records.",
  live_note: "Some performance and contribution metrics may become available after the run completes.",
  score_unavailable: "Performance score: Not available for this run",
  percentage_unavailable: "Contribution percentage is not available until the run has a terminal denominator.",
  empty_select: "Select an agent to inspect performance.",
  empty_performance: "No recorded performance data for this agent.",
  empty_contribution: "No recorded contribution data for this agent.",
  empty_impact: "No recorded impact data for this agent.",
  empty_agents: "No recorded agents for this run.",
  project_id: "p1",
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
  agents: [
    {
      agent_id: "launch-marketing",
      role: "Marketing Analyst",
      viewpoint: "Customer acquisition",
      activity_count: 4,
      contribution_units: 6,
      contribution_percentage: 60,
    },
    {
      agent_id: "launch-sales",
      role: "Sales Analyst",
      viewpoint: null,
      activity_count: 0,
      contribution_units: 0,
      contribution_percentage: null,
    },
  ],
  selected_agent: {
    agent_id: "launch-marketing",
    role: "Marketing Analyst",
    viewpoint: "Customer acquisition",
    activity_count: 4,
    contribution_units: 6,
    contribution_percentage: 60,
  },
  overview: {
    agent_id: "launch-marketing",
    role: "Marketing Analyst",
    viewpoint: "Customer acquisition",
    responsibilities: "Assess demand",
    execution_count: null,
    activity_count: 4,
    communication_count: 2,
    memory_stored: 1,
    memory_used: 0,
    memory_retrieval_count: 0,
    research_activity: 1,
    proposal_count: 1,
    critique_count: 0,
    model_call_count: 3,
    contribution_units: 6,
    contribution_percentage: 60,
    decision_influence: true,
    run_state: "SYNTHESIZING",
    run_duration: 3600000,
    provider: null,
    temperature: null,
    model_identifier: null,
    performance_score: null,
  },
  performance: { agent_id: "launch-marketing", activity_count: 4, performance_score: null },
  performance_score: null,
  contribution: { contribution_units: 6, contribution_percentage: 60 },
  impact: {
    decision: { decision_influence: true, linked_candidate_count: 1, explanation: "A proposal from this agent is linked to the selected candidate." },
  },
  breakdown: {
    execution: { execution_count: null, model_calls: 3, run_duration: 3600000 },
    research: { research_activity: 1, evidence_references: 2 },
    memory: { stored: 1, retrieved: 0, used: 0 },
    communication: { sent: 1, received: 1, total: 2 },
    decision: { proposals: 1, critiques: 0, votes: 0 },
  },
  comparison: [
    {
      agent_id: "launch-marketing",
      role: "Marketing Analyst",
      activity_count: 4,
      exploration_count: 1,
      proposal_count: 1,
      critique_count: 0,
      communications_sent: 1,
      communications_received: 1,
      memory_stored: 1,
      memory_used: 0,
      contribution_units: 6,
      contribution_percentage: 60,
      decision_influence: true,
      finding_count: 1,
      model_calls: 3,
      execution_count: null,
    },
    {
      agent_id: "launch-sales",
      role: "Sales Analyst",
      activity_count: 0,
      exploration_count: 0,
      proposal_count: 0,
      critique_count: 0,
      communications_sent: 0,
      communications_received: 0,
      memory_stored: 0,
      memory_used: 0,
      contribution_units: 0,
      contribution_percentage: null,
      decision_influence: false,
      finding_count: 0,
      model_calls: 0,
      execution_count: null,
    },
  ],
  comparison_note_text: "Agent comparison is an observational aggregation of persisted run data. It is not a ranking or intelligence evaluation.",
  selected_event: null,
  final_result: {
    available: true,
    status: "Available",
    href: "/workspace/p1/runs/run-2",
    note: "Agent contribution is observable through existing contribution and impact records.",
  },
  related_links: [
    { label: "Activity", href: "/workspace/p1/runs/run-2/agents/activity?agent=launch-marketing" },
    { label: "Profile", href: "/workspace/p1/runs/run-2/agents/profile?agent=launch-marketing" },
    { label: "Memory", href: "/workspace/p1/runs/run-2/agents/memory?agent=launch-marketing" },
    { label: "Final Run Result", href: "/workspace/p1/runs/run-2" },
  ],
  live: false,
  empty_state: null,
  empty_performance_state: null,
  empty_contribution_state: null,
  empty_impact_state: null,
  percentage_note: null,
  identity: { agent_id: "launch-marketing", role: "Marketing Analyst" },
  configuration: { model: "standard", provider: null, model_identifier: null, temperature: null, prompt_note: "System instructions are configured but private." },
  ...overrides,
});

const handlers = {
  onSelectAgent: vi.fn(),
  onSelectEvent: vi.fn(),
  onRetry: vi.fn(),
};

describe("AgentPerformanceTransparency", () => {
  it("shows loading, error, and empty states", () => {
    const { rerender } = render(
      <AgentPerformanceTransparency projectId="p1" runId="run-2" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("performance-loading")).toHaveTextContent("Loading agent performance");
    rerender(<AgentPerformanceTransparency projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} />);
    expect(screen.getByTestId("performance-error")).toHaveTextContent("Agent not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(handlers.onRetry).toHaveBeenCalled();
    rerender(<AgentPerformanceTransparency projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("performance-empty")).toHaveTextContent("Select an agent to inspect performance.");
  });

  it("renders selector, summary, contribution, impact, comparison, and URL actions", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentPerformanceTransparency
        projectId="p1"
        runId="run-2"
        data={payload({
          selected_event: {
            event_id: "e1",
            timestamp: "2026-02-01T10:00:00.000Z",
            event_type: "proposal",
            category: "decision",
            stage: "meeting",
            status: "recorded",
            title: "Proposal recorded",
            source_kind: "agent_event",
            note: "Only observable metadata is shown. Hidden reasoning and private content are excluded.",
          },
        })}
        selectedAgentId="launch-marketing"
        selectedEventId="e1"
        viewState={{ view: "performance", run: "run-2", agent: "launch-marketing", event: "e1" }}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("performance-agents")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("performance-summary")).toHaveTextContent("6");
    expect(screen.getByTestId("performance-score")).toHaveTextContent("Performance score: Not available for this run");
    expect(screen.getByTestId("performance-score")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("performance-contribution")).toHaveTextContent("60");
    expect(screen.getByTestId("performance-impact")).toHaveTextContent("Decision influence");
    expect(screen.getByTestId("performance-impact")).toHaveTextContent("Observable impact");
    expect(screen.getByTestId("performance-breakdown")).toHaveTextContent("Model calls");
    expect(screen.getByTestId("performance-comparison")).toHaveTextContent("launch-sales");
    expect(screen.getByTestId("performance-comparison").querySelector('[data-selected="true"]')).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("performance-event")).toHaveTextContent("e1");
    expect(screen.getByTestId("performance-result")).toHaveTextContent("Available");
    expect(within(screen.getByTestId("performance-result")).getByRole("link", { name: "Final Run Result" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2",
    );
    expect(screen.getByTestId("performance-links")).toHaveTextContent("Profile");
    expect(screen.getByTestId("performance-breadcrumbs")).toHaveTextContent("Performance");
    expect(screen.queryByText("best agent")).toBeNull();
    expect(screen.queryByText("Memory says")).toBeNull();
    fireEvent.click(within(screen.getByTestId("performance-agents")).getByRole("button", { name: /launch-sales/ }));
    expect(onAgent).toHaveBeenCalledWith("launch-sales");
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    expect(writeText).toHaveBeenCalled();
  });

  it("shows null vs zero, live, connection, and clipboard failure", async () => {
    const live = payload({
      live: true,
      run: { ...payload().run, live: true, terminal: false, state: "EXPLORING" },
      overview: { ...payload().overview, contribution_percentage: null, decision_influence: null, activity_count: 0 },
      contribution: { contribution_units: 0, contribution_percentage: null },
      percentage_note: "Contribution percentage is not available until the run has a terminal denominator.",
      selected_agent: { ...payload().selected_agent!, contribution_percentage: null, activity_count: 0, contribution_units: 0 },
    });
    const { rerender } = render(
      <AgentPerformanceTransparency projectId="p1" runId="run-2" data={live} selectedAgentId="launch-marketing" connection="interrupted" {...handlers} />,
    );
    expect(screen.getByTestId("performance-live")).toHaveTextContent("Connection interrupted");
    expect(screen.getByTestId("performance-summary")).toHaveTextContent("0");
    expect(screen.getByTestId("performance-contribution")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("performance-contribution")).toHaveTextContent("terminal denominator");
    expect(screen.getByText(/may become available after the run completes/)).toBeTruthy();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error("no")) } });
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    expect(await screen.findByTestId("performance-share-status")).toHaveTextContent("Unable to copy view link");
    expect((screen.getByTestId("performance-manual-url") as HTMLTextAreaElement).value).toContain("/agents/performance");
    rerender(<AgentPerformanceTransparency projectId="p1" runId="run-2" data={live} selectedAgentId="launch-marketing" connection="restored" {...handlers} />);
    expect(screen.getByTestId("performance-live")).toHaveTextContent("Live updates restored");
    rerender(<AgentPerformanceTransparency projectId="p1" runId="run-2" data={payload()} selectedAgentId="launch-marketing" connection="live" {...handlers} />);
    expect(screen.getByTestId("performance-live")).toHaveTextContent("Run completed");
  });

  it("deep-links selected agent without ranking language and keeps privacy copy", () => {
    render(
      <AgentPerformanceTransparency
        projectId="p1"
        runId="run-2"
        data={payload({ empty_state: "Select an agent to inspect performance." })}
        viewState={{ view: "performance", run: "run-2" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("performance-select")).toHaveTextContent("Select an agent to inspect performance.");
    expect(screen.queryByText("caused the decision")).toBeNull();
    expect(screen.getByTestId("performance-workspace")).toHaveTextContent("does not measure intelligence");
  });
});
