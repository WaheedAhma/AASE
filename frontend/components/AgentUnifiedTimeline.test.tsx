import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentUnifiedTimeline } from "./AgentUnifiedTimeline";
import type { AgentUnifiedTimelineResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentUnifiedTimelineResponse>): AgentUnifiedTimelineResponse => ({
  note: "Unified agent timeline shows recorded observable activity across this run.",
  privacy_note: "Only observable metadata is shown. Private reasoning and content are excluded.",
  related_note: "Related observable record",
  live_note: "The run is still in progress. Observability data may change.",
  empty_timeline: "No recorded observability events for this view.",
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
  agent_id: "launch-marketing",
  agents: [
    { agent_id: "launch-marketing", role: "Marketing Analyst", viewpoint: null },
    { agent_id: "launch-sales", role: "Sales Analyst", viewpoint: null },
  ],
  available_categories: ["research", "decision", "result"],
  category: null,
  timeline: [
    {
      id: "research:e-explore",
      timestamp: "2026-02-01T10:32:10.000Z",
      agent_id: "launch-marketing",
      category: "research",
      event_id: "e-explore",
      event_type: "exploration",
      title: "Research context recorded",
      status: null,
      related_event_id: "e-explore",
      related_source_id: null,
      related_memory_id: null,
      related_candidate_id: null,
      communication_id: null,
      model: null,
      sender_agent_id: null,
      receiver_agent_id: null,
      counts: { evidence_ref_count: 1 },
      note: "Related observable record",
    },
    {
      id: "result:out-1",
      timestamp: "2026-02-01T11:00:00.000Z",
      agent_id: null,
      category: "result",
      event_id: "out-1",
      event_type: "result",
      title: "Final result available",
      status: "Final result available",
      related_event_id: "out-1",
      related_source_id: null,
      related_memory_id: null,
      related_candidate_id: null,
      communication_id: null,
      model: null,
      sender_agent_id: null,
      receiver_agent_id: null,
      counts: null,
      note: "Related observable record",
    },
  ],
  selected_event: {
    id: "research:e-explore",
    timestamp: "2026-02-01T10:32:10.000Z",
    agent_id: "launch-marketing",
    category: "research",
    event_id: "e-explore",
    event_type: "exploration",
    title: "Research context recorded",
    status: null,
    related_event_id: "e-explore",
    related_source_id: null,
    related_memory_id: null,
    related_candidate_id: null,
    communication_id: null,
    model: null,
    sender_agent_id: null,
    receiver_agent_id: null,
    counts: null,
    note: "Related observable record",
  },
  final_result: {
    available: true,
    status: "Final result available",
    href: "/workspace/p1/runs/run-2",
    note: "Final result available",
    output_id: "out-1",
    recorded_at: "2026-02-01T11:00:00.000Z",
  },
  navigation: [{ label: "Activity", href: "/workspace/p1/runs/run-2/agents/activity?agent=launch-marketing" }],
  live: false,
  empty_state: null,
  limit: 200,
  offset: 0,
  total: 2,
  ...overrides,
});

const handlers = {
  onSelectAgent: vi.fn(),
  onSelectEvent: vi.fn(),
  onRetry: vi.fn(),
};

describe("AgentUnifiedTimeline", () => {
  it("shows loading, error, and empty states", () => {
    const { rerender } = render(<AgentUnifiedTimeline projectId="p1" runId="run-2" data={null} loading {...handlers} />);
    expect(screen.getByTestId("unified-timeline-loading")).toHaveTextContent("Loading unified timeline");
    rerender(<AgentUnifiedTimeline projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} />);
    expect(screen.getByTestId("unified-timeline-error")).toHaveTextContent("Agent not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(handlers.onRetry).toHaveBeenCalled();
    rerender(<AgentUnifiedTimeline projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("unified-timeline-empty")).toHaveTextContent("No recorded observability events");
  });

  it("renders all agents, selected agent, categories, timeline, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const onCategory = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentUnifiedTimeline
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        selectedEventId="e-explore"
        selectedCategory="research"
        viewState={{ view: "timeline", run: "run-2", agent: "launch-marketing", event: "e-explore", category: "research" }}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onSelectCategory={onCategory}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("unified-timeline-workspace")).toHaveTextContent("Unified Agent Timeline");
    expect(screen.getByTestId("unified-timeline-workspace")).toHaveTextContent("Only observable metadata is shown.");
    expect(screen.getByTestId("unified-timeline-list")).toHaveTextContent("Research context recorded");
    expect(screen.getByTestId("unified-timeline-inspector")).toHaveTextContent("e-explore");
    expect(screen.getByTestId("unified-timeline-result")).toHaveTextContent("Final result available");
    expect(screen.getByTestId("unified-timeline-links")).toHaveTextContent("Activity");
    expect(screen.queryByText(/caused/i)).toBeNull();
    expect(screen.queryByText(/best agent/i)).toBeNull();
    fireEvent.click(within(screen.getByTestId("unified-timeline-agents")).getByRole("button", { name: "All agents" }));
    expect(onAgent).toHaveBeenCalledWith("");
    fireEvent.click(within(screen.getByTestId("unified-timeline-agents")).getByRole("button", { name: "launch-sales" }));
    expect(onAgent).toHaveBeenCalledWith("launch-sales");
    fireEvent.click(within(screen.getByTestId("unified-timeline-categories")).getByRole("button", { name: "Research" }));
    expect(onCategory).toHaveBeenCalledWith("research");
    fireEvent.click(within(screen.getByTestId("unified-timeline-list")).getByRole("button", { name: /Research context recorded/ }));
    expect(onEvent).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("unified-timeline-share-status")).toHaveTextContent("View link copied"));
    expect(writeText.mock.calls[0][0]).toContain("/agents/timeline");
    expect(writeText.mock.calls[0][0]).toContain("category=research");
    expect(writeText.mock.calls[0][0]).not.toContain("view=");
    expect(screen.getByTestId("unified-timeline-live")).toHaveTextContent("Run completed");
    expect(screen.getByTestId("unified-timeline-list").textContent).toMatch(/Research context recorded[\s\S]*Final result available/);
    expect(screen.getByTestId("unified-timeline-list")).toHaveTextContent("Evidence references: 1");
  });

  it("shows empty timeline, null vs zero, live refresh, and empty result", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("no")) },
    });
    const empty = payload({
      live: true,
      selected_event: null,
      timeline: [],
      total: 0,
      empty_state: "No recorded observability events for this view.",
      final_result: {
        available: false,
        status: "Final result is not available yet.",
        href: "/workspace/p1/runs/run-2",
        note: "The run is still in progress. Observability data may change.",
        output_id: null,
        recorded_at: null,
      },
    });
    const loadTimeline = vi.fn().mockResolvedValue(payload({ live: true }));
    const restored = payload({ live: true });
    restored.run = { ...restored.run, terminal: false, live: true, state: "EXPLORING" };
    const { rerender } = render(
      <AgentUnifiedTimeline
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-marketing"
        connection="interrupted"
        viewState={{ view: "timeline", run: "run-2", agent: "launch-marketing" }}
        {...handlers}
        onResetView={vi.fn()}
        onClearSelection={vi.fn()}
      />,
    );
    expect(screen.getByTestId("unified-timeline-list")).toHaveTextContent("No recorded observability events for this view.");
    expect(screen.getByTestId("unified-timeline-result")).toHaveTextContent("Final result is not available yet.");
    expect(screen.getByTestId("unified-timeline-live")).toHaveTextContent("Connection interrupted");
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("unified-timeline-share-status")).toHaveTextContent("Unable to copy view link"));
    expect((screen.getByTestId("unified-timeline-manual-url") as HTMLTextAreaElement).value).toContain("/agents/timeline");
    rerender(
      <AgentUnifiedTimeline projectId="p1" runId="run-2" data={restored} selectedAgentId="launch-marketing" connection="restored" liveTick={1} loadTimeline={loadTimeline} {...handlers} />,
    );
    expect(screen.getByTestId("unified-timeline-live")).toHaveTextContent("Live updates restored");
    await waitFor(() => expect(loadTimeline).toHaveBeenCalled());
    rerender(
      <AgentUnifiedTimeline projectId="p1" runId="run-2" data={restored} selectedAgentId="launch-marketing" connection="live" liveTick={2} loadTimeline={loadTimeline} {...handlers} />,
    );
    expect(screen.getByTestId("unified-timeline-live")).toHaveTextContent("● Live");
  });

  it("keeps zero counts distinct from missing counts", () => {
    const zero = payload({
      selected_event: null,
      timeline: [
        {
          ...payload().timeline[0],
          id: "research:zero",
          event_id: "zero",
          timestamp: "2026-02-01T09:00:00.000Z",
          counts: { evidence_ref_count: 0 },
        },
        {
          ...payload().timeline[0],
          id: "research:null-count",
          event_id: "null-count",
          timestamp: "2026-02-01T09:01:00.000Z",
          counts: null,
        },
      ],
    });
    render(<AgentUnifiedTimeline projectId="p1" runId="run-2" data={zero} {...handlers} />);
    const list = screen.getByTestId("unified-timeline-list").textContent || "";
    expect(list).toContain("Evidence references: 0");
    expect(list).not.toContain("Evidence references: Not available");
    expect(list.indexOf("zero")).toBeLessThan(list.indexOf("null-count"));
  });

  it("keeps event out of the share URL when no agent is selected", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(
      <AgentUnifiedTimeline
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedEventId="e-explore"
        viewState={{ view: "timeline", run: "run-2", event: "e-explore" }}
        {...handlers}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toContain("/agents/timeline");
    expect(writeText.mock.calls[0][0]).not.toContain("event=");
    expect(writeText.mock.calls[0][0]).not.toContain("agent=");
  });
});
