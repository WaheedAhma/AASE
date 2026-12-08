import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentDetailTransparency } from "./AgentDetailTransparency";
import type { AgentObservabilityDetailResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentObservabilityDetailResponse>): AgentObservabilityDetailResponse => ({
  note: "Agent observability detail composes recorded metadata from existing observability surfaces.",
  privacy_note: "Only observable agent metadata is shown.",
  privacy_secondary: "Private reasoning and content are excluded.",
  causal_note: "Observable metadata is not presented as proof that any agent caused a decision.",
  live_note: "The run is still in progress. Agent observability data may change.",
  empty_select: "Select an agent to inspect agent observability detail.",
  empty_detail: "No recorded observability activity for this agent.",
  score_unavailable: "Performance score: Not available for this run",
  trust_score_unavailable: "Trust score: Not available for this run",
  project_id: "p1",
  run_id: "run-2",
  agent: {
    id: "launch-marketing",
    agent_id: "launch-marketing",
    role: "Marketing Analyst",
    viewpoint: "Go-to-market",
    responsibilities: "Demand",
    status: "active",
  },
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
  activity: {
    event_count: 3,
    meaningful_event_count: 2,
    research_count: 1,
    communication_count: 1,
    proposal_count: 1,
    critique_count: 0,
    href: "/workspace/p1/runs/run-2/agents/activity?agent=launch-marketing",
  },
  execution: { execution_count: 0, duration_ms: null, model_call_count: 2, start: null, end: null, href: "/workspace/p1/runs/run-2/agents/execution?agent=launch-marketing" },
  research: { research_activity_count: 1, source_count: 0, evidence_reference_count: 1, href: "/workspace/p1/runs/run-2/agents/research?agent=launch-marketing" },
  evidence: { evidence_reference_count: 1, note: "Evidence content is private; only observable references are shown.", href: "/workspace/p1/runs/run-2/agents/evidence?agent=launch-marketing" },
  memory: { stored_count: 1, memory_used_count: null, availability: "partial", href: "/workspace/p1/runs/run-2/agents/memory?agent=launch-marketing" },
  performance: { performance_score: null, score_note: "Performance score: Not available for this run", href: "/workspace/p1/runs/run-2/agents/performance?agent=launch-marketing" },
  trust: { trust_score: null, finding_count: 1, ledger_matched: null, trust_gate_available: true, href: "/workspace/p1/runs/run-2/agents/trust?agent=launch-marketing" },
  contribution: {
    contribution_units: 2,
    contribution_percentage: null,
    verification: null,
    href: "/workspace/p1/runs/run-2/agents/contribution?agent=launch-marketing",
  },
  decision: { proposal_count: 1, critique_count: 0, votes_cast: 0, decision_influence: null, href: "/workspace/p1/runs/run-2/agents/decision?agent=launch-marketing" },
  impact: { findings_count: 1, proposal_count: 1, critique_count: 0, candidate_count: 1, href: "/workspace/p1/runs/run-2/agents/impact?agent=launch-marketing" },
  collaboration: { communication_count: 1, peer_count: null, orchestrator_communication_count: 1, conversation_available: true, href: "/workspace/p1/runs/run-2/agents/collaboration?agent=launch-marketing" },
  health: { domains_available: 8, domains_partial: 4, domains_unavailable: 3, href: "/workspace/p1/runs/run-2/agents/health?agent=launch-marketing" },
  alerts: { info_count: 2, warning_count: 0, available: true, href: "/workspace/p1/runs/run-2/agents/alerts?agent=launch-marketing" },
  timeline: [
    {
      id: "e-explore",
      event_id: "e-explore",
      timestamp: "2026-02-01T00:00:00.000Z",
      category: "research",
      title: "Observable research activity",
      agent_id: "launch-marketing",
    },
  ],
  selected_event: null,
  final_result: {
    available: true,
    status: "Final result available",
    href: "/workspace/p1/runs/run-2",
    note: "Final result available",
  },
  navigation: [
    { label: "Activity", href: "/workspace/p1/runs/run-2/agents/activity?agent=launch-marketing" },
    { label: "Health", href: "/workspace/p1/runs/run-2/agents/health?agent=launch-marketing" },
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

describe("AgentDetailTransparency", () => {
  it("shows loading, error, and no selected agent", () => {
    const { rerender } = render(
      <AgentDetailTransparency projectId="p1" runId="run-2" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("agent-detail-loading")).toHaveTextContent("Loading agent observability detail");
    rerender(<AgentDetailTransparency projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} />);
    expect(screen.getByTestId("agent-detail-error")).toHaveTextContent("The requested observability view was not found.");
    rerender(<AgentDetailTransparency projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("agent-detail-select-agent")).toHaveTextContent("Select an agent");
  });

  it("renders header, cards, navigation, null vs zero, timeline, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onReset = vi.fn();
    const onClear = vi.fn();
    const onSelectEvent = vi.fn();
    render(
      <AgentDetailTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        viewState={{ view: "detail", run: "run-2", agent: "launch-marketing" }}
        onSelectAgent={vi.fn()}
        onSelectEvent={onSelectEvent}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("agent-detail-workspace")).toHaveTextContent("Agent Detail");
    expect(screen.getByTestId("agent-detail-header")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("agent-detail-header")).toHaveTextContent("Marketing Analyst");
    expect(screen.getByTestId("agent-detail-privacy")).toHaveTextContent("Only observable agent metadata is shown.");
    expect(screen.getByTestId("agent-detail-workspace")).toHaveTextContent("Private reasoning and content are excluded.");
    expect(screen.getByTestId("agent-detail-cards")).toHaveTextContent("Activity");
    expect(screen.getByTestId("agent-detail-cards")).toHaveTextContent("3");
    expect(screen.getByTestId("agent-detail-cards")).toHaveTextContent("Not available for this run.");
    expect(screen.getByTestId("agent-detail-cards")).toHaveTextContent("0");
    expect(screen.getByTestId("agent-detail-sections")).toHaveTextContent("Memory used: Not available for this run.");
    expect(screen.getByTestId("agent-detail-sections")).toHaveTextContent("Contribution percentage: Not available for this run.");
    expect(screen.getAllByRole("link", { name: "Activity" })[0]).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/activity?agent=launch-marketing",
    );
    expect(screen.getByTestId("agent-detail-timeline")).toHaveTextContent("Observable research activity");
    fireEvent.click(screen.getByRole("button", { name: /Observable research activity/ }));
    expect(onSelectEvent).toHaveBeenCalledWith("e-explore", "launch-marketing");
    expect(screen.getByTestId("agent-detail-result")).toHaveTextContent("Final result available");
    expect(screen.getByTestId("agent-detail-live")).toHaveTextContent("Run completed");
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("agent-detail-share-status")).toHaveTextContent("View link copied"));
    expect(writeText.mock.calls[0][0]).toContain("/agents/detail");
    expect(writeText.mock.calls[0][0]).toContain("agent=launch-marketing");
    expect(writeText.mock.calls[0][0]).not.toContain("view=");
  });

  it("shows selected event, live refresh, interrupted, restored, and event requires agent", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const live = payload({
      live: true,
      selected_event: {
        event_id: "e-explore",
        agent_id: "launch-marketing",
        timestamp: "2026-02-01T00:00:00.000Z",
        category: "research",
      },
      final_result: {
        available: false,
        status: "Final result is not available yet.",
        href: "/workspace/p1/runs/run-2",
        note: "The run is still in progress. Agent observability data may change.",
      },
    });
    live.run = { ...live.run, terminal: false, live: true, state: "EXPLORING" };
    const { rerender } = render(
      <AgentDetailTransparency
        projectId="p1"
        runId="run-2"
        data={live}
        selectedAgentId="launch-marketing"
        selectedEventId="e-explore"
        connection="interrupted"
        viewState={{ view: "detail", run: "run-2", agent: "launch-marketing", event: "e-explore" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("agent-detail-event")).toHaveTextContent("e-explore");
    expect(screen.getByTestId("agent-detail-result")).toHaveTextContent("Final result is not available yet.");
    expect(screen.getByTestId("agent-detail-live")).toHaveTextContent("Connection interrupted");
    const loadDetail = vi.fn().mockResolvedValue(payload({ live: true }));
    const restored = payload({ live: true });
    restored.run = { ...restored.run, terminal: false, live: true, state: "EXPLORING" };
    rerender(
      <AgentDetailTransparency
        projectId="p1"
        runId="run-2"
        data={restored}
        selectedAgentId="launch-marketing"
        connection="restored"
        liveTick={1}
        loadDetail={loadDetail}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("agent-detail-live")).toHaveTextContent("Live updates restored");
    await waitFor(() => expect(loadDetail).toHaveBeenCalled());
    expect(loadDetail.mock.calls[0][2]).toMatchObject({ agent_id: "launch-marketing" });
    rerender(
      <AgentDetailTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedEventId="e-explore"
        viewState={{ view: "detail", run: "run-2", event: "e-explore" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("agent-detail-event-requires-agent")).toHaveTextContent("Event selection requires an agent.");
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("agent-detail-share-status")).toHaveTextContent("View link copied"));
    expect(writeText.mock.calls[0][0]).toContain("/agents/detail");
    expect(writeText.mock.calls[0][0]).not.toContain("event=");
  });
});
