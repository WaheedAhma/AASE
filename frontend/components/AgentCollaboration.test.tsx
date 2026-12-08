import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentCollaboration } from "./AgentCollaboration";
import type { AgentCollaborationResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentCollaborationResponse>): AgentCollaborationResponse => ({
  note: "Agent collaboration shows persisted MessageBus routing between agents on this run. It does not measure intelligence, reasoning quality, or communication quality.",
  communication_note: "Message content is private; only observable routing metadata is shown.",
  graph_note: "Agent communication is based only on persisted MessageBus records.",
  empty_graph: "No recorded agent-to-agent communication.",
  empty_agents: "No participating agents recorded for this run.",
  empty_communications: "No recorded communications for this run.",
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
      communication_sent: 4,
      communication_received: 2,
      communication_total: 6,
      peer_count: 1,
      memory_stored: 4,
      memory_used: 3,
      model_calls: 8,
      execution_count: 2,
      contribution_units: 24,
      contribution_percentage: 24,
      decision_influence: false,
    },
    {
      agent_id: "launch-risk",
      role: "Risk Analyst",
      viewpoint: "Downside",
      activity_count: 9,
      communication_sent: 3,
      communication_received: 4,
      communication_total: 7,
      peer_count: 1,
      memory_stored: 3,
      memory_used: 2,
      model_calls: 5,
      execution_count: 1,
      contribution_units: 10,
      contribution_percentage: 10,
      decision_influence: true,
    },
  ],
  selected_agent: {
    agent_id: "launch-marketing",
    role: "Marketing Analyst",
    viewpoint: "Customer acquisition",
    activity_count: 12,
    communication_sent: 4,
    communication_received: 2,
    communication_total: 6,
    peer_count: 1,
    memory_stored: 4,
    memory_used: 3,
    model_calls: 8,
    execution_count: 2,
    contribution_units: 24,
    contribution_percentage: 24,
    decision_influence: false,
  },
  communications: [
    {
      communication_id: "msg-123",
      timestamp: "2026-02-01T10:31:02.000Z",
      sender_agent_id: "launch-marketing",
      receiver_agent_id: "launch-risk",
      communication_type: "proposal",
      related_event_id: "e-comm",
      source_kind: "messagebus",
      source_event_id: "e-comm",
    },
  ],
  collaboration: {
    note: "Agent communication is based only on persisted MessageBus records.",
    nodes: [{ agent_id: "launch-marketing" }, { agent_id: "launch-risk" }],
    edges: [
      {
        sender_agent_id: "launch-marketing",
        receiver_agent_id: "launch-risk",
        count: 1,
        communication_id: "msg-123",
        communication_type: "proposal",
        timestamp: "2026-02-01T10:31:02.000Z",
        related_event_id: "e-comm",
      },
    ],
  },
  selected_communication: {
    communication_id: "msg-123",
    timestamp: "2026-02-01T10:31:02.000Z",
    sender_agent_id: "launch-marketing",
    receiver_agent_id: "launch-risk",
    communication_type: "proposal",
    related_event_id: "e-comm",
    source_kind: "messagebus",
    source_event_id: "e-comm",
    note: "Message content is private; only observable routing metadata is shown.",
  },
  selected_event: {
    event_id: "e-comm",
    event_type: "communication",
    category: "communication",
    stage: "meeting",
    timestamp: "2026-02-01T10:31:02.000Z",
    status: "recorded",
    title: "Communication",
    source_kind: "messagebus",
    source_event_id: "e-comm",
  },
  related_links: [
    { label: "View Agent Activity", href: "/workspace/p1/runs/run-2/agents/activity?agent=launch-marketing" },
    { label: "View Agent Profile", href: "/workspace/p1/runs/run-2/agents/profile?agent=launch-marketing" },
    { label: "View Agent Transparency", href: "/workspace/p1/runs/run-2/agents/transparency?agent=launch-marketing" },
    { label: "Inspect Event", href: "/workspace/p1/runs/run-2/agents/replay?agent=launch-marketing&event=e-comm" },
    { label: "Investigation", href: "/workspace/p1/observability/investigation?run=run-2&agent=launch-marketing" },
  ],
  live: false,
  ...overrides,
});

const handlers = {
  onSelectAgent: vi.fn(),
  onSelectCommunication: vi.fn(),
  onRetry: vi.fn(),
};

describe("AgentCollaboration", () => {
  it("shows loading, error, and empty states", () => {
    const { rerender } = render(
      <AgentCollaboration projectId="p1" runId="run-2" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("collaboration-loading")).toHaveTextContent("Loading agent collaboration");
    rerender(
      <AgentCollaboration projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} onRetry={handlers.onRetry} />,
    );
    expect(screen.getByTestId("collaboration-error")).toHaveTextContent("Agent not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(handlers.onRetry).toHaveBeenCalled();
    rerender(<AgentCollaboration projectId="p1" runId="run-2" data={null} error="communication not found" {...handlers} />);
    expect(screen.getByTestId("collaboration-error")).toHaveTextContent("Communication not found.");
    rerender(<AgentCollaboration projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("collaboration-empty")).toHaveTextContent("No recorded agent-to-agent communication");
  });

  it("renders agents, graph, timeline, inspector, related links, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onAgent = vi.fn();
    const onComm = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentCollaboration
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        selectedCommunicationId="msg-123"
        selectedEventId="e-comm"
        viewState={{ view: "collaboration", run: "run-2", agent: "launch-marketing", communication: "msg-123", event: "e-comm" }}
        onSelectAgent={onAgent}
        onSelectCommunication={onComm}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("collaboration-agents")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("collaboration-agents")).toHaveTextContent("12 activities");
    expect(screen.getByTestId("collaboration-agents")).toHaveTextContent("4 sent");
    expect(screen.getByTestId("collaboration-graph")).toHaveTextContent("launch-marketing → launch-risk");
    expect(screen.getByTestId("collaboration-graph")).toHaveTextContent("Agent communication is based only on persisted MessageBus records.");
    expect(screen.getByTestId("collaboration-timeline")).toHaveTextContent("msg-123");
    expect(screen.getByTestId("collaboration-inspector")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("collaboration-inspector")).toHaveTextContent("Message content is private");
    expect(screen.getByTestId("collaboration-selected-agent")).toHaveTextContent("Marketing Analyst");
    expect(screen.getByRole("link", { name: "View Agent Activity" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/activity?agent=launch-marketing",
    );
    expect(screen.getByRole("link", { name: "Inspect Event" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/replay?agent=launch-marketing&event=e-comm",
    );
    fireEvent.click(within(screen.getByTestId("collaboration-agents")).getByRole("button", { name: /launch-risk/ }));
    expect(onAgent).toHaveBeenCalledWith("launch-risk");
    fireEvent.click(screen.getByTestId("collaboration-timeline").querySelector("button") as HTMLButtonElement);
    expect(onComm).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("collaboration-share-status")).toHaveTextContent("View link copied"));
    expect(screen.queryByText(/intelligence score/i)).toBeNull();
    expect(screen.queryByText(/quality score/i)).toBeNull();
    expect(screen.queryByText(/best communicator/i)).toBeNull();
    expect(screen.queryByText("private-body")).toBeNull();
    expect(screen.getByTestId("collaboration-live")).toHaveTextContent("Run completed");
  });

  it("shows null vs zero, live, connection, clipboard failure, orchestrator-only empty graph", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error("no")) } });
    const empty = payload({
      live: true,
      selected_communication: null,
      selected_agent: {
        ...payload().agents[0],
        communication_sent: 0,
        communication_received: 0,
        communication_total: 0,
        peer_count: 0,
        execution_count: null,
        contribution_percentage: null,
        decision_influence: null,
        model_calls: 0,
      },
      agents: [
        {
          ...payload().agents[0],
          communication_sent: 0,
          communication_received: 0,
          communication_total: 0,
          peer_count: 0,
          execution_count: null,
          contribution_percentage: null,
          decision_influence: null,
          model_calls: 0,
        },
      ],
      communications: [
        {
          communication_id: "to-orch",
          timestamp: "2026-02-01T10:31:02.000Z",
          sender_agent_id: "launch-marketing",
          receiver_agent_id: "orchestrator",
          communication_type: "proposal",
          related_event_id: "e2",
          source_kind: "messagebus",
          source_event_id: "e2",
        },
      ],
      collaboration: { nodes: [{ agent_id: "launch-marketing" }], edges: [] },
      run: { ...payload().run, live: true, terminal: false, completed_at: null, duration: null, state: "EXPLORING" },
      related_links: [{ label: "View Agent Activity", href: "/workspace/p1/runs/run-2/agents/activity?agent=launch-marketing" }],
    });
    const { rerender } = render(
      <AgentCollaboration
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-marketing"
        connection="interrupted"
        viewState={{ view: "collaboration", run: "run-2", agent: "launch-marketing" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("collaboration-live")).toHaveTextContent("Connection interrupted");
    expect(screen.getByTestId("collaboration-graph")).toHaveTextContent("No recorded agent-to-agent communication");
    expect(screen.getByTestId("collaboration-selected-agent")).toHaveTextContent("0");
    expect(screen.getByTestId("collaboration-selected-agent")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("collaboration-timeline")).toHaveTextContent("orchestrator");
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("collaboration-share-status")).toHaveTextContent("Unable to copy view link"));
    expect(screen.getByLabelText("Copy URL manually")).toBeTruthy();
    rerender(
      <AgentCollaboration
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-marketing"
        connection="restored"
        {...handlers}
      />,
    );
    expect(screen.getByTestId("collaboration-live")).toHaveTextContent("Live updates restored");
    rerender(
      <AgentCollaboration projectId="p1" runId="run-2" data={empty} selectedAgentId="launch-marketing" connection="live" {...handlers} />,
    );
    expect(screen.getByTestId("collaboration-live")).toHaveTextContent("● Live");
  });
});
