import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentObservabilityOverview } from "./AgentObservabilityOverview";
import type { AgentObservabilityOverviewResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentObservabilityOverviewResponse>): AgentObservabilityOverviewResponse => ({
  note: "Agent observability overview summarizes recorded metadata from existing observability pages. It does not measure intelligence, ranking, or causal responsibility.",
  privacy_note: "Only observable metadata is shown. Private reasoning, prompts, memory content, evidence content, and communication payloads are excluded.",
  event_note: "Only observable metadata is shown. Private reasoning, prompts, memory content, evidence content, and communication payloads are excluded.",
  score_unavailable: "Performance score: Not available for this run",
  trust_score_unavailable: "Trust score: Not available for this run",
  live_note: "The run is still in progress. Observability data may change.",
  empty_select: "Select an agent to inspect the observability overview.",
  empty_overview: "No recorded observability activity for this agent.",
  empty_agents: "No recorded agents for this run.",
  empty_result: "Final result is not available yet.",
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
  status: { state: "SYNTHESIZING", live: false, terminal: true, live_note: null },
  agents: [
    { agent_id: "launch-marketing", role: "Marketing Analyst", viewpoint: null, activity_count: 2, communication_count: 1, contribution_units: 3, decision_influence: true },
    { agent_id: "launch-sales", role: "Sales Analyst", viewpoint: null, activity_count: 0, communication_count: 0, contribution_units: 0, decision_influence: false },
  ],
  selected_agent: { agent_id: "launch-marketing", role: "Marketing Analyst", viewpoint: null, activity_count: 2, communication_count: 1, contribution_units: 3, decision_influence: true },
  agent: {
    agent_id: "launch-marketing",
    role: "Marketing Analyst",
    viewpoint: "demand",
    responsibilities: "Assess demand",
    status: "completed",
    memory_scope: "team",
  },
  activity: { activity_count: 2, meaningful_event_count: 1, research_activity_count: 1, communication_count: 1, proposal_count: 1, critique_count: 0, href: "/workspace/p1/runs/run-2/agents/activity?agent=launch-marketing" },
  research: { research_activity_count: 1, source_count: null, evidence_reference_count: 1, href: "/workspace/p1/runs/run-2/agents/research?agent=launch-marketing" },
  evidence: { research_activity_count: 1, source_count: null, evidence_reference_count: 1, note: "Evidence content is private; only observable references are shown.", href: "/workspace/p1/runs/run-2/agents/evidence?agent=launch-marketing" },
  memory: { memory_stored_count: 1, memory_retrieval_count: 0, memory_used_count: null, note: "Memory content is private; only observable metadata is shown.", href: "/workspace/p1/runs/run-2/agents/memory?agent=launch-marketing" },
  execution: { execution_count: 0, duration_ms: null, model_call_count: 0, execution_start: null, execution_end: null, href: "/workspace/p1/runs/run-2/agents/execution?agent=launch-marketing" },
  performance: { performance_score: null, score_note: "Performance score: Not available for this run", execution_count: 0, model_call_count: 0, activity_count: 2, contribution_units: 3, contribution_percentage: 75, href: "/workspace/p1/runs/run-2/agents/performance?agent=launch-marketing" },
  trust: { trust_score: null, score_note: "Trust score: Not available for this run", finding_count: 1, ledger_matched: null, supported: null, unsupported: null, contradicted: null, referenced_source_count: null, trust_gate_available: false, href: "/workspace/p1/runs/run-2/agents/trust?agent=launch-marketing" },
  contribution: { contribution_units: 3, contribution_percentage: 75, percentage_note: null, meaningful_event_count: 1, evidence_ref_count: 1, proposal_count: 1, critique_count: 0, note: "Contribution is an observable input to the run; it is not presented as proof of causality.", href: "/workspace/p1/runs/run-2/agents/contribution?agent=launch-marketing" },
  decision: { proposal_count: 1, critique_count: 0, votes_cast: null, decision_influence: true, decision_influence_label: "Recorded", note: "Decision influence is shown only when recorded by the existing decision/impact builder. It is not inferred from activity.", href: "/workspace/p1/runs/run-2/agents/decision?agent=launch-marketing" },
  impact: { findings_count: 1, proposal_count: 1, critique_count: 0, linked_candidate_count: 1, decision_influence: true, decision_influence_label: "Recorded", note: "Related observable records", href: "/workspace/p1/runs/run-2/agents/impact?agent=launch-marketing" },
  collaboration: { communication_count: 1, peer_count: 0, orchestrator_communication_count: 1, conversation_count: 0, note: "Agent communication is based only on persisted MessageBus records.", href: "/workspace/p1/runs/run-2/agents/collaboration?agent=launch-marketing" },
  timeline: [
    {
      timestamp: "2026-02-01T10:32:10.000Z",
      category: "research",
      event_type: "exploration",
      title: "Observable research activity",
      event_id: "e-explore",
      agent_id: "launch-marketing",
      note: "Related observable records",
      related_event_id: "e-explore",
    },
  ],
  selected_event: {
    timestamp: "2026-02-01T10:32:10.000Z",
    category: "research",
    event_type: "exploration",
    title: "Observable research activity",
    event_id: "e-explore",
    agent_id: "launch-marketing",
    note: "Related observable records",
    related_event_id: "e-explore",
  },
  final_result: {
    available: true,
    status: "Final result available",
    href: "/workspace/p1/runs/run-2",
    note: "Final result available",
    output_id: "out-1",
    recorded_at: "2026-02-01T11:00:00.000Z",
  },
  navigation: [
    { label: "Activity", href: "/workspace/p1/runs/run-2/agents/activity?agent=launch-marketing" },
    { label: "Impact", href: "/workspace/p1/runs/run-2/agents/impact?agent=launch-marketing" },
  ],
  live: false,
  empty_state: null,
  limit: 200,
  offset: 0,
  total: 1,
  ...overrides,
});

const handlers = {
  onSelectAgent: vi.fn(),
  onSelectEvent: vi.fn(),
  onRetry: vi.fn(),
};

describe("AgentObservabilityOverview", () => {
  it("shows loading, error, and empty states", () => {
    const { rerender } = render(
      <AgentObservabilityOverview projectId="p1" runId="run-2" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("overview-transparency-loading")).toHaveTextContent("Loading agent observability overview");
    rerender(<AgentObservabilityOverview projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} />);
    expect(screen.getByTestId("overview-transparency-error")).toHaveTextContent("Agent not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(handlers.onRetry).toHaveBeenCalled();
    rerender(<AgentObservabilityOverview projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("overview-transparency-empty")).toHaveTextContent("Select an agent to inspect the observability overview.");
  });

  it("renders selected agent, summaries, timeline, navigation, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentObservabilityOverview
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        selectedEventId="e-explore"
        viewState={{ view: "agent_overview", run: "run-2", agent: "launch-marketing", event: "e-explore" }}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("overview-workspace")).toHaveTextContent("Agent Observability Overview");
    expect(screen.getByTestId("overview-header")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("overview-status")).toHaveTextContent("SYNTHESIZING");
    expect(screen.getByTestId("overview-activity")).toHaveTextContent("2");
    expect(screen.getByTestId("overview-research")).toHaveTextContent("Evidence content is private");
    expect(screen.getByTestId("overview-memory")).toHaveTextContent("Memory content is private");
    expect(screen.getByTestId("overview-memory")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("overview-execution")).toHaveTextContent("Performance score: Not available for this run");
    expect(screen.getByTestId("overview-trust")).toHaveTextContent("Trust score: Not available for this run");
    expect(screen.getByTestId("overview-contribution")).toHaveTextContent("3");
    expect(screen.getByTestId("overview-decision")).toHaveTextContent("Recorded");
    expect(screen.getByTestId("overview-collaboration")).toHaveTextContent("persisted MessageBus");
    expect(screen.getByTestId("overview-timeline")).toHaveTextContent("Observable research activity");
    expect(screen.getByTestId("overview-result")).toHaveTextContent("Final result available");
    expect(screen.getByTestId("overview-links")).toHaveTextContent("Activity");
    expect(screen.getByRole("link", { name: "View Memory Transparency →" })).toHaveAttribute("href", "/workspace/p1/runs/run-2/agents/memory?agent=launch-marketing");
    expect(screen.getByRole("link", { name: "View Decision Transparency →" })).toHaveAttribute("href", "/workspace/p1/runs/run-2/agents/decision?agent=launch-marketing");
    expect(screen.getByRole("link", { name: "View Impact Transparency →" })).toHaveAttribute("href", "/workspace/p1/runs/run-2/agents/impact?agent=launch-marketing");
    expect(screen.getByTestId("overview-workspace")).toHaveTextContent("Only observable metadata is shown.");
    expect(screen.queryByText(/caused the decision/i)).toBeNull();
    expect(screen.queryByText(/best agent/i)).toBeNull();
    fireEvent.click(within(screen.getByTestId("overview-agents")).getByRole("button", { name: /launch-sales/ }));
    expect(onAgent).toHaveBeenCalledWith("launch-sales");
    fireEvent.click(within(screen.getByTestId("overview-timeline")).getByRole("button", { name: /Observable research activity/ }));
    expect(onEvent).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("overview-share-status")).toHaveTextContent("View link copied"));
    expect(writeText.mock.calls[0][0]).toContain("/agents/overview");
    expect(writeText.mock.calls[0][0]).not.toContain("view=");
    expect(screen.getByTestId("overview-live")).toHaveTextContent("Run completed");
  });

  it("shows zero vs null, live refresh, and empty result", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("no")) },
    });
    const empty = payload({
      live: true,
      selected_event: null,
      activity: { activity_count: 0, meaningful_event_count: 0, research_activity_count: 0, communication_count: 0, proposal_count: 0, critique_count: 0, href: "/a" },
      research: { research_activity_count: 0, source_count: null, evidence_reference_count: null, href: "/r" },
      memory: { memory_stored_count: 0, memory_retrieval_count: 0, memory_used_count: null, note: "Memory content is private; only observable metadata is shown.", href: "/m" },
      contribution: { contribution_units: 0, contribution_percentage: null, percentage_note: "Contribution percentage is not available until the run has a terminal denominator.", meaningful_event_count: 0, evidence_ref_count: null, proposal_count: 0, critique_count: 0, note: "Contribution is an observable input to the run; it is not presented as proof of causality.", href: "/c" },
      decision: { proposal_count: 0, critique_count: 0, votes_cast: null, decision_influence: null, decision_influence_label: "Not available for this run", note: "not inferred", href: "/d" },
      impact: { findings_count: 0, proposal_count: 0, critique_count: 0, linked_candidate_count: 0, decision_influence: null, decision_influence_label: "Not available for this run", note: "Related observable records", href: "/i" },
      timeline: [],
      final_result: {
        available: false,
        status: "Final result is not available yet.",
        href: "/workspace/p1/runs/run-2",
        note: "The run is still in progress. Observability data may change.",
        output_id: null,
        recorded_at: null,
      },
    });
    const loadOverview = vi.fn().mockResolvedValue(payload({ live: true }));
    const restored = payload({ live: true });
    restored.run = { ...restored.run, terminal: false, live: true, state: "EXPLORING" };
    const { rerender } = render(
      <AgentObservabilityOverview
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-marketing"
        connection="interrupted"
        viewState={{ view: "agent_overview", run: "run-2", agent: "launch-marketing" }}
        {...handlers}
        onResetView={vi.fn()}
        onClearSelection={vi.fn()}
      />,
    );
    expect(screen.getByTestId("overview-activity")).toHaveTextContent("0");
    expect(screen.getByTestId("overview-research")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("overview-memory")).toHaveTextContent("0");
    expect(screen.getByTestId("overview-contribution")).toHaveTextContent("Contribution percentage is not available until the run has a terminal denominator.");
    expect(screen.getByTestId("overview-decision")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("overview-timeline")).toHaveTextContent("No recorded observability activity for this agent.");
    expect(screen.getByTestId("overview-result")).toHaveTextContent("Final result is not available yet.");
    expect(screen.getByTestId("overview-live")).toHaveTextContent("Connection interrupted");
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("overview-share-status")).toHaveTextContent("Unable to copy view link"));
    expect((screen.getByTestId("overview-manual-url") as HTMLTextAreaElement).value).toContain("/agents/overview");
    rerender(
      <AgentObservabilityOverview projectId="p1" runId="run-2" data={restored} selectedAgentId="launch-marketing" connection="restored" liveTick={1} loadOverview={loadOverview} {...handlers} />,
    );
    expect(screen.getByTestId("overview-live")).toHaveTextContent("Live updates restored");
    await waitFor(() => expect(loadOverview).toHaveBeenCalled());
    rerender(
      <AgentObservabilityOverview projectId="p1" runId="run-2" data={restored} selectedAgentId="launch-marketing" connection="live" liveTick={2} loadOverview={loadOverview} {...handlers} />,
    );
    expect(screen.getByTestId("overview-live")).toHaveTextContent("● Live");
  });

  it("shows select-agent empty state without ranking language", () => {
    render(
      <AgentObservabilityOverview
        projectId="p1"
        runId="run-2"
        data={payload({ empty_state: "Select an agent to inspect the observability overview." })}
        viewState={{ view: "agent_overview", run: "run-2" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("overview-select-agent")).toHaveTextContent("Select an agent to inspect the observability overview.");
    expect(screen.queryByTestId("overview-activity")).toBeNull();
  });

  it("keeps event out of the share URL when no agent is selected", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(
      <AgentObservabilityOverview
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedEventId="e-explore"
        viewState={{ view: "agent_overview", run: "run-2", event: "e-explore" }}
        {...handlers}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toContain("/agents/overview");
    expect(writeText.mock.calls[0][0]).not.toContain("event=");
    expect(writeText.mock.calls[0][0]).not.toContain("agent=");
  });
});
