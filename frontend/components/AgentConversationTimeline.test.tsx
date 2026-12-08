import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentConversationTimeline } from "./AgentConversationTimeline";
import type { AgentConversationTimelineResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentConversationTimelineResponse>): AgentConversationTimelineResponse => ({
  note: "Agent conversation timeline shows recorded activity, communication routing, and decision events for this run. It does not measure intelligence, reasoning quality, or agent value.",
  event_note: "Only observable metadata is shown. Hidden reasoning and private content are excluded.",
  communication_note: "Message content is private; only observable routing metadata is shown.",
  memory_note: "Memory content is private; only observable metadata is shown.",
  evidence_note: "Evidence content is private; only observable references are shown.",
  empty: "No recorded activity for this selection.",
  empty_communication: "No recorded agent communication.",
  empty_agents: "No participating agents recorded for this run.",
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
      activity_count: 12,
      communication_count: 6,
      memory_stored: 4,
      memory_used: 3,
    },
    {
      agent_id: "launch-sales",
      role: "Sales Analyst",
      viewpoint: "Pipeline",
      activity_count: 9,
      communication_count: 2,
      memory_stored: 0,
      memory_used: 0,
    },
  ],
  selected_agent: {
    agent_id: "launch-marketing",
    role: "Marketing Analyst",
    viewpoint: "Customer acquisition",
    activity_count: 12,
    communication_count: 6,
    memory_stored: 4,
    memory_used: 3,
  },
  categories: ["research", "communication", "conversation", "memory", "proposal", "result"],
  timeline: [
    {
      id: "e-explore",
      timestamp: "2026-02-01T10:32:14.000Z",
      category: "research",
      type: "exploration",
      stage: "explore",
      status: "completed",
      title: "Research activity recorded",
      agent_id: "launch-marketing",
      role: "Marketing Analyst",
      source_kind: "agent_event",
      source_event_id: "e-explore",
      communication_id: null,
      related_agent_id: null,
      related_event_id: null,
      related_candidate_id: null,
      related_memory_id: null,
      communication_type: null,
      evidence_reference_count: 4,
      sender_agent_id: null,
      receiver_agent_id: null,
    },
    {
      id: "e-comm",
      timestamp: "2026-02-01T10:32:21.000Z",
      category: "communication",
      type: "communication_sent",
      stage: "explore",
      status: "recorded",
      title: "Agent communication recorded",
      agent_id: "launch-marketing",
      role: "Marketing Analyst",
      source_kind: "messagebus",
      source_event_id: "e-comm",
      communication_id: "msg-123",
      related_agent_id: "launch-sales",
      related_event_id: "e-comm",
      related_candidate_id: null,
      related_memory_id: null,
      communication_type: "collaboration",
      evidence_reference_count: null,
      sender_agent_id: "launch-marketing",
      receiver_agent_id: "launch-sales",
    },
    {
      id: "e-meet",
      timestamp: "2026-02-01T10:33:02.000Z",
      category: "conversation",
      type: "conversation",
      stage: "meeting",
      status: "completed",
      title: "Meeting event recorded",
      agent_id: "launch-sales",
      role: "Sales Analyst",
      source_kind: "agent_event",
      source_event_id: "e-meet",
      communication_id: null,
      related_agent_id: null,
      related_event_id: null,
      related_candidate_id: null,
      related_memory_id: null,
      communication_type: null,
      evidence_reference_count: null,
      sender_agent_id: null,
      receiver_agent_id: null,
    },
    {
      id: "e-mem",
      timestamp: "2026-02-01T10:33:10.000Z",
      category: "memory",
      type: "memory_retrieval",
      stage: "explore",
      status: "recorded",
      title: "Memory activity recorded",
      agent_id: "launch-marketing",
      role: "Marketing Analyst",
      source_kind: "agent_event",
      source_event_id: "e-mem",
      communication_id: null,
      related_agent_id: null,
      related_event_id: null,
      related_candidate_id: null,
      related_memory_id: "mem-1",
      communication_type: null,
      evidence_reference_count: null,
      sender_agent_id: null,
      receiver_agent_id: null,
    },
    {
      id: "e-prop",
      timestamp: "2026-02-01T10:34:00.000Z",
      category: "proposal",
      type: "proposal",
      stage: "decision",
      status: "recorded",
      title: "Proposal recorded",
      agent_id: "launch-marketing",
      role: "Marketing Analyst",
      source_kind: "agent_event",
      source_event_id: "e-prop",
      communication_id: null,
      related_agent_id: null,
      related_event_id: null,
      related_candidate_id: "cand-1",
      related_memory_id: null,
      communication_type: null,
      evidence_reference_count: null,
      sender_agent_id: null,
      receiver_agent_id: null,
    },
  ],
  selected_event: {
    id: "e-explore",
    timestamp: "2026-02-01T10:32:14.000Z",
    category: "research",
    type: "exploration",
    stage: "explore",
    status: "completed",
    title: "Research activity recorded",
    agent_id: "launch-marketing",
    role: "Marketing Analyst",
    source_kind: "agent_event",
    source_event_id: "e-explore",
    communication_id: null,
    related_agent_id: null,
    related_event_id: null,
    related_candidate_id: null,
    related_memory_id: null,
    communication_type: null,
    evidence_reference_count: 4,
    sender_agent_id: null,
    receiver_agent_id: null,
  },
  related_links: [
    { label: "View Event", href: "/workspace/p1/runs/run-2/agents/replay?agent=launch-marketing&event=e-explore" },
    { label: "View Agent", href: "/workspace/p1/runs/run-2/agents/profile?agent=launch-marketing" },
    { label: "View Communication", href: "/workspace/p1/runs/run-2/agents/collaboration?agent=launch-marketing&communication=msg-123" },
    { label: "View Replay", href: "/workspace/p1/runs/run-2/agents/replay?agent=launch-marketing&event=e-explore" },
    { label: "View Memory", href: "/workspace/p1/runs/run-2/agents?agent=launch-marketing#agent-memory" },
    { label: "View Research", href: "/workspace/p1/runs/run-2/agents/activity?agent=launch-marketing" },
    { label: "View Discussion", href: "/workspace/p1/runs/run-2/agents/discussion?agent=launch-marketing" },
    { label: "View Contribution", href: "/workspace/p1/runs/run-2/agents?agent=launch-marketing#agent-contribution" },
    { label: "View Impact", href: "/workspace/p1/runs/run-2/agents?agent=launch-marketing#agent-impact" },
    { label: "View Final Result", href: "/workspace/p1/runs/run-2" },
  ],
  has_final_result: true,
  live: false,
  empty_state: null,
  limit: 200,
  offset: 0,
  total: 5,
  ...overrides,
});

const handlers = {
  onSelectAgent: vi.fn(),
  onSelectEvent: vi.fn(),
  onRetry: vi.fn(),
};

describe("AgentConversationTimeline", () => {
  it("shows loading, error, and empty states", () => {
    const { rerender } = render(
      <AgentConversationTimeline projectId="p1" runId="run-2" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("timeline-loading")).toHaveTextContent("Loading agent conversation timeline");
    rerender(
      <AgentConversationTimeline projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} onRetry={handlers.onRetry} />,
    );
    expect(screen.getByTestId("timeline-error")).toHaveTextContent("Agent not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(handlers.onRetry).toHaveBeenCalled();
    rerender(<AgentConversationTimeline projectId="p1" runId="run-2" data={null} error="event not found for this agent" {...handlers} />);
    expect(screen.getByTestId("timeline-error")).toHaveTextContent("Event not found for this agent.");
    rerender(<AgentConversationTimeline projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("timeline-empty")).toHaveTextContent("No recorded activity for this selection.");
  });

  it("renders agents, filters, timeline, inspector, related links, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const onCategory = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentConversationTimeline
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        selectedEventId="e-explore"
        viewState={{ view: "conversation_timeline", run: "run-2", agent: "launch-marketing", event: "e-explore" }}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onSelectCategory={onCategory}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("timeline-agents")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("timeline-agents")).toHaveTextContent("12 activities");
    expect(screen.getByTestId("timeline-agents")).toHaveTextContent("6 communications");
    expect(screen.getByTestId("timeline-list")).toHaveTextContent("Research activity recorded");
    expect(screen.getByTestId("timeline-list")).toHaveTextContent("launch-marketing → launch-sales");
    expect(screen.getByTestId("timeline-list")).toHaveTextContent("Agent discussion");
    expect(screen.getByTestId("timeline-list")).toHaveTextContent("Meeting event recorded");
    expect(screen.getByTestId("timeline-list")).toHaveTextContent("Evidence references: 4");
    expect(screen.getByTestId("timeline-list")).toHaveTextContent("Memory: mem-1");
    expect(screen.getByTestId("timeline-list")).toHaveTextContent("Proposal recorded");
    expect(screen.getByTestId("timeline-inspector")).toHaveTextContent("e-explore");
    expect(screen.getByTestId("timeline-inspector")).toHaveTextContent("Only observable metadata is shown");
    expect(screen.getByTestId("timeline-agent-detail")).toHaveTextContent("Marketing Analyst");
    expect(screen.getByRole("link", { name: "Agent Profile" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/profile?agent=launch-marketing",
    );
    expect(screen.getByRole("link", { name: "View Event" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/replay?agent=launch-marketing&event=e-explore",
    );
    expect(screen.getByTestId("timeline-final-result")).toHaveTextContent("Final Run Result");
    expect(within(screen.getByTestId("timeline-final-result")).getByRole("link", { name: "View Final Result" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2",
    );
    expect(screen.getByTestId("timeline-breadcrumbs")).toHaveTextContent("Conversation Timeline");
    fireEvent.click(within(screen.getByTestId("timeline-agents")).getByRole("button", { name: /launch-sales/ }));
    expect(onAgent).toHaveBeenCalledWith("launch-sales");
    fireEvent.click(screen.getByRole("button", { name: "Communication" }));
    expect(onCategory).toHaveBeenCalledWith("communication");
    fireEvent.click(screen.getByRole("button", { name: /Agent communication recorded/ }));
    expect(onEvent).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("timeline-share-status")).toHaveTextContent("View link copied"));
    expect(screen.queryByText(/intelligence score/i)).toBeNull();
    expect(screen.queryByText(/smartest/i)).toBeNull();
    expect(screen.queryByText(/winner/i)).toBeNull();
    expect(screen.queryByText("private-body")).toBeNull();
    expect(screen.getByTestId("timeline-live")).toHaveTextContent("Run completed");
  });

  it("shows null vs zero, live, connection, clipboard failure, and communication empty state", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("no")) },
    });
    const empty = payload({
      live: true,
      has_final_result: false,
      selected_event: null,
      selected_agent: {
        agent_id: "launch-marketing",
        role: "Marketing Analyst",
        viewpoint: null,
        activity_count: 0,
        communication_count: 0,
        memory_stored: 0,
        memory_used: 0,
      },
      agents: [
        {
          agent_id: "launch-marketing",
          role: "Marketing Analyst",
          viewpoint: null,
          activity_count: 0,
          communication_count: 0,
          memory_stored: 0,
          memory_used: 0,
        },
      ],
      timeline: [],
      empty_state: "No recorded agent communication.",
      categories: ["communication"],
    });
    const restored = payload({ live: true });
    restored.run = { ...restored.run, terminal: false, live: true, state: "EXPLORING" };
    const { rerender } = render(
      <AgentConversationTimeline
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-marketing"
        selectedCategory="communication"
        connection="interrupted"
        viewState={{ view: "conversation_timeline", run: "run-2", agent: "launch-marketing", category: "communication" }}
        {...handlers}
        onResetView={vi.fn()}
        onClearSelection={vi.fn()}
      />,
    );
    expect(screen.getByTestId("timeline-agents")).toHaveTextContent("0 activities");
    expect(screen.getByTestId("timeline-agent-detail")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("timeline-agent-detail")).toHaveTextContent("0");
    expect(screen.getByTestId("timeline-list")).toHaveTextContent("No recorded agent communication.");
    expect(screen.getByTestId("timeline-live")).toHaveTextContent("Connection interrupted");
    expect(screen.queryByTestId("timeline-final-result")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("timeline-share-status")).toHaveTextContent("Unable to copy view link"));
    expect((screen.getByTestId("timeline-manual-url") as HTMLTextAreaElement).value).toContain(
      "/agents/conversation-timeline",
    );
    rerender(
      <AgentConversationTimeline projectId="p1" runId="run-2" data={restored} connection="restored" {...handlers} />,
    );
    expect(screen.getByTestId("timeline-live")).toHaveTextContent("Live updates restored");
    rerender(<AgentConversationTimeline projectId="p1" runId="run-2" data={restored} connection="live" {...handlers} />);
    expect(screen.getByTestId("timeline-live")).toHaveTextContent("● Live");
  });

  it("preserves selection, deep linking, and local metadata search", () => {
    render(
      <AgentConversationTimeline
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        selectedEventId="e-explore"
        selectedCategory="research"
        viewState={{
          view: "conversation_timeline",
          run: "run-2",
          agent: "launch-marketing",
          event: "e-explore",
          category: "research",
          from: "2026-01-01",
        }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("timeline-inspector")).toHaveTextContent("exploration");
    fireEvent.change(screen.getByLabelText("Search timeline metadata"), { target: { value: "e-comm" } });
    expect(screen.getByTestId("timeline-list")).toHaveTextContent("Agent communication recorded");
    expect(screen.getByTestId("timeline-list")).not.toHaveTextContent("Research activity recorded");
    expect(screen.queryByLabelText("Search timeline metadata")).not.toHaveAttribute("name", "search");
  });
});
