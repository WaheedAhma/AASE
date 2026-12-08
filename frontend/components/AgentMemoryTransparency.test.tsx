import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentMemoryTransparency } from "./AgentMemoryTransparency";
import type { AgentMemoryTransparencyResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentMemoryTransparencyResponse>): AgentMemoryTransparencyResponse => ({
  note: "Agent memory shows persisted memory metadata for the selected agent on this run. It does not measure intelligence, reasoning quality, or memory quality.",
  memory_note: "Memory content is private; only observable metadata is shown.",
  communication_note: "Message content is private; observable routing metadata is shown.",
  event_note: "Only observable metadata is shown. Hidden reasoning and private content are excluded.",
  ownership_note: "Only memory records belonging to the selected agent and run are shown.",
  related_note: "Related observable event",
  empty_agents: "No recorded agents for this run.",
  empty_activity: "No recorded memory activity for this agent.",
  empty_retrieval: "No recorded memory retrieval for this agent.",
  empty_stored_no_retrieval: "Memory is stored, but no recorded retrieval events exist for this agent.",
  empty_retrieval_no_stored: "Memory retrieval telemetry is available, but stored memory records are not available for this run.",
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
      memory_scope: "team",
      memory_count: 2,
      memory_stored_count: 2,
      memory_used_count: 1,
      memory_retrieval_count: 1,
    },
    {
      agent_id: "launch-sales",
      role: "Sales Analyst",
      viewpoint: null,
      memory_scope: "team",
      memory_count: 0,
      memory_stored_count: 0,
      memory_used_count: null,
      memory_retrieval_count: 0,
    },
  ],
  selected_agent: {
    agent_id: "launch-marketing",
    role: "Marketing Analyst",
    viewpoint: "Customer acquisition",
    memory_scope: "team",
    memory_count: 2,
    memory_stored_count: 2,
    memory_used_count: 1,
    memory_retrieval_count: 1,
  },
  summary: {
    memory_stored_count: 2,
    memory_retrieval_count: 1,
    memory_used_count: 1,
    memory_scope: "team",
    memory_record_count: 2,
  },
  records: [
    {
      memory_id: "mem-1",
      agent_id: "launch-marketing",
      run_id: "run-2",
      project_id: "p1",
      timestamp: "2026-02-01T10:32:14.000Z",
      created_at: "2026-02-01T10:32:14.000Z",
      scope: "team",
      memory_type: "finding",
      source_type: "exploration",
      related_event_id: "e-explore",
      related_source_id: "e-explore",
      stored: true,
      used_count: null,
      retrieval_count: 1,
    },
  ],
  retrievals: [
    {
      event_id: "e-mem",
      timestamp: "2026-02-01T10:32:20.000Z",
      agent_id: "launch-marketing",
      memory_ids: ["mem-1"],
      retrieval_count: 1,
      stage: "explore",
      status: "recorded",
      source_kind: "agent_event",
      category: "Memory Retrieved",
    },
  ],
  timeline: [
    {
      timestamp: "2026-02-01T10:32:14.000Z",
      category: "Memory Stored",
      event_id: null,
      memory_ids: ["mem-1"],
      stage: null,
      status: "recorded",
      memory_id: "mem-1",
    },
    {
      timestamp: "2026-02-01T10:32:20.000Z",
      category: "Memory Retrieved",
      event_id: "e-mem",
      memory_ids: ["mem-1"],
      stage: "explore",
      status: "recorded",
      memory_id: "mem-1",
    },
  ],
  research_relationships: [
    {
      research_event_id: "e-explore",
      source_id: "e-explore",
      timestamp: "2026-02-01T10:32:14.000Z",
      evidence_reference_count: null,
      memory_id: "mem-1",
      note: "Related observable event",
    },
  ],
  communication_relationships: [
    {
      communication_id: "msg-1",
      timestamp: "2026-02-01T10:32:16.000Z",
      sender_agent_id: "launch-marketing",
      receiver_agent_id: "orchestrator",
      communication_type: "proposal",
      related_event_id: "e-explore",
      note: "Related observable event",
    },
  ],
  selected_memory: null,
  selected_event: null,
  related_links: [{ label: "View Agent Profile", href: "/workspace/p1/runs/run-2/agents/profile?agent=launch-marketing" }],
  live: false,
  empty_state: null,
  limit: 200,
  offset: 0,
  total: 1,
  ...overrides,
});

const handlers = {
  onSelectAgent: vi.fn(),
  onSelectMemory: vi.fn(),
  onSelectEvent: vi.fn(),
  onRetry: vi.fn(),
};

describe("AgentMemoryTransparency", () => {
  it("shows loading, error, and empty states", () => {
    const { rerender } = render(
      <AgentMemoryTransparency projectId="p1" runId="run-2" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("memory-loading")).toHaveTextContent("Loading agent memory");
    rerender(<AgentMemoryTransparency projectId="p1" runId="run-2" data={null} error="memory not found" {...handlers} />);
    expect(screen.getByTestId("memory-error")).toHaveTextContent("Memory not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(handlers.onRetry).toHaveBeenCalled();
    rerender(<AgentMemoryTransparency projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("memory-empty")).toHaveTextContent("No recorded memory activity for this agent.");
  });

  it("renders selector, records, inspector, relationships, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onAgent = vi.fn();
    const onMemory = vi.fn();
    const onEvent = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentMemoryTransparency
        projectId="p1"
        runId="run-2"
        data={payload({
          selected_memory: payload().records[0],
        })}
        selectedAgentId="launch-marketing"
        selectedMemoryId="mem-1"
        selectedEventId="e-mem"
        viewState={{ view: "memory", run: "run-2", agent: "launch-marketing", memory: "mem-1", event: "e-mem" }}
        onSelectAgent={onAgent}
        onSelectMemory={onMemory}
        onSelectEvent={onEvent}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("memory-agents")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("memory-agents")).toHaveTextContent("2 memories");
    expect(screen.getByTestId("memory-summary")).toHaveTextContent("2");
    expect(screen.getByTestId("memory-records")).toHaveTextContent("mem-1");
    expect(screen.getByTestId("memory-inspector")).toHaveTextContent("mem-1");
    expect(screen.getByTestId("memory-inspector")).toHaveTextContent("Memory content is private");
    expect(screen.getByTestId("memory-timeline")).toHaveTextContent("Memory Stored");
    expect(screen.getByTestId("memory-timeline")).toHaveTextContent("Memory Retrieved");
    expect(screen.getByTestId("memory-research")).toHaveTextContent("Related observable event");
    expect(screen.getByTestId("memory-communications")).toHaveTextContent("launch-marketing → orchestrator");
    expect(screen.getByTestId("memory-ownership")).toHaveTextContent("Only memory records belonging to the selected agent and run are shown.");
    expect(screen.getByTestId("memory-breadcrumbs")).toHaveTextContent("Memory");
    fireEvent.click(within(screen.getByTestId("memory-agents")).getByRole("button", { name: /launch-sales/ }));
    expect(onAgent).toHaveBeenCalledWith("launch-sales");
    fireEvent.click(screen.getByRole("button", { name: "mem-1" }));
    expect(onMemory).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Memory Retrieved/ }));
    expect(onEvent).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("memory-share-status")).toHaveTextContent("View link copied"));
    expect(screen.queryByText(/intelligence score/i)).toBeNull();
    expect(screen.queryByText(/best memory/i)).toBeNull();
    expect(screen.queryByText("secret-memory-body")).toBeNull();
    expect(screen.getByTestId("memory-live")).toHaveTextContent("Run completed");
  });

  it("shows null vs zero, live, connection, and clipboard failure", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("no")) },
    });
    const empty = payload({
      live: true,
      selected_memory: null,
      summary: {
        memory_stored_count: 0,
        memory_retrieval_count: 0,
        memory_used_count: null,
        memory_scope: null,
        memory_record_count: 0,
      },
      records: [],
      retrievals: [],
      timeline: [],
      research_relationships: [],
      communication_relationships: [],
      selected_agent: payload().agents[1],
      empty_state: "No recorded memory activity for this agent.",
    });
    const restored = payload({ live: true });
    restored.run = { ...restored.run, terminal: false, live: true, state: "EXPLORING" };
    const { rerender } = render(
      <AgentMemoryTransparency
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-sales"
        connection="interrupted"
        viewState={{ view: "memory", run: "run-2", agent: "launch-sales" }}
        {...handlers}
        onResetView={vi.fn()}
        onClearSelection={vi.fn()}
      />,
    );
    expect(screen.getByTestId("memory-agents")).toHaveTextContent("0 memories");
    expect(screen.getByTestId("memory-summary")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("memory-summary")).toHaveTextContent("0");
    expect(screen.getByTestId("memory-records")).toHaveTextContent("No recorded memory activity for this agent.");
    expect(screen.getByTestId("memory-live")).toHaveTextContent("Connection interrupted");
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("memory-share-status")).toHaveTextContent("Unable to copy view link"));
    expect((screen.getByTestId("memory-manual-url") as HTMLTextAreaElement).value).toContain("/agents/memory");
    rerender(<AgentMemoryTransparency projectId="p1" runId="run-2" data={restored} selectedAgentId="launch-marketing" connection="restored" {...handlers} />);
    expect(screen.getByTestId("memory-live")).toHaveTextContent("Live updates restored");
    rerender(<AgentMemoryTransparency projectId="p1" runId="run-2" data={restored} selectedAgentId="launch-marketing" connection="live" {...handlers} />);
    expect(screen.getByTestId("memory-live")).toHaveTextContent("● Live");
  });

  it("deep-links selected memory without ranking language", () => {
    render(
      <AgentMemoryTransparency
        projectId="p1"
        runId="run-2"
        data={payload({ selected_memory: payload().records[0] })}
        selectedAgentId="launch-marketing"
        selectedMemoryId="mem-1"
        viewState={{ view: "memory", run: "run-2", agent: "launch-marketing", memory: "mem-1", from: "2026-01-01" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("memory-inspector")).toHaveTextContent("finding");
    expect(screen.queryByText("Memory says")).toBeNull();
    expect(screen.queryByText("Memory contains")).toBeNull();
    expect(screen.queryByText("best memory")).toBeNull();
  });
});
