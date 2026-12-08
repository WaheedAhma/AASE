import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentTransparency } from "./AgentTransparency";
import { api, type AgentTransparencyResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentTransparencyResponse>): AgentTransparencyResponse => ({
  note: "Agent transparency shows recorded activity, memory, communication, and contribution for this run. It does not measure intelligence, reasoning quality, or agent value.",
  prompt_note: "System instructions are configured but private.",
  event_note: "Only observable metadata is shown. Hidden reasoning and private content are excluded.",
  contribution_note: "Contribution reflects recorded activity using the existing project formula.",
  impact_note: "Impact reflects recorded evidence and persisted proposal relationships.",
  comparison_note: "Agent comparison is an observational aggregation of persisted run data. It is not a ranking or intelligence evaluation.",
  project_id: "p1",
  run: {
    run_id: "run-2",
    project_id: "p1",
    state: "SYNTHESIZING",
    question: "Should we launch?",
    started_at: "2026-02-01T00:00:00.000Z",
    live: false,
    terminal: true,
  },
  user_input: {
    question: "Should we launch?",
    documents: [{ id: "d1", filename: "brief.pdf", document_type: "application/pdf", source_class: "uploaded_document", created_at: "2026-02-01T00:00:00.000Z" }],
  },
  agents: [
    {
      agent_id: "launch-marketing",
      role: "Marketing",
      viewpoint: "growth",
      activity_count: 12,
      status: "completed",
    },
  ],
  selected: null,
  selected_event: null,
  comparison: [
    {
      agent_id: "launch-marketing",
      role: "Marketing",
      activity_count: 12,
      communications: 5,
      memory_used: 4,
      model_calls: 8,
      execution_count: 2,
      contribution_units: 24,
      contribution_percentage: 24,
      decision_influence: false,
    },
  ],
  communication_graph: {
    nodes: [{ agent_id: "launch-marketing" }, { agent_id: "launch-research" }],
    edges: [{ from: "launch-marketing", to: "launch-research", count: 1 }],
  },
  communications: [],
  related_links: [
    { label: "Replay", href: "/workspace/p1/runs/run-2/agents/replay?agent=launch-marketing" },
    { label: "Investigation", href: "/workspace/p1/observability/investigation?run=run-2" },
  ],
  live: false,
  ...overrides,
});

const selected = (): AgentTransparencyResponse => {
  const base = payload();
  return {
    ...base,
    selected: {
      identity: {
        agent_id: "launch-marketing",
        role: "Marketing Analyst",
        viewpoint: "Customer acquisition and market positioning",
        memory_scope: "team",
        run_id: "run-2",
        status: "completed",
        started_at: "2026-02-01T10:32:10.000Z",
      },
      configuration: {
        role: "Marketing Analyst",
        viewpoint: "Customer acquisition and market positioning",
        responsibilities: "Marketing research and market analysis",
        expertise: ["market"],
        prompt_status: "Configured",
        prompt_note: "System instructions are configured but private.",
      },
      memory: {
        stored: 7,
        used: 4,
        memory_scope: "marketing",
        records: [{ memory_id: "123", kind: "stored", timestamp: "2026-02-01T10:32:15.000Z", memory_scope: "marketing" }],
        retrievals: [{ memory_id: "87", kind: "retrieved", timestamp: "2026-02-01T10:32:16.000Z" }],
      },
      collected: [
        {
          title: "Exploration #1",
          source: "Web research",
          source_identifier: null,
          evidence_reference_count: 4,
          evidence_references: ["e1"],
          status: "recorded",
          timestamp: "2026-02-01T10:32:20.000Z",
          event_id: "ex1",
          related_candidate_id: null,
        },
      ],
      performance: {
        model_calls: 8,
        model_tokens: 40,
        model_latency: 9,
        execution_count: 2,
        execution_duration: 20,
      },
      contribution: { units: 24, percentage: 24 },
      impact: {
        proposals: 1,
        linked_candidates: 1,
        decision_influence: false,
        findings: 1,
        evidence_refs: 4,
      },
      communications: {
        sent: 5,
        received: 0,
        items: [
          {
            event_id: "c1",
            communication_id: "msg-1",
            sender_agent_id: "launch-marketing",
            receiver: "launch-research",
            timestamp: "2026-02-01T10:32:41.000Z",
            message_type: "note",
            status: "recorded",
            related_event_id: "c1",
          },
        ],
      },
      activity_count: 12,
      timeline: [
        {
          event_id: "e1",
          timestamp: "2026-02-01T10:32:10.000Z",
          category: "agent",
          title: "Agent started",
          stage: "explore",
          status: "active",
          type: "agent_started",
        },
      ],
    },
    selected_event: null,
  };
};

const handlers = {
  onSelectAgent: () => undefined,
  onSelectEvent: () => undefined,
  onRetry: () => undefined,
};

describe("AgentTransparency", () => {
  it("renders loading and error", () => {
    const { rerender } = render(
      <AgentTransparency projectId="p1" runId="run-2" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("transparency-loading")).toBeTruthy();
    const onRetry = vi.fn();
    rerender(
      <AgentTransparency projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} onRetry={onRetry} />,
    );
    expect(screen.getByTestId("transparency-error")).toHaveTextContent("Agent not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("exposes reset and clear selection actions", () => {
    const onResetView = vi.fn();
    const onClearSelection = vi.fn();
    render(
      <AgentTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        {...handlers}
        onResetView={onResetView}
        onClearSelection={onClearSelection}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onResetView).toHaveBeenCalled();
    expect(onClearSelection).toHaveBeenCalled();
  });

  it("renders list, identity, memory, collected, comms, graph, comparison, and related links", () => {
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const { rerender } = render(
      <AgentTransparency
        projectId="p1"
        runId="run-2"
        data={payload({ agents: [], comparison: [], communication_graph: { nodes: [], edges: [] } })}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("transparency-empty")).toBeTruthy();
    expect(screen.getByText("No recorded agent-to-agent communication.")).toBeTruthy();
    rerender(
      <AgentTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("transparency-run")).toHaveTextContent("Should we launch?");
    expect(screen.getByTestId("transparency-documents")).toHaveTextContent("brief.pdf");
    fireEvent.click(screen.getByRole("button", { name: /launch-marketing/ }));
    expect(onAgent).toHaveBeenCalledWith("launch-marketing");
    expect(screen.getByRole("link", { name: "View Profile" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/profile?agent=launch-marketing",
    );
    expect(screen.getByRole("link", { name: "View Activity" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/activity?agent=launch-marketing",
    );
    rerender(
      <AgentTransparency
        projectId="p1"
        runId="run-2"
        data={selected()}
        selectedAgentId="launch-marketing"
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("transparency-identity")).toHaveTextContent("Marketing Analyst");
    expect(screen.getByTestId("transparency-identity")).toHaveTextContent("Customer acquisition");
    expect(screen.getByTestId("transparency-config")).toHaveTextContent("Configured");
    expect(screen.getByTestId("transparency-private-prompt")).toHaveTextContent("private");
    expect(screen.getByTestId("transparency-collected")).toHaveTextContent("Web research");
    expect(screen.getByTestId("transparency-memory")).toHaveTextContent("Stored memory #123");
    expect(screen.getByTestId("transparency-memory")).toHaveTextContent("Retrieved memory #87");
    expect(screen.getByTestId("transparency-comms")).toHaveTextContent("launch-research");
    expect(screen.getByTestId("transparency-graph")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("transparency-comparison")).toHaveTextContent("not a ranking");
    expect(screen.getByRole("link", { name: "Replay" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Agent started/ }));
    expect(onEvent).toHaveBeenCalledWith("e1");
    expect(screen.queryByText(/best agent/i)).toBeNull();
    expect(screen.queryByText(/intelligence score/i)).toBeNull();
  });

  it("renders null vs zero, live, interruption, restoration, and event inspector", () => {
    const liveSelected = selected();
    liveSelected.live = true;
    liveSelected.run = { ...liveSelected.run, live: true, terminal: false, state: "EXPLORING" };
    liveSelected.selected = {
      ...liveSelected.selected!,
      contribution: { units: 0, percentage: null },
      performance: {
        model_calls: 0,
        model_tokens: null,
        model_latency: null,
        execution_count: null,
        execution_duration: null,
      },
    };
    liveSelected.selected_event = liveSelected.selected!.timeline[0];
    const { rerender } = render(
      <AgentTransparency
        projectId="p1"
        runId="run-2"
        data={liveSelected}
        selectedAgentId="launch-marketing"
        selectedEventId="e1"
        connection="live"
        {...handlers}
      />,
    );
    expect(screen.getByTestId("transparency-live")).toHaveTextContent("● Live");
    expect(screen.getByTestId("transparency-metrics")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("transparency-metrics")).toHaveTextContent("0");
    expect(screen.getByTestId("transparency-event")).toHaveTextContent("Only observable metadata is shown");
    rerender(
      <AgentTransparency
        projectId="p1"
        runId="run-2"
        data={liveSelected}
        selectedAgentId="launch-marketing"
        selectedEventId="e1"
        connection="interrupted"
        {...handlers}
      />,
    );
    expect(screen.getByTestId("transparency-live")).toHaveTextContent("Connection interrupted");
    expect(screen.getByTestId("transparency-event")).toHaveTextContent("e1");
    rerender(
      <AgentTransparency
        projectId="p1"
        runId="run-2"
        data={liveSelected}
        selectedAgentId="launch-marketing"
        selectedEventId="e1"
        connection="restored"
        {...handlers}
      />,
    );
    expect(screen.getByTestId("transparency-live")).toHaveTextContent("Live updates restored");
    rerender(
      <AgentTransparency projectId="p1" runId="run-2" data={payload()} connection="closed" {...handlers} />,
    );
    expect(screen.getByTestId("transparency-live")).toHaveTextContent("Run completed");
  });

  it("submits a question through the existing run API", async () => {
    const onStarted = vi.fn();
    const spy = vi.spyOn(api, "createRun").mockResolvedValue({
      id: "new-run",
      project_id: "p1",
      state: "CREATED",
      state_version: 0,
      query: "Hello",
      mode: "combined",
      profile: "standard",
      running_spend_usd: 0,
      estimated_cost_usd: null,
      cancel_reason: null,
      lease_owner: null,
      created_at: "",
      updated_at: "",
    });
    render(
      <AgentTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        onStarted={onStarted}
        {...handlers}
      />,
    );
    fireEvent.change(screen.getByLabelText("Ask something"), { target: { value: "Hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(onStarted).toHaveBeenCalledWith("new-run");
    spy.mockRestore();
  });
});
