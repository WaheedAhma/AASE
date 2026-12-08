import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RunAnalytics } from "./RunAnalytics";
import type { RunAnalyticsResponse, RunAnalyticsTimelineItem } from "@/lib/api";

const item = (overrides?: Partial<RunAnalyticsTimelineItem>): RunAnalyticsTimelineItem => ({
  event_id: "e1",
  timestamp: "2026-01-01T15:20:31.000Z",
  stage: "explore",
  type: "exploration",
  filter_type: "agent",
  agent_id: "launch-marketing",
  role: "domain_expert",
  status: null,
  title: "Exploration",
  source: "agent_event",
  receiver_agent_id: null,
  metadata: {},
  ...overrides,
});

const pack = (overrides?: Partial<RunAnalyticsResponse>): RunAnalyticsResponse => ({
  run_id: "run-1",
  project_id: "p1",
  run_state: "SYNTHESIZING",
  terminal: true,
  note: "Run Analytics is a deterministic aggregation of persisted observability data. It is not an evaluation or ranking system.",
  overview: {
    agent_count: 36,
    active_agents: 0,
    completed_agents: 36,
    failed_agents: 0,
    activity_events: 137,
    communications: 20,
    conversation_events: 10,
    proposal_events: 5,
    critique_events: 4,
    memory_stored: 15,
    memory_used: 8,
    model_calls: 38,
    model_tokens: 100,
    execution_count: 36,
    execution_duration_ms: 12345,
    evidence_ref_count: 25,
    candidate_count: 4,
  },
  durations: {
    run_duration_ms: 2000,
    execution_duration_ms: 12345,
    model_latency_ms: 80,
  },
  stages: [
    { stage: "explore", occurred: true, event_count: 100, agent_count: 36, first_timestamp: "a", last_timestamp: "b" },
    { stage: "meeting", occurred: true, event_count: 20, agent_count: 5, first_timestamp: "c", last_timestamp: "d" },
    { stage: "decision", occurred: true, event_count: 5, agent_count: 1, first_timestamp: "e", last_timestamp: "f" },
    { stage: "synthesis", occurred: true, event_count: 1, agent_count: 0, first_timestamp: "g", last_timestamp: "g" },
  ],
  timeline: [
    item(),
    item({
      event_id: "e2",
      timestamp: "2026-01-01T15:20:34.000Z",
      stage: "explore",
      type: "communication",
      filter_type: "communication",
      title: "MessageBus",
      receiver_agent_id: "orchestrator",
    }),
    item({
      event_id: "e3",
      timestamp: "2026-01-01T15:20:40.000Z",
      stage: "decision",
      type: "proposal",
      filter_type: "proposal",
      title: "Proposal",
    }),
  ],
  timeline_count: 3,
  agents: [
    {
      agent_id: "launch-marketing",
      role: "domain_expert",
      activity_count: 3,
      communications_sent: 2,
      communications_received: 1,
      memory_used: 2,
      model_calls: 2,
      execution_duration_ms: 12,
      contribution_units: 5,
      contribution_percentage: 10,
      evidence_ref_count: 2,
      proposal_count: 1,
      critique_count: 0,
      decision_influence: true,
    },
    {
      agent_id: "launch-risk",
      role: "critic",
      activity_count: 0,
      communications_sent: 0,
      communications_received: 0,
      memory_used: 0,
      model_calls: 0,
      execution_duration_ms: null,
      contribution_units: 0,
      contribution_percentage: null,
      evidence_ref_count: null,
      proposal_count: 0,
      critique_count: 0,
      decision_influence: null,
    },
  ],
  decision: {
    terminal: true,
    recommendation: "controlled_beta",
    candidate_count: 4,
    selected_candidate_count: 1,
    linked_proposal_count: 1,
    unavailable: false,
  },
  data_availability: {
    execution: true,
    model_usage: true,
    memory: true,
    communications: true,
    contribution: true,
    impact: true,
  },
  limit: 200,
  offset: 0,
  ...overrides,
});

describe("RunAnalytics", () => {
  it("renders overview cards, stages, and timeline without ranking language", () => {
    render(<RunAnalytics data={pack()} />);
    expect(screen.getByTestId("analytics-overview")).toHaveTextContent("36");
    expect(screen.getByTestId("analytics-overview")).toHaveTextContent("137 events");
    expect(screen.getByTestId("analytics-overview")).toHaveTextContent("20");
    expect(screen.getByTestId("analytics-stages")).toHaveTextContent("Explore");
    expect(screen.getByTestId("analytics-stages")).toHaveTextContent("Completed");
    expect(screen.getByTestId("analytics-timeline")).toHaveTextContent("Exploration");
    expect(screen.getByTestId("analytics-complete")).toHaveTextContent("Run completed");
    expect(screen.queryByText(/ranking/i)).toBeNull();
    expect(screen.queryByText(/best agent/i)).toBeNull();
    expect(screen.queryByText(/smarter/i)).toBeNull();
  });

  it("orders timeline deterministically", () => {
    const reversed = pack({
      timeline: [
        item({ event_id: "z", timestamp: "2026-01-01T15:20:50.000Z", title: "Later" }),
        item({ event_id: "a", timestamp: "2026-01-01T15:20:10.000Z", title: "Earlier" }),
      ],
    });
    render(<RunAnalytics data={reversed} />);
    const rows = screen.getAllByTestId("analytics-timeline-item");
    expect(rows[0]).toHaveTextContent("Earlier");
    expect(rows[1]).toHaveTextContent("Later");
  });

  it("filters by stage, type, agent, and search", () => {
    render(<RunAnalytics data={pack()} />);
    fireEvent.change(screen.getByLabelText("Filter stage"), { target: { value: "decision" } });
    expect(screen.getAllByTestId("analytics-timeline-item")).toHaveLength(1);
    expect(screen.getByTestId("analytics-timeline")).toHaveTextContent("Proposal");
    fireEvent.change(screen.getByLabelText("Filter stage"), { target: { value: "all" } });
    fireEvent.change(screen.getByLabelText("Filter type"), { target: { value: "communication" } });
    expect(screen.getByTestId("analytics-timeline")).toHaveTextContent("MessageBus");
    fireEvent.change(screen.getByLabelText("Filter type"), { target: { value: "all" } });
    fireEvent.change(screen.getByLabelText("Filter agent"), { target: { value: "launch-risk" } });
    expect(screen.getByTestId("analytics-timeline-empty")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Filter agent"), { target: { value: "all" } });
    fireEvent.change(screen.getByLabelText("Search timeline"), { target: { value: "MessageBus" } });
    expect(screen.getAllByTestId("analytics-timeline-item")).toHaveLength(1);
  });

  it("handles loading, error, empty, live, null, and zero values", () => {
    const { rerender } = render(<RunAnalytics data={null} />);
    expect(screen.getByTestId("analytics-empty")).toHaveTextContent("No analytics data");
    rerender(<RunAnalytics data={null} loading />);
    expect(screen.getByTestId("analytics-loading")).toBeTruthy();
    rerender(<RunAnalytics data={null} error="Unable to load analytics." />);
    expect(screen.getByTestId("analytics-error")).toHaveTextContent("Unable to load analytics.");
    const empty = pack({
      terminal: false,
      run_state: "EXPLORING",
      overview: {
        ...pack().overview,
        activity_events: 0,
        communications: 0,
        memory_used: 0,
        model_calls: 0,
        model_tokens: null,
        execution_count: null,
        execution_duration_ms: null,
        evidence_ref_count: 0,
        candidate_count: 0,
      },
      stages: pack().stages.map((row) => ({
        ...row,
        occurred: false,
        event_count: 0,
        agent_count: 0,
        first_timestamp: null,
        last_timestamp: null,
      })),
      timeline: [],
      decision: {
        terminal: false,
        recommendation: null,
        candidate_count: 0,
        selected_candidate_count: null,
        linked_proposal_count: 0,
        unavailable: true,
      },
    });
    rerender(<RunAnalytics data={empty} />);
    expect(screen.getByTestId("analytics-live")).toHaveTextContent("● Live");
    expect(screen.getByTestId("analytics-overview")).toHaveTextContent("0 events");
    expect(screen.getByTestId("analytics-overview")).toHaveTextContent("Not available for this run.");
    expect(screen.getByTestId("analytics-stage-explore")).toHaveTextContent("Not recorded");
    expect(screen.getByTestId("analytics-decision")).toHaveTextContent(
      "Decision outcome not available for this run.",
    );
    expect(screen.getByTestId("analytics-timeline-empty")).toBeTruthy();
  });

  it("drops duplicate timeline ids", () => {
    render(
      <RunAnalytics
        data={pack({
          timeline: [item({ event_id: "dup", title: "Once" }), item({ event_id: "dup", title: "Once" })],
        })}
      />,
    );
    expect(screen.getAllByTestId("analytics-timeline-item")).toHaveLength(1);
  });

  it("refreshes from the analytics API when live events arrive", async () => {
    const loadAnalytics = vi.fn().mockResolvedValue(
      pack({ overview: { ...pack().overview, activity_events: 140 } }),
    );
    const { rerender } = render(
      <RunAnalytics data={pack()} runId="run-1" liveTick={0} loadAnalytics={loadAnalytics} />,
    );
    await waitFor(() => expect(loadAnalytics).toHaveBeenCalled());
    rerender(
      <RunAnalytics data={pack()} runId="run-1" liveTick={1} loadAnalytics={loadAnalytics} />,
    );
    await waitFor(() => expect(loadAnalytics.mock.calls.length).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(screen.getByTestId("analytics-overview")).toHaveTextContent("140 events"));
  });

  it("shows SSE connection copy", () => {
    render(<RunAnalytics data={pack({ terminal: false, run_state: "EXPLORING" })} connection="interrupted" />);
    expect(screen.getByTestId("analytics-connection")).toHaveTextContent(
      "Live connection interrupted. Reconnecting…",
    );
  });
});
