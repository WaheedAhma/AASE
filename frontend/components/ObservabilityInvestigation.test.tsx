import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ObservabilityInvestigation } from "./ObservabilityInvestigation";
import type { ObservabilityInvestigationResponse } from "@/lib/api";

const payload = (overrides?: Partial<ObservabilityInvestigationResponse>): ObservabilityInvestigationResponse => ({
  note: "Observability Investigation shows recorded system activity and relationships. It does not measure intelligence, reasoning quality, or agent value.",
  event_note: "Only observable metadata is shown. Hidden reasoning and private content are excluded.",
  level: "project",
  project: {
    project_id: "p1",
    name: "Launch",
    run_count: 1,
    selected_run_id: null,
    selected_agent_id: null,
    selected_event_id: null,
  },
  run: null,
  agent: null,
  event: null,
  related: null,
  related_links: [{ label: "View Project Observatory", href: "/workspace/p1/agents/observatory" }],
  navigation: {
    project_observability: "/workspace/p1/observability",
    agent_observatory: "/workspace/p1/agents/observatory",
  },
  runs: [
    {
      run_id: "run-2",
      question: "Should we launch?",
      state: "SYNTHESIZING",
      started_at: "2026-02-01T00:00:00.000Z",
      live: false,
    },
  ],
  agents: [],
  timeline: [],
  live: false,
  contribution_note: "Contribution reflects recorded activity using the existing project formula.",
  impact_note: "Impact reflects recorded evidence and persisted proposal relationships.",
  ...overrides,
});

const runLevel = (): ObservabilityInvestigationResponse =>
  payload({
    level: "run",
    project: { ...payload().project, selected_run_id: "run-2" },
    run: {
      run_id: "run-2",
      state: "SYNTHESIZING",
      question: "Should we launch?",
      started_at: "2026-02-01T00:00:00.000Z",
      completed_at: "2026-02-01T01:00:00.000Z",
      duration: 3600000,
      live: false,
      terminal: true,
      agent_count: 1,
      activity_count: 4,
      communications: 1,
      conversations: 2,
      explorations: 1,
      proposals: 0,
      critiques: 0,
      memory_used: 1,
      memory_stored: 0,
      model_calls: 0,
      model_tokens: null,
      execution_count: null,
      execution_duration: null,
      evidence_refs: 1,
      candidate_count: 0,
    },
    related_links: [
      { label: "View Project Observatory", href: "/workspace/p1/agents/observatory" },
      { label: "View Drill-down", href: "/workspace/p1/observability/drilldown?run=run-2" },
      { label: "View Run Analytics", href: "/workspace/p1/runs/run-2/analytics" },
      { label: "View Run Comparison", href: "/workspace/p1/runs/run-2/compare" },
    ],
    agents: [
      {
        agent_id: "launch-marketing",
        role: "Marketing",
        memory_scope: "team",
        activity_count: 4,
        communications: 1,
        communications_sent: 1,
        communications_received: 0,
        memory_stored: 0,
        memory_used: 1,
        model_calls: 0,
        model_tokens: null,
        model_cost: null,
        model_latency: null,
        execution_count: null,
        execution_duration: null,
        evidence_refs: 1,
        contribution_units: 3,
        contribution_percentage: 100,
        decision_influence: false,
      },
    ],
  });

const agentLevel = (): ObservabilityInvestigationResponse => {
  const base = runLevel();
  const agent = { ...base.agents[0], viewpoint: "Growth" };
  return {
    ...base,
    level: "agent",
    project: { ...base.project, selected_agent_id: "launch-marketing" },
    agent,
    timeline: [
      {
        event_id: "e1",
        timestamp: "2026-02-01T00:10:00.000Z",
        category: "conversation",
        title: "Conversation",
        stage: "meeting",
        status: null,
        type: "conversation",
      },
    ],
    related_links: [
      ...base.related_links,
      { label: "View Agent Replay", href: "/workspace/p1/runs/run-2/agents/replay?agent=launch-marketing" },
      { label: "View Agent Trace", href: "/workspace/p1/runs/run-2/agents#agent-trace" },
      { label: "View Contribution", href: "/workspace/p1/runs/run-2/agents#agent-contribution" },
      { label: "View Impact", href: "/workspace/p1/runs/run-2/agents#agent-impact" },
      { label: "View Performance", href: "/workspace/p1/runs/run-2/agents#agent-performance" },
      { label: "View Memory", href: "/workspace/p1/runs/run-2/agents#agent-memory" },
    ],
  };
};

const eventLevel = (): ObservabilityInvestigationResponse => {
  const base = agentLevel();
  return {
    ...base,
    level: "event",
    project: { ...base.project, selected_event_id: "e1" },
    event: {
      event_id: "e1",
      type: "conversation",
      stage: "meeting",
      timestamp: "2026-02-01T00:10:00.000Z",
      status: null,
      title: "Conversation",
      source_kind: "agent_event",
      source_event_id: "e1",
      agent_id: "launch-marketing",
      role: "Marketing",
      run_id: "run-2",
      related_ids: [],
      metadata: { round: 1 },
    },
    related: {
      evidence: null,
      candidate: null,
      communication: null,
      memory: null,
      performance: null,
      discussion: true,
      notes: [],
    },
    related_links: [
      ...base.related_links,
      { label: "View Discussion", href: "/workspace/p1/runs/run-2/agents/discussion?agent=launch-marketing" },
    ],
  };
};

const handlers = {
  onSelectRun: () => undefined,
  onSelectAgent: () => undefined,
  onSelectEvent: () => undefined,
  onRetry: () => undefined,
};

describe("ObservabilityInvestigation", () => {
  it("renders loading and error", () => {
    const { rerender } = render(
      <ObservabilityInvestigation projectId="p1" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("investigation-loading")).toBeTruthy();
    const onRetry = vi.fn();
    rerender(
      <ObservabilityInvestigation projectId="p1" data={null} error="run not found" {...handlers} onRetry={onRetry} />,
    );
    expect(screen.getByTestId("investigation-error")).toHaveTextContent("Run not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
    rerender(
      <ObservabilityInvestigation
        projectId="p1"
        data={null}
        error="event not found for this agent"
        {...handlers}
      />,
    );
    expect(screen.getByText("Event not found for this agent.")).toBeTruthy();
  });

  it("renders empty project, selectors, context, inspector, timeline, and related links", () => {
    const onRun = vi.fn();
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const { rerender } = render(
      <ObservabilityInvestigation
        projectId="p1"
        data={payload({ runs: [], project: { ...payload().project, run_count: 0 } })}
        onSelectRun={onRun}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("investigation-empty")).toBeTruthy();
    rerender(
      <ObservabilityInvestigation
        projectId="p1"
        data={payload()}
        onSelectRun={onRun}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("investigation-project")).toHaveTextContent("Launch");
    fireEvent.change(screen.getByRole("combobox", { name: "Run" }), { target: { value: "run-2" } });
    expect(onRun).toHaveBeenCalledWith("run-2");
    rerender(
      <ObservabilityInvestigation
        projectId="p1"
        data={runLevel()}
        selectedRunId="run-2"
        onSelectRun={onRun}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("investigation-run")).toHaveTextContent("SYNTHESIZING");
    expect(screen.getByTestId("investigation-run")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("investigation-run")).toHaveTextContent("0");
    fireEvent.change(screen.getByRole("combobox", { name: "Agent" }), { target: { value: "launch-marketing" } });
    expect(onAgent).toHaveBeenCalledWith("launch-marketing");
    rerender(
      <ObservabilityInvestigation
        projectId="p1"
        data={agentLevel()}
        selectedRunId="run-2"
        selectedAgentId="launch-marketing"
        onSelectRun={onRun}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("investigation-agent")).toHaveTextContent("Marketing");
    expect(screen.getByTestId("investigation-agent")).toHaveTextContent("team");
    expect(screen.getByTestId("investigation-timeline")).toHaveTextContent("Conversation");
    fireEvent.click(screen.getByRole("button", { name: /Conversation/ }));
    expect(onEvent).toHaveBeenCalledWith("e1");
    fireEvent.change(screen.getByRole("combobox", { name: "Event" }), { target: { value: "e1" } });
    expect(onEvent).toHaveBeenCalledWith("e1");
    rerender(
      <ObservabilityInvestigation
        projectId="p1"
        data={eventLevel()}
        selectedRunId="run-2"
        selectedAgentId="launch-marketing"
        selectedEventId="e1"
        onSelectRun={onRun}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("investigation-event")).toHaveTextContent(
      "Only observable metadata is shown. Hidden reasoning and private content are excluded.",
    );
    expect(screen.getByTestId("investigation-event")).toHaveTextContent("conversation");
    expect(screen.getByRole("link", { name: "View Discussion" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "View Agent Replay" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "View Evidence" })).toBeNull();
    expect(screen.getByTestId("investigation-breadcrumbs")).toHaveTextContent("Project");
    expect(screen.getByRole("link", { name: "Project" })).toHaveAttribute("href", "/workspace/p1/observability");
    expect(screen.getByRole("link", { name: "Run" })).toHaveAttribute("href", "/workspace/p1/runs/run-2/analytics");
    expect(screen.getByRole("link", { name: "Agent" })).toHaveAttribute("href", "/workspace/p1/runs/run-2/agents");
    expect(screen.getByRole("link", { name: "Event" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/replay?agent=launch-marketing",
    );
    expect(screen.queryByText(/intelligence score/i)).toBeNull();
    expect(screen.queryByText(/best agent/i)).toBeNull();
    expect(screen.queryByText(/quality ranking/i)).toBeNull();
  });

  it("renders empty events, live, interruption, restoration, share, reset, and clear", async () => {
    const onReset = vi.fn();
    const onClear = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    const emptyAgent = { ...agentLevel(), timeline: [] };
    const { rerender } = render(
      <ObservabilityInvestigation
        projectId="p1"
        data={emptyAgent}
        selectedRunId="run-2"
        selectedAgentId="launch-marketing"
        onSelectRun={() => undefined}
        onSelectAgent={() => undefined}
        onSelectEvent={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("investigation-empty-events")).toHaveTextContent("No recorded events for this agent.");
    const liveRun = { ...runLevel().run!, live: true, terminal: false, state: "EXPLORING" };
    const liveAgent = {
      ...agentLevel().agent!,
      contribution_percentage: null,
      decision_influence: null,
      model_calls: 0,
      execution_count: null,
    };
    const inspecting = { ...eventLevel(), live: true, run: liveRun, agent: liveAgent };
    rerender(
      <ObservabilityInvestigation
        projectId="p1"
        data={inspecting}
        selectedRunId="run-2"
        selectedAgentId="launch-marketing"
        selectedEventId="e1"
        connection="live"
        viewState={{ view: "investigation", run: "run-2", agent: "launch-marketing", event: "e1" }}
        origin="https://example.test"
        onSelectRun={() => undefined}
        onSelectAgent={() => undefined}
        onSelectEvent={() => undefined}
        onRetry={() => undefined}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("investigation-live")).toHaveTextContent("● Live");
    expect(screen.getByTestId("investigation-agent")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("investigation-agent")).toHaveTextContent("0");
    expect(screen.getByTestId("investigation-event")).toHaveTextContent("e1");
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText).toHaveBeenCalledWith(
      "https://example.test/workspace/p1/observability/investigation?run=run-2&agent=launch-marketing&event=e1",
    );
    expect(screen.getByTestId("investigation-share-status")).toHaveTextContent("View link copied");
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    rerender(
      <ObservabilityInvestigation
        projectId="p1"
        data={inspecting}
        selectedRunId="run-2"
        selectedAgentId="launch-marketing"
        selectedEventId="e1"
        connection="interrupted"
        onSelectRun={() => undefined}
        onSelectAgent={() => undefined}
        onSelectEvent={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("investigation-live")).toHaveTextContent("Connection interrupted");
    expect(screen.getByTestId("investigation-event")).toHaveTextContent("e1");
    rerender(
      <ObservabilityInvestigation
        projectId="p1"
        data={inspecting}
        selectedRunId="run-2"
        selectedAgentId="launch-marketing"
        selectedEventId="e1"
        connection="restored"
        onSelectRun={() => undefined}
        onSelectAgent={() => undefined}
        onSelectEvent={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("investigation-live")).toHaveTextContent("Live updates restored");
    rerender(
      <ObservabilityInvestigation
        projectId="p1"
        data={runLevel()}
        selectedRunId="run-2"
        connection="closed"
        onSelectRun={() => undefined}
        onSelectAgent={() => undefined}
        onSelectEvent={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("investigation-live")).toHaveTextContent("Run completed");
  });

  it("shows clipboard failure copy", async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    render(
      <ObservabilityInvestigation
        projectId="p1"
        data={payload()}
        viewState={{ view: "investigation" }}
        origin="https://example.test"
        {...handlers}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("investigation-share-status")).toHaveTextContent("Unable to copy view link"));
    expect(screen.getByLabelText("Copy URL manually")).toBeTruthy();
  });
});
