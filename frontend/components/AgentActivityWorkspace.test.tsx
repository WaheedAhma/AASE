import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentActivityWorkspace } from "./AgentActivityWorkspace";
import type { AgentActivityWorkspaceResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentActivityWorkspaceResponse>): AgentActivityWorkspaceResponse => ({
  note: "Agent activity shows recorded identity, collaboration, memory metadata, and contribution for this run. It does not measure intelligence, reasoning quality, or agent value.",
  prompt_note: "System instructions are configured but private.",
  event_note: "Only observable metadata is shown. Hidden reasoning and private content are excluded.",
  memory_note: "Memory content is private; only observable metadata is shown.",
  communication_note: "Message content is private; observable routing metadata is shown.",
  contribution_note: "Contribution reflects recorded activity using the existing project formula.",
  impact_note: "Impact reflects recorded evidence and persisted proposal relationships.",
  empty_activity: "No recorded activity for this agent.",
  empty_graph: "No recorded agent-to-agent communication.",
  empty_agents: "No participating agents recorded for this run.",
  empty_memory: "No recorded memory activity for this agent.",
  empty_research: "No recorded research activity for this agent.",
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
      activity_count: 12,
      communication_count: 5,
      exploration_count: 2,
      proposal_count: 1,
      critique_count: 0,
      execution_count: 2,
      memory_stored: 7,
      memory_used: 4,
      model_calls: 8,
      contribution_units: 24,
      contribution_percentage: 24,
      decision_influence: false,
      decision_influence_count: null,
      current_activity: {
        event_id: "e1",
        event_type: "exploration",
        category: "research",
        stage: "explore",
        timestamp: "2026-02-01T10:32:10.000Z",
        status: "recorded",
        title: "Exploration",
        source_kind: "agent_event",
        source_event_id: "e1",
      },
    },
  ],
  selected: {
    identity: {
      project_id: "p1",
      run_id: "run-2",
      agent_id: "launch-marketing",
      role: "Marketing Analyst",
      viewpoint: "Customer acquisition",
      responsibilities: "Marketing research",
      status: "completed",
      memory_scope: "team",
    },
    configuration: {
      model: "standard",
      provider: null,
      model_identifier: "aase-standard",
      temperature: null,
      memory_scope: "team",
      capabilities: ["context_pack"],
      configuration_status: "Configured",
      prompt_status: "Configured",
      prompt_note: "System instructions are configured but private.",
    },
    current_activity: {
      event_id: "e1",
      event_type: "exploration",
      category: "research",
      stage: "explore",
      timestamp: "2026-02-01T10:32:10.000Z",
      status: "recorded",
      title: "Exploration",
      source_kind: "agent_event",
      source_event_id: "e1",
    },
    empty_activity: null,
    timeline: [
      {
        event_id: "e1",
        event_type: "exploration",
        category: "research",
        stage: "explore",
        timestamp: "2026-02-01T10:32:10.000Z",
        status: "recorded",
        title: "Exploration",
        source_kind: "agent_event",
        source_event_id: "e1",
      },
    ],
    memory: {
      note: "Memory content is private; only observable metadata is shown.",
      memory_scope: "team",
      stored: 7,
      used: 4,
      retrieval_count: 1,
      records: [
        {
          memory_id: "MEM-123",
          timestamp: "2026-02-01T10:31:00.000Z",
          scope: "run",
          memory_type: "research_note",
          source_type: "exploration",
        },
      ],
      retrievals: [{ memory_id: "MEM-124", memory_ids: ["MEM-124"], timestamp: "2026-02-01T10:34:00.000Z", retrieval_count: 1, event_id: "e2" }],
    },
    research: [
      {
        event_id: "e1",
        timestamp: "2026-02-01T10:30:00.000Z",
        exploration_type: "exploration",
        evidence_reference_count: 4,
        candidate_id: "candidate-123",
        evidence_references: ["ev-1"],
        title: "Exploration",
      },
    ],
    communications: {
      note: "Message content is private; observable routing metadata is shown.",
      sent: 1,
      received: 0,
      total: 1,
      peer_communication: true,
      items: [
        {
          communication_id: "comm-123",
          timestamp: "2026-02-01T10:36:00.000Z",
          sender: "launch-marketing",
          receiver: "launch-research",
          communication_type: "request",
          related_event_id: "e3",
        },
      ],
    },
    contribution: { label: "Recorded contribution", units: 24, percentage: 24, decision_influence: false },
    impact: {
      label: "Recorded decision influence",
      findings: 1,
      evidence_refs: 4,
      proposals: 1,
      linked_candidates: 1,
      decision_influence: false,
    },
  },
  selected_event: null,
  collaboration: {
    note: "Message content is private; observable routing metadata is shown.",
    nodes: [{ agent_id: "launch-marketing" }, { agent_id: "launch-research" }],
    edges: [
      {
        communication_id: "comm-123",
        sender_agent_id: "launch-marketing",
        receiver_agent_id: "launch-research",
        communication_type: "request",
        timestamp: "2026-02-01T10:36:00.000Z",
        related_event_id: "e3",
      },
    ],
  },
    related_links: [
    { label: "Agent Profile", href: "/workspace/p1/runs/run-2/agents/profile?agent=launch-marketing" },
    { label: "Agent Transparency", href: "/workspace/p1/runs/run-2/agents/transparency?agent=launch-marketing" },
    { label: "Final Run Result", href: "/workspace/p1/runs/run-2" },
  ],
  live: false,
  limit: 200,
  offset: 0,
  ...overrides,
});

const handlers = {
  onSelectAgent: () => undefined,
  onSelectEvent: () => undefined,
  onRetry: () => undefined,
};

describe("AgentActivityWorkspace", () => {
  it("renders loading, error, and empty", () => {
    const { rerender } = render(
      <AgentActivityWorkspace projectId="p1" runId="run-2" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("activity-loading")).toBeTruthy();
    const onRetry = vi.fn();
    rerender(
      <AgentActivityWorkspace projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} onRetry={onRetry} />,
    );
    expect(screen.getByTestId("activity-error")).toHaveTextContent("Agent not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
    rerender(
      <AgentActivityWorkspace projectId="p1" runId="run-2" data={null} error="event not found for this agent" {...handlers} />,
    );
    expect(screen.getByText("Event not found for this agent.")).toBeTruthy();
    rerender(<AgentActivityWorkspace projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("activity-empty")).toBeTruthy();
  });

  it("renders list, identity, tabs, timeline, collaboration, and related links", () => {
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentActivityWorkspace
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={() => undefined}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("activity-header")).toHaveTextContent("run-2");
    expect(screen.getByTestId("activity-live")).toHaveTextContent("Run completed");
    expect(screen.getByTestId("activity-agents")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("activity-agents")).toHaveTextContent("Marketing Analyst");
    fireEvent.click(screen.getByTestId("activity-agents").querySelector("button") as HTMLButtonElement);
    expect(onAgent).toHaveBeenCalledWith("launch-marketing");
    expect(screen.getByTestId("activity-identity")).toHaveTextContent("Marketing research");
    expect(screen.getByTestId("activity-system-instructions")).toHaveTextContent("Configured");
    expect(screen.getByTestId("activity-system-instructions")).toHaveTextContent("private");
    expect(screen.getByTestId("activity-contribution")).toHaveTextContent("Recorded contribution");
    expect(screen.getByTestId("activity-impact")).toHaveTextContent("Recorded decision influence");
    fireEvent.click(within(screen.getByTestId("activity-tabs")).getByRole("button", { name: "Memory" }));
    expect(screen.getByTestId("activity-memory")).toHaveTextContent("MEM-123");
    expect(screen.getByTestId("activity-memory")).toHaveTextContent("only observable metadata");
    fireEvent.click(within(screen.getByTestId("activity-tabs")).getByRole("button", { name: "Research" }));
    expect(screen.getByTestId("activity-research")).toHaveTextContent("candidate-123");
    fireEvent.click(within(screen.getByTestId("activity-tabs")).getByRole("button", { name: "Communication" }));
    expect(screen.getByTestId("activity-communication")).toHaveTextContent("comm-123");
    expect(screen.getByTestId("activity-communication")).toHaveTextContent("Message content is private");
    expect(screen.getByTestId("activity-timeline")).toHaveTextContent("e1");
    fireEvent.click(screen.getByTestId("activity-timeline").querySelector("button.w-full") as HTMLButtonElement);
    expect(onEvent).toHaveBeenCalledWith("e1");
    expect(screen.getByTestId("activity-collaboration")).toHaveTextContent("launch-marketing");
    fireEvent.click(screen.getByRole("button", { name: /launch-research/ }));
    expect(onEvent).toHaveBeenCalledWith("e3");
    expect(screen.getByTestId("activity-related")).toHaveTextContent("Agent Profile");
    expect(screen.getByTestId("activity-related")).toHaveTextContent("Final Run Result");
    expect(screen.getByTestId("activity-operator-path")).toHaveTextContent("Agent activity");
    expect(screen.getAllByRole("link", { name: "Final Run Result" })[0]).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2",
    );
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    expect(screen.queryByText(/intelligence score/i)).toBeNull();
    expect(screen.queryByText(/quality score/i)).toBeNull();
    expect(screen.queryByText(/best agent/i)).toBeNull();
    expect(screen.queryByDisplayValue(/system prompt/i)).toBeNull();
  });

  it("shows null vs zero, live, connection, inspector, share, and empty graph", async () => {
    const empty = payload({
      live: true,
      selected: {
        ...payload().selected!,
        contribution: { label: "Recorded contribution", units: 0, percentage: null, decision_influence: null },
        impact: { label: "Recorded decision influence", findings: 0, evidence_refs: null, proposals: 0, linked_candidates: 0, decision_influence: null },
        empty_activity: "No recorded activity for this agent.",
        empty_memory: "No recorded memory activity for this agent.",
        empty_research: "No recorded research activity for this agent.",
        current_activity: null,
        timeline: [],
        research: [],
        communications: { sent: 0, received: 0, total: 0, peer_communication: false, items: [] },
        memory: { memory_scope: null, stored: 0, used: 0, retrieval_count: 0, records: [], retrievals: [] },
      },
      agents: [
        {
          ...payload().agents[0],
          execution_count: null,
          contribution_percentage: null,
          model_calls: 0,
          activity_count: 0,
        },
      ],
      collaboration: { nodes: [{ agent_id: "launch-marketing" }], edges: [] },
      run: { ...payload().run, live: true, terminal: false, completed_at: null, duration: null, state: "EXPLORING" },
      selected_event: {
        event_id: "e1",
        event_type: "exploration",
        category: "research",
        stage: "explore",
        timestamp: "2026-02-01T10:32:10.000Z",
        status: "recorded",
        title: "Exploration",
        source_kind: "agent_event",
        source_event_id: "e1",
      },
    });
    const { rerender } = render(
      <AgentActivityWorkspace
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-marketing"
        selectedEventId="e1"
        connection="interrupted"
        {...handlers}
      />,
    );
    expect(screen.getByTestId("activity-live")).toHaveTextContent("Connection interrupted");
    expect(screen.getByTestId("activity-agents")).toHaveTextContent("0");
    expect(screen.getByTestId("activity-contribution")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("activity-inspector")).toHaveTextContent("Hidden reasoning");
    expect(screen.getByTestId("activity-collaboration")).toHaveTextContent("No recorded agent-to-agent communication.");
    fireEvent.click(within(screen.getByTestId("activity-tabs")).getByRole("button", { name: "Memory" }));
    expect(screen.getByTestId("activity-memory")).toHaveTextContent("No recorded memory activity for this agent.");
    fireEvent.click(within(screen.getByTestId("activity-tabs")).getByRole("button", { name: "Research" }));
    expect(screen.getByTestId("activity-research")).toHaveTextContent("No recorded research activity for this agent.");
    rerender(
      <AgentActivityWorkspace
        projectId="p1"
        runId="run-2"
        data={payload({ live: true, run: { ...payload().run, live: true, terminal: false, state: "EXPLORING" } })}
        selectedAgentId="launch-marketing"
        connection="restored"
        liveTick={3}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("activity-live")).toHaveTextContent("Live updates restored");
    expect(screen.getByTestId("activity-new")).toHaveTextContent("new activities");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("activity-share-status")).toHaveTextContent("View link copied"));
    writeText.mockRejectedValue(new Error("denied"));
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByText("Unable to copy view link")).toBeTruthy());
    expect(screen.getByLabelText("Copy URL manually")).toBeTruthy();
  });

  it("deep-links selected agent and preserves URL view state", () => {
    const onNavigate = vi.fn();
    render(
      <AgentActivityWorkspace
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        selectedEventId="e1"
        viewState={{ view: "activity", run: "run-2", agent: "launch-marketing", event: "e1" }}
        onNavigate={onNavigate}
        {...handlers}
      />,
    );
    fireEvent.click(screen.getByRole("link", { name: "Agent" }));
    expect(onNavigate).toHaveBeenCalledWith("/workspace/p1/runs/run-2/agents/activity?agent=launch-marketing");
  });

  it("shows empty evidence copy and distinguishes contribution zero from unavailable", () => {
    const emptyResearch = payload({
      selected: {
        ...payload().selected!,
        research: [
          {
            event_id: "e-r",
            timestamp: "2026-02-01T10:32:10.000Z",
            exploration_type: "exploration",
            evidence_reference_count: 0,
            candidate_id: null,
            evidence_references: [],
            title: "Exploration",
          },
        ],
        contribution: { label: "Recorded contribution", units: 0, percentage: null, decision_influence: null },
      },
    });
    render(
      <AgentActivityWorkspace
        projectId="p1"
        runId="run-2"
        data={emptyResearch}
        selectedAgentId="launch-marketing"
        {...handlers}
      />,
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Research" })[0]);
    expect(screen.getByTestId("activity-research")).toHaveTextContent("No recorded evidence references for this agent.");
    fireEvent.click(screen.getAllByRole("button", { name: "Contribution" })[0]);
    expect(screen.getByTestId("activity-contribution-tab")).toHaveTextContent("0");
    expect(screen.getByTestId("activity-contribution-tab")).toHaveTextContent("Not available for this run");
    expect(screen.queryByText(/intelligence score/i)).toBeNull();
  });
});
