import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentReplayPanel } from "./AgentReplayPanel";
import type { AgentReplayItem, AgentReplayResponse } from "@/lib/api";
import { mergeReplayTimeline, observatoryToReplayItem } from "@/lib/replay";
import type { ObservatoryEvent } from "@/lib/observatory";

const item = (overrides?: Partial<AgentReplayItem>): AgentReplayItem => ({
  event_id: "e1",
  timestamp: "2026-08-30T10:41:12.000Z",
  type: "agent_started",
  stage: "explore",
  title: "Agent started",
  message: "Explore stage started.",
  status: "active",
  source: "agent_event",
  category: "agent",
  metadata: {},
  ...overrides,
});

const replay = (overrides?: Partial<AgentReplayResponse>): AgentReplayResponse => ({
  run_id: "run-1",
  agent_id: "launch-marketing",
  role: "domain_expert",
  viewpoint: "growth",
  memory_scope: "team",
  run_state: "SYNTHESIZING",
  note: "This timeline shows recorded activity for this agent.",
  timeline: [
    item(),
    item({
      event_id: "e2",
      timestamp: "2026-08-30T10:41:13.000Z",
      type: "memory_retrieval",
      title: "Memory retrieved",
      message: "3 relevant memories loaded from prior runs.",
      status: null,
      category: "memory",
      metadata: { memory_count: 3, memory_ids: ["m1"] },
    }),
    item({
      event_id: "e3",
      timestamp: "2026-08-30T10:41:15.000Z",
      type: "exploration",
      title: "Exploration",
      message: "4 findings · 6 evidence refs",
      status: null,
      category: "evidence",
      metadata: { finding_count: 4, evidence_ref_count: 6 },
    }),
    item({
      event_id: "e4",
      timestamp: "2026-08-30T10:41:17.000Z",
      type: "communication_sent",
      title: "Communication sent",
      message: "Sent proposal to launch-orchestrator.",
      category: "communication",
      metadata: { sender_agent_id: "launch-marketing", receiver: "launch-orchestrator" },
    }),
    item({
      event_id: "e5",
      timestamp: "2026-08-30T10:42:01.000Z",
      type: "execution",
      title: "Execution",
      message: "explore execution ok.",
      status: "ok",
      category: "execution",
      metadata: { duration_ms: 1820, status: "ok" },
    }),
    item({
      event_id: "e6",
      timestamp: "2026-08-30T10:42:04.000Z",
      type: "agent_completed",
      title: "Agent completed",
      message: "Explore stage completed successfully.",
      status: "completed",
    }),
    item({
      event_id: "e7",
      timestamp: "2026-08-30T10:42:05.000Z",
      type: "model_call",
      title: "Model call",
      message: "Attributed model call (micro).",
      status: null,
      category: "model",
      source: "model_call",
      metadata: { input_tokens: 10, output_tokens: 4, latency_ms: 50 },
    }),
  ],
  summary: {
    total_events: 7,
    first_event_at: "2026-08-30T10:41:12.000Z",
    last_event_at: "2026-08-30T10:42:05.000Z",
    exploration_events: 1,
    conversation_events: 0,
    communication_events: 1,
    memory_retrieval_events: 1,
    execution_events: 1,
    model_calls: 1,
    proposal_events: 0,
    critique_events: 0,
  },
  journey: [
    { id: "explore", title: "Explore", occurred: true, timestamp: "2026-08-30T10:41:12.000Z" },
    { id: "meeting", title: "Meeting", occurred: false, timestamp: null },
    { id: "decision", title: "Decision", occurred: false, timestamp: null },
    { id: "synthesis", title: "Synthesis", occurred: true, timestamp: null },
  ],
  filtered_count: 7,
  limit: 200,
  offset: 0,
  ...overrides,
});

describe("AgentReplayPanel", () => {
  it("renders timeline, header, journey, and cards", async () => {
    const loadReplay = vi.fn().mockResolvedValue(replay());
    render(
      <AgentReplayPanel
        runId="run-1"
        agentId="launch-marketing"
        projectId="p1"
        loadReplay={loadReplay}
        communicationsHref="/workspace/p1/runs/run-1/agents/communications"
        runState="SYNTHESIZING"
      />,
    );
    await waitFor(() => expect(screen.getByTestId("replay-timeline")).toBeTruthy());
    expect(screen.getByTestId("replay-header")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("replay-header")).toHaveTextContent("domain_expert");
    expect(screen.getByTestId("replay-journey")).toHaveTextContent("✓ Explore");
    expect(screen.getByTestId("replay-journey")).toHaveTextContent("— Meeting");
    expect(screen.getByTestId("replay-event-agent_started")).toHaveTextContent("Agent started");
    expect(screen.getByTestId("replay-memory")).toHaveTextContent("3 memories loaded");
    expect(screen.getByTestId("replay-communication")).toHaveTextContent("launch-marketing → launch-orchestrator");
    expect(screen.getByTestId("replay-execution")).toHaveTextContent("1.82s");
    expect(screen.getByTestId("replay-model")).toHaveTextContent("10");
    expect(screen.getByTestId("replay-terminal")).toHaveTextContent("Run completed");
    expect(screen.getByTestId("agent-replay").className).not.toMatch(/overflow-x-scroll/);
    const types = screen.getAllByTestId(/replay-event-/).map((node) => node.getAttribute("data-testid"));
    expect(types[0]).toBe("replay-event-agent_started");
    expect(types.at(-1)).toBe("replay-event-model_call");
  });

  it("handles loading, empty, error, null, and filters", async () => {
    const emptyLoad = vi.fn().mockResolvedValue(
      replay({
        timeline: [],
        summary: {
          total_events: 0,
          first_event_at: null,
          last_event_at: null,
          exploration_events: 0,
          conversation_events: 0,
          communication_events: 0,
          memory_retrieval_events: 0,
          execution_events: 0,
          model_calls: 0,
          proposal_events: 0,
          critique_events: 0,
        },
      }),
    );
    const first = render(
      <AgentReplayPanel runId="run-1" agentId="launch-marketing" loadReplay={emptyLoad} />,
    );
    expect(screen.getByTestId("replay-loading")).toHaveTextContent("Loading replay");
    await waitFor(() => expect(screen.getByTestId("replay-empty")).toBeTruthy());
    expect(screen.getByTestId("replay-empty")).toHaveTextContent(
      "No observable events were recorded for this agent in this run.",
    );
    expect(screen.getByTestId("replay-header")).toHaveTextContent("Not available");
    first.unmount();
    const failing = vi.fn().mockRejectedValue(new Error("nope"));
    const second = render(
      <AgentReplayPanel runId="run-1" agentId="launch-marketing" loadReplay={failing} />,
    );
    await waitFor(() => expect(screen.getByTestId("replay-error")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(failing.mock.calls.length).toBeGreaterThan(1);
    second.unmount();
    const loaded = vi.fn().mockResolvedValue(replay());
    render(
      <AgentReplayPanel
        runId="run-1"
        agentId="launch-marketing"
        loadReplay={loaded}
        runState="EXPLORING"
      />,
    );
    await waitFor(() => expect(screen.getByTestId("replay-timeline")).toBeTruthy());
    expect(screen.getByTestId("replay-live")).toHaveTextContent("● Live");
    fireEvent.change(screen.getByLabelText("Filter replay by event type"), {
      target: { value: "execution" },
    });
    expect(screen.getByTestId("replay-event-execution")).toBeTruthy();
    expect(screen.queryByTestId("replay-event-agent_started")).toBeNull();
    fireEvent.change(screen.getByLabelText("Filter replay by stage"), { target: { value: "explore" } });
    fireEvent.change(screen.getByLabelText("Search replay"), { target: { value: "Execution" } });
    expect(screen.getByTestId("replay-event-execution")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Chronological" }));
    expect(screen.getByRole("button", { name: "Reverse chronological" })).toBeTruthy();
  });

  it("appends live SSE events and deduplicates them", async () => {
    const loadReplay = vi.fn().mockResolvedValue(replay({ timeline: [item()] }));
    const startedLive: ObservatoryEvent = {
      id: "e1",
      agentId: "launch-marketing",
      agentEvent: "agent_started",
      role: "domain_expert",
      agentStage: "explore",
      category: "agent",
      message: "launch-marketing started exploration",
      timestamp: "2026-08-30T10:41:12.000Z",
      payload: { agent_event: "agent_started", agent_id: "launch-marketing" },
    };
    const conversationLive: ObservatoryEvent = {
      id: "sse-2",
      agentId: "launch-marketing",
      agentEvent: "conversation",
      role: "domain_expert",
      agentStage: "meeting",
      category: "conversation",
      message: "spoke",
      timestamp: "2026-08-30T10:41:20.000Z",
      payload: { agent_event: "conversation", round: 1 },
    };
    render(
      <AgentReplayPanel
        runId="run-1"
        agentId="launch-marketing"
        loadReplay={loadReplay}
        liveEvents={[startedLive, conversationLive]}
        liveTick={2}
        runState="EXPLORING"
        connection="restored"
      />,
    );
    await waitFor(() => expect(screen.getByTestId("replay-event-conversation")).toBeTruthy());
    expect(screen.getAllByTestId("replay-event-agent_started").length).toBe(1);
    expect(screen.getByTestId("replay-connection")).toHaveTextContent("Live updates restored");
    const merged = mergeReplayTimeline(
      [item()],
      [observatoryToReplayItem(startedLive, "launch-marketing")!, observatoryToReplayItem(conversationLive, "launch-marketing")!],
    );
    expect(merged.filter((row) => row.type === "agent_started").length).toBe(1);
    expect(merged.some((row) => row.type === "conversation")).toBe(true);
  });

  it("selects events, inspects them, and navigates previous/next", async () => {
    const onEventIdChange = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
    const loadReplay = vi.fn().mockResolvedValue(replay());
    render(
      <AgentReplayPanel
        runId="run-1"
        agentId="launch-marketing"
        loadReplay={loadReplay}
        initialEventId="missing-id"
        onEventIdChange={onEventIdChange}
        evidenceHref="/workspace/p1/runs/run-1/evidence"
      />,
    );
    await waitFor(() => expect(screen.getByTestId("replay-timeline")).toBeTruthy());
    expect(screen.queryByTestId("replay-inspector")).toBeNull();
    fireEvent.click(screen.getByText("● Agent started"));
    expect(screen.getByTestId("replay-inspector")).toHaveTextContent("Event Inspector");
    expect(screen.getByTestId("replay-inspector")).toHaveTextContent("agent_started");
    expect(screen.getByTestId("replay-safe-details")).toHaveTextContent("Event: agent_started");
    expect(onEventIdChange).toHaveBeenCalledWith("e1");
    expect(screen.getByTestId("replay-event-agent_started").getAttribute("data-selected")).toBe("true");
    expect(screen.getByRole("button", { name: "Previous event" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next event" }));
    expect(onEventIdChange).toHaveBeenCalledWith("e2");
    expect(screen.getByTestId("replay-inspector")).toHaveTextContent("memory_retrieval");
    fireEvent.click(screen.getByRole("button", { name: "Previous event" }));
    expect(onEventIdChange).toHaveBeenCalledWith("e1");
    fireEvent.click(screen.getByText("◆ Exploration"));
    expect(screen.getByTestId("replay-inspector-links")).toHaveTextContent("Evidence");
    const last = screen.getByText("• Model call");
    fireEvent.click(last);
    expect(screen.getByRole("button", { name: "Next event" })).toBeDisabled();
  });

  it("filters by category, jumps to stages, and deep-links events", async () => {
    const onEventIdChange = vi.fn();
    const loadReplay = vi.fn().mockResolvedValue(
      replay({
        timeline: [
          ...replay().timeline,
          item({
            event_id: "e8",
            timestamp: "2026-08-30T10:41:18.000Z",
            type: "conversation",
            stage: "meeting",
            title: "Conversation",
            message: "Agent spoke in the meeting.",
            category: "conversation",
            metadata: { round: 1 },
          }),
          item({
            event_id: "e9",
            timestamp: "2026-08-30T10:41:19.000Z",
            type: "proposal",
            stage: "decision",
            title: "Proposal",
            message: "Agent submitted a proposal.",
            category: "decision",
            metadata: { candidate_ids: ["cand-1"], family: "controlled_beta" },
          }),
        ],
      }),
    );
    const { rerender } = render(
      <AgentReplayPanel
        runId="run-1"
        agentId="launch-marketing"
        loadReplay={loadReplay}
        initialEventId="e5"
        onEventIdChange={onEventIdChange}
        candidatesHref="/workspace/p1/runs/run-1/candidates"
      />,
    );
    await waitFor(() => expect(screen.getByTestId("replay-inspector")).toHaveTextContent("execution"));
    expect(screen.getByTestId("replay-counts")).toHaveTextContent("Observed Events:");
    fireEvent.click(screen.getByRole("button", { name: "Category Lifecycle" }));
    expect(screen.getByTestId("replay-event-agent_started")).toBeTruthy();
    expect(screen.queryByTestId("replay-event-execution")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Category All" }));
    fireEvent.click(screen.getByRole("button", { name: "Category Memory" }));
    expect(screen.getByTestId("replay-event-memory_retrieval")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Category All" }));
    fireEvent.click(screen.getByRole("button", { name: "Category Communication" }));
    expect(screen.getByTestId("replay-event-communication_sent")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Category Conversation" }));
    expect(screen.getByTestId("replay-event-conversation")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Category Research" }));
    expect(screen.getByTestId("replay-event-exploration")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Category Decision" }));
    expect(screen.getByTestId("replay-event-proposal")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Category Execution" }));
    expect(screen.getByTestId("replay-event-execution")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Category Model" }));
    expect(screen.getByTestId("replay-event-model_call")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Category All" }));
    fireEvent.click(screen.getByRole("button", { name: "Jump to explore" }));
    expect(onEventIdChange).toHaveBeenCalledWith("e1");
    fireEvent.click(screen.getByRole("button", { name: "Jump to meeting" }));
    expect(onEventIdChange).toHaveBeenCalledWith("e8");
    fireEvent.click(screen.getByRole("button", { name: "Jump to decision" }));
    expect(onEventIdChange).toHaveBeenCalledWith("e9");
    expect(screen.getByRole("button", { name: "Jump to synthesis" })).toBeDisabled();
    rerender(
      <AgentReplayPanel
        runId="run-1"
        agentId="launch-marketing"
        loadReplay={loadReplay}
        initialEventId="not-real"
        onEventIdChange={onEventIdChange}
      />,
    );
    await waitFor(() => expect(screen.queryByTestId("replay-inspector")).toBeNull());
  });

  it("preserves selection, shows new events, and hides unsafe inspector fields", async () => {
    const started = item();
    const loadReplay = vi.fn().mockResolvedValue(
      replay({
        timeline: [
          item({
            metadata: {
              prompt: "secret-prompt",
              chain_of_thought: "think-step",
              api_key: "sk-aaaaaaaaaaaaaaaaaaaaaaaa",
              formatted: "memory-body",
              findings: [{ claim: "hidden" }],
              chunks: [{ text: "pdf-bytes" }],
            },
          }),
        ],
      }),
    );
    const conversationLive: ObservatoryEvent = {
      id: "sse-2",
      agentId: "launch-marketing",
      agentEvent: "conversation",
      role: "domain_expert",
      agentStage: "meeting",
      category: "conversation",
      message: "spoke",
      timestamp: "2026-08-30T10:41:20.000Z",
      payload: { agent_event: "conversation", round: 1 },
    };
    const { rerender } = render(
      <AgentReplayPanel
        runId="run-1"
        agentId="launch-marketing"
        loadReplay={loadReplay}
        liveEvents={[]}
        runState="EXPLORING"
      />,
    );
    await waitFor(() => expect(screen.getByTestId("replay-timeline")).toBeTruthy());
    fireEvent.click(screen.getByText("● Agent started"));
    expect(screen.getByTestId("replay-inspector")).not.toHaveTextContent("secret-prompt");
    expect(screen.getByTestId("replay-inspector")).not.toHaveTextContent("think-step");
    expect(screen.getByTestId("replay-inspector")).not.toHaveTextContent("sk-");
    expect(screen.getByTestId("replay-inspector")).not.toHaveTextContent("memory-body");
    expect(screen.getByTestId("replay-inspector")).not.toHaveTextContent("pdf-bytes");
    expect(screen.getByTestId("replay-inspector")).not.toHaveTextContent("hidden");
    rerender(
      <AgentReplayPanel
        runId="run-1"
        agentId="launch-marketing"
        loadReplay={loadReplay}
        liveEvents={[conversationLive]}
        liveTick={1}
        runState="EXPLORING"
      />,
    );
    await waitFor(() => expect(screen.getByTestId("replay-new-events")).toHaveTextContent("1 new events"));
    expect(screen.getByTestId("replay-event-agent_started").getAttribute("data-selected")).toBe("true");
    fireEvent.click(screen.getByTestId("replay-new-events"));
    expect(screen.getByTestId("replay-event-conversation").getAttribute("data-selected")).toBe("true");
    expect(started.event_id).toBe("e1");
  });
});
