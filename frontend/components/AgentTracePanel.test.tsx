import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentTracePanel } from "./AgentTracePanel";
import type { AgentTraceResponse } from "@/lib/api";
import { mergeTraceTimeline, observatoryToTraceItem } from "@/lib/trace";
import type { ObservatoryEvent } from "@/lib/observatory";

const sample: AgentTraceResponse = {
  run_id: "run-1",
  agent_id: "launch-marketing",
  agent: {
    agent_id: "launch-marketing",
    role: "domain_expert",
    viewpoint: "growth",
    memory_scope: "team",
  },
  summary: {
    event_count: 2,
    memory_count: 3,
    evidence_count: 0,
    communications_sent: 0,
    communications_received: 0,
    conversation_turns: 0,
    proposals: 0,
    critiques: 0,
    model_calls: 0,
  },
  model_note: "Model telemetry not available for this agent in this run.",
  timeline: [
    {
      timestamp: "2026-08-30T10:42:01.000Z",
      type: "agent_started",
      category: "agent",
      stage: "explore",
      title: "Agent started",
      description: "Explore stage started.",
      source_event_id: "e1",
      source_kind: "agent_event",
      metadata: {},
    },
    {
      timestamp: "2026-08-30T10:42:01.000Z",
      type: "memory_retrieval",
      category: "memory",
      stage: "explore",
      title: "Memory retrieved",
      description: "3 relevant memories loaded from prior runs.",
      source_event_id: "e2",
      source_kind: "agent_event",
      metadata: {
        memory_count: 3,
        memory_ids: ["m1"],
        memory_types: ["finding"],
        memory_scopes: ["team"],
        source_types: ["exploration"],
      },
    },
  ],
  journey: {
    run_id: "run-1",
    query: "Should we launch?",
    stages: [{ id: "question", title: "Question", description: "Should we launch?", occurred: true, timestamp: null }],
  },
};

const startedLive: ObservatoryEvent = {
  id: "sse-1",
  agentId: "launch-marketing",
  agentEvent: "agent_started",
  role: "domain_expert",
  agentStage: "explore",
  category: "agent",
  message: "launch-marketing started exploration",
  timestamp: "2026-08-30T10:42:01.000Z",
  payload: { agent_event: "agent_started", agent_id: "launch-marketing" },
};

const conversationLive: ObservatoryEvent = {
  id: "sse-2",
  agentId: "launch-marketing",
  agentEvent: "conversation",
  role: "domain_expert",
  agentStage: "meeting",
  category: "conversation",
  message: "launch-marketing speaking",
  timestamp: "2026-08-30T10:42:06.000Z",
  payload: { round: 2, speaker_id: "launch-marketing" },
};

describe("AgentTracePanel", () => {
  it("renders the trace tab timeline and categories", async () => {
    const loadTrace = vi.fn().mockResolvedValue(sample);
    render(
      <AgentTracePanel runId="run-1" agentId="launch-marketing" role="domain_expert" loadTrace={loadTrace} />,
    );
    expect(screen.getByTestId("trace-loading")).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("agent-trace")).toBeTruthy());
    expect(screen.getByTestId("trace-timeline")).toHaveTextContent("Agent started");
    expect(screen.getByTestId("trace-timeline")).toHaveTextContent("Memory retrieved");
    expect(screen.getByTestId("trace-summary")).toHaveTextContent("Events");
    expect(screen.getAllByTestId("trace-event")[0]).toHaveTextContent("agent");
  });

  it("shows a loading state", () => {
    render(
      <AgentTracePanel
        runId="run-1"
        agentId="launch-marketing"
        loadTrace={() => new Promise(() => undefined)}
      />,
    );
    expect(screen.getByTestId("trace-loading")).toBeTruthy();
  });

  it("shows empty state", async () => {
    const empty: AgentTraceResponse = {
      ...sample,
      timeline: [],
      summary: { ...sample.summary, event_count: 0, memory_count: 0 },
    };
    render(
      <AgentTracePanel
        runId="run-1"
        agentId="launch-marketing"
        loadTrace={vi.fn().mockResolvedValue(empty)}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("trace-empty")).toHaveTextContent("Not available for this run."));
  });

  it("shows error state", async () => {
    render(
      <AgentTracePanel
        runId="run-1"
        agentId="launch-marketing"
        loadTrace={vi.fn().mockRejectedValue(new Error("nope"))}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("trace-error")).toHaveTextContent("Unable to load trace."));
  });

  it("filters events by category", async () => {
    const loadTrace = vi.fn().mockResolvedValue(sample);
    render(<AgentTracePanel runId="run-1" agentId="launch-marketing" loadTrace={loadTrace} />);
    await waitFor(() => expect(screen.getAllByTestId("trace-event").length).toBe(2));
    fireEvent.click(screen.getByRole("button", { name: "Memory" }));
    expect(screen.getAllByTestId("trace-event").length).toBe(1);
    expect(screen.getByTestId("trace-timeline")).toHaveTextContent("Memory retrieved");
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getAllByTestId("trace-event").length).toBe(2);
  });

  it("expands an event", async () => {
    const loadTrace = vi.fn().mockResolvedValue(sample);
    render(<AgentTracePanel runId="run-1" agentId="launch-marketing" loadTrace={loadTrace} />);
    await waitFor(() => expect(screen.getAllByTestId("trace-event").length).toBe(2));
    fireEvent.click(screen.getByText("Memory retrieved"));
    expect(screen.getByTestId("trace-details")).toHaveTextContent("m1");
    expect(screen.getByTestId("trace-details")).toHaveTextContent("not trusted evidence");
  });

  it("appends SSE events and does not duplicate matching persisted items", async () => {
    const loadTrace = vi.fn().mockResolvedValue(sample);
    const { rerender } = render(
      <AgentTracePanel
        runId="run-1"
        agentId="launch-marketing"
        loadTrace={loadTrace}
        liveEvents={[]}
      />,
    );
    await waitFor(() => expect(screen.getAllByTestId("trace-event").length).toBe(2));
    rerender(
      <AgentTracePanel
        runId="run-1"
        agentId="launch-marketing"
        loadTrace={loadTrace}
        liveEvents={[startedLive, conversationLive, conversationLive]}
      />,
    );
    await waitFor(() => expect(screen.getAllByTestId("trace-event").length).toBe(3));
    expect(screen.getByTestId("trace-timeline")).toHaveTextContent("Conversation");
    const started = screen.getAllByText("Agent started");
    expect(started.length).toBe(1);
  });
});

describe("trace merge helpers", () => {
  it("drops duplicate SSE items with the same source key", () => {
    const live = observatoryToTraceItem(conversationLive, "launch-marketing");
    expect(live).not.toBeNull();
    const merged = mergeTraceTimeline([], [live!, live!]);
    expect(merged.length).toBe(1);
  });
});
