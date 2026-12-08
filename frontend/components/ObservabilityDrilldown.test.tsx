import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ObservabilityDrilldown } from "./ObservabilityDrilldown";
import type { ObservabilityDrilldownResponse } from "@/lib/api";

const payload = (overrides?: Partial<ObservabilityDrilldownResponse>): ObservabilityDrilldownResponse => ({
  note: "Observability shows recorded system activity and relationships. It does not measure intelligence, reasoning quality, or agent value.",
  level: "project",
  project: { project_id: "p1", name: "Launch" },
  run: null,
  agent: null,
  event: null,
  navigation: {
    project_observability: "/workspace/p1/observability",
    run_history: "/workspace/p1/runs/history",
    run_analytics: "/workspace/p1/runs/analytics",
    agent_observatory: "/workspace/p1/agents/observatory",
    agent_trends: "/workspace/p1/agents/trends",
    agent_history: "/workspace/p1/agents/history",
  },
  summary: {
    activity_count: 4,
    communications: 1,
    memory_used: 2,
    model_calls: 0,
    model_tokens: null,
    execution_count: null,
    execution_duration: null,
    evidence_refs: null,
    contribution_units: null,
    contribution_percentage: null,
    decision_influence: null,
    agent_count: 1,
    run_count: 1,
    candidate_count: 0,
  },
  related: null,
  runs: [{ run_id: "run-2", question: "Should we launch?", state: "SYNTHESIZING", started_at: "2026-02-01T00:00:00.000Z", live: false }],
  agents: [],
  events: [],
  live: false,
  limit: 50,
  offset: 0,
  filtered_count: 1,
  contribution_note: "Contribution reflects recorded activity using the existing project formula.",
  impact_note: "Impact reflects recorded evidence and persisted proposal relationships.",
  event_note: "Only observable metadata is shown. Hidden reasoning and private content are excluded.",
  ...overrides,
});

const runLevel = (): ObservabilityDrilldownResponse =>
  payload({
    level: "run",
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
    navigation: {
      ...payload().navigation,
      run_comparison: "/workspace/p1/runs/run-2/compare",
      agent_workspace: "/workspace/p1/runs/run-2/agents",
      agent_replay: "/workspace/p1/runs/run-2/agents/replay",
      agent_discussion: "/workspace/p1/runs/run-2/agents/discussion",
    },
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

const agentLevel = (): ObservabilityDrilldownResponse => {
  const base = runLevel();
  const agent = base.agents[0];
  return {
    ...base,
    level: "agent",
    agent,
    events: [
      {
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
    ],
    navigation: {
      ...base.navigation,
      agent_trace: "/workspace/p1/runs/run-2/agents?agent=launch-marketing#agent-trace",
      agent_contribution: "/workspace/p1/runs/run-2/agents?agent=launch-marketing#agent-contribution",
      agent_impact: "/workspace/p1/runs/run-2/agents?agent=launch-marketing#agent-impact",
      performance: "/workspace/p1/runs/run-2/agents?agent=launch-marketing#agent-performance",
      memory: "/workspace/p1/runs/run-2/agents?agent=launch-marketing#agent-memory",
      agent_history: "/workspace/p1/agents/history?agent=launch-marketing",
      agent_trends: "/workspace/p1/agents/trends?agent=launch-marketing",
      communications: "/workspace/p1/runs/run-2/agents/communications",
      evidence: "/workspace/p1/runs/run-2/evidence",
      candidates: "/workspace/p1/runs/run-2/candidates",
    },
  };
};

const eventLevel = (): ObservabilityDrilldownResponse => {
  const base = agentLevel();
  return {
    ...base,
    level: "event",
    event: base.events[0],
    related: {
      evidence: null,
      candidate: null,
      communication: null,
      memory: null,
      performance: null,
      discussion: true,
      notes: [],
    },
  };
};

describe("ObservabilityDrilldown", () => {
  it("renders loading and error", () => {
    const { rerender } = render(
      <ObservabilityDrilldown
        projectId="p1"
        data={null}
        loading
        onSelectRun={() => undefined}
        onSelectAgent={() => undefined}
        onSelectEvent={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("drilldown-loading")).toBeTruthy();
    const onRetry = vi.fn();
    rerender(
      <ObservabilityDrilldown
        projectId="p1"
        data={null}
        error="run not found"
        onSelectRun={() => undefined}
        onSelectAgent={() => undefined}
        onSelectEvent={() => undefined}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByTestId("drilldown-error")).toHaveTextContent("Run not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
    rerender(
      <ObservabilityDrilldown
        projectId="p1"
        data={null}
        error="event not found for this agent"
        onSelectRun={() => undefined}
        onSelectAgent={() => undefined}
        onSelectEvent={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByText("Event not found for this agent.")).toBeTruthy();
  });

  it("renders project, run, agent, event, breadcrumbs, and links", () => {
    const onRun = vi.fn();
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const { rerender } = render(
      <ObservabilityDrilldown
        projectId="p1"
        data={payload({ runs: [], summary: { ...payload().summary, run_count: 0 } })}
        onSelectRun={onRun}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("drilldown-empty")).toBeTruthy();
    rerender(
      <ObservabilityDrilldown
        projectId="p1"
        data={payload()}
        onSelectRun={onRun}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("drilldown-summary")).toHaveTextContent("Runs");
    expect(screen.getByRole("link", { name: "Run History" })).toHaveAttribute("href", "/workspace/p1/runs/history");
    fireEvent.click(screen.getByRole("button", { name: "Should we launch?" }));
    expect(onRun).toHaveBeenCalledWith("run-2");
    rerender(
      <ObservabilityDrilldown
        projectId="p1"
        data={runLevel()}
        selectedRunId="run-2"
        onSelectRun={onRun}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("drilldown-run")).toHaveTextContent("Should we launch?");
    expect(screen.getByRole("link", { name: "Analytics" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/analytics",
    );
    fireEvent.click(screen.getByRole("button", { name: "launch-marketing" }));
    expect(onAgent).toHaveBeenCalledWith("launch-marketing");
    rerender(
      <ObservabilityDrilldown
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
    expect(screen.getByTestId("drilldown-agent")).toHaveTextContent(/recorded activity/i);
    expect(screen.getByRole("link", { name: "Trace" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Conversation" }));
    expect(onEvent).toHaveBeenCalledWith("e1");
    rerender(
      <ObservabilityDrilldown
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
    expect(screen.getByTestId("drilldown-event")).toHaveTextContent("Only observable metadata is shown");
    expect(screen.getAllByRole("link", { name: "Discussion" })[0]).toBeTruthy();
    expect(screen.getByTestId("drilldown-breadcrumbs")).toHaveTextContent("Event");
    expect(screen.queryByText(/intelligence score/i)).toBeNull();
    expect(screen.queryByText(/best agent/i)).toBeNull();
    expect(screen.queryByText(/quality ranking/i)).toBeNull();
  });

  it("renders null vs zero, live, interruption, restoration, and preserves inspector", () => {
    const liveRun = {
      ...runLevel().run!,
      live: true,
      terminal: false,
      state: "EXPLORING",
      model_calls: 0,
      model_tokens: null,
      execution_duration: null,
      evidence_refs: null,
    };
    const liveAgent = {
      ...agentLevel().agent!,
      contribution_percentage: null,
      decision_influence: null,
      model_calls: 0,
      model_tokens: null,
      execution_count: null,
      execution_duration: null,
    };
    const inspecting = {
      ...eventLevel(),
      live: true,
      run: liveRun,
      agent: liveAgent,
      summary: { ...eventLevel().summary, model_calls: 0, model_tokens: null, execution_count: null },
    };
    const { rerender } = render(
      <ObservabilityDrilldown
        projectId="p1"
        data={inspecting}
        selectedRunId="run-2"
        selectedAgentId="launch-marketing"
        selectedEventId="e1"
        connection="live"
        onSelectRun={() => undefined}
        onSelectAgent={() => undefined}
        onSelectEvent={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("drilldown-live")).toHaveTextContent("● Live");
    expect(screen.getByTestId("drilldown-summary")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("drilldown-summary")).toHaveTextContent("0");
    expect(screen.getByTestId("drilldown-event")).toHaveTextContent("Conversation");
    rerender(
      <ObservabilityDrilldown
        projectId="p1"
        data={inspecting}
        selectedRunId="run-2"
        selectedAgentId="launch-marketing"
        selectedEventId="e1"
        connection="interrupted"
        liveTick={2}
        onSelectRun={() => undefined}
        onSelectAgent={() => undefined}
        onSelectEvent={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("drilldown-live")).toHaveTextContent("Connection interrupted");
    expect(screen.getByTestId("drilldown-event")).toHaveTextContent("e1");
    rerender(
      <ObservabilityDrilldown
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
    expect(screen.getByTestId("drilldown-live")).toHaveTextContent("Live updates restored");
    rerender(
      <ObservabilityDrilldown
        projectId="p1"
        data={{ ...runLevel(), live: false }}
        selectedRunId="run-2"
        connection="closed"
        onSelectRun={() => undefined}
        onSelectAgent={() => undefined}
        onSelectEvent={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("drilldown-live")).toHaveTextContent("Run completed");
  });
});
