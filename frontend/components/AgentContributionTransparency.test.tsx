import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentContributionTransparency } from "./AgentContributionTransparency";
import type { AgentContributionTransparencyResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentContributionTransparencyResponse>): AgentContributionTransparencyResponse => ({
  note: "Agent contribution shows recorded contribution telemetry from the existing contribution builder. These are existing contribution inputs/telemetry, not newly calculated scores. It does not measure intelligence, ranking, or agent quality.",
  event_note: "Only observable contribution metadata is shown. Private reasoning and content are excluded.",
  privacy_note: "Only observable contribution metadata is shown. Private reasoning and content are excluded.",
  evidence_note: "Evidence content is private; only observable references and counts are shown.",
  related_note: "Related observable decision records",
  influence_note: "Decision influence is based on the existing recorded telemetry.",
  addend_note: "These are existing contribution inputs/telemetry, not newly calculated scores.",
  formula: "contribution_units = meaningful_activity_events + unique_evidence_refs + proposal_count + critique_count.",
  live_note: "The run is still in progress. Contribution data may change.",
  empty_select: "Select an agent to inspect contribution activity.",
  empty_contribution: "No recorded contribution activity for this agent.",
  empty_voting: "Voting information is not available for this run.",
  empty_voting_agent: "No recorded voting activity for this agent.",
  empty_verification: "Verification information is not available for this run.",
  empty_percentage: "Contribution percentage is not available until the run has a terminal denominator.",
  empty_agents: "No recorded agents for this run.",
  empty_result: "Final result is not available yet.",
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
    { agent_id: "launch-marketing", role: "Marketing Analyst", viewpoint: "Customer acquisition", units: 3, percentage: 75 },
    { agent_id: "launch-sales", role: "Sales Analyst", viewpoint: null, units: 0, percentage: 25 },
  ],
  selected_agent: {
    agent_id: "launch-marketing",
    role: "Marketing Analyst",
    viewpoint: "Customer acquisition",
    units: 3,
    percentage: 75,
  },
  summary: {
    units: 3,
    percentage: 75,
    percentage_note: null,
    meaningful_event_count: 1,
    evidence_reference_count: 1,
    proposal_count: 1,
    critique_count: 0,
    votes_cast: null,
  },
  activity_inputs: {
    meaningful_event_count: 1,
    event_types: { conversation: 0, critic: 0, exploration: 1, proposal: 1, steer: 0 },
    evidence_ref_count: 1,
    proposal_count: 1,
    critique_count: 0,
    note: "These are existing contribution inputs/telemetry, not newly calculated scores.",
  },
  evidence: {
    evidence_reference_count: 1,
    source_count: 0,
    context_pack_count: 1,
    finding_count: 1,
    note: "Evidence content is private; only observable references and counts are shown.",
  },
  proposals: [{ event_id: "e-prop", timestamp: "2026-02-01T10:32:14.000Z", event_type: "proposal", note: "Related observable decision records" }],
  critiques: [],
  voting: {
    votes_cast: null,
    note: "Voting information is not available for this run.",
    empty: "Voting information is not available for this run.",
  },
  verification: {
    finding_count: 1,
    ledger_matched: null,
    supported: null,
    unsupported: null,
    contradicted: null,
  },
  decision: {
    decision_influence: false,
    proven: false,
    selected_candidate_count: 0,
    selected_candidate_ids: [],
    linked_candidate_count: 0,
    note: "Decision influence is based on the existing recorded telemetry.",
  },
  comparison: [
    { agent_id: "launch-marketing", role: "Marketing Analyst", units: 3, percentage: 75, selected: true },
    { agent_id: "launch-sales", role: "Sales Analyst", units: 0, percentage: 25, selected: false },
  ],
  limitations: ["Contribution uses persisted event and row counts only; it is not intelligence or skill."],
  timeline: [
    {
      timestamp: "2026-02-01T10:32:10.000Z",
      category: "activity",
      event_type: "exploration",
      title: "Observable activity",
      event_id: "e-explore",
      agent_id: "launch-marketing",
      note: "Related observable decision records",
      related_event_id: "e-explore",
    },
  ],
  selected_event: {
    timestamp: "2026-02-01T10:32:10.000Z",
    category: "activity",
    event_type: "exploration",
    title: "Observable activity",
    event_id: "e-explore",
    agent_id: "launch-marketing",
    note: "Related observable decision records",
    related_event_id: "e-explore",
  },
  final_result: {
    available: true,
    status: "Final result available",
    href: "/workspace/p1/runs/run-2",
    note: "Final result available",
    output_id: "out-1",
    recorded_at: "2026-02-01T11:00:00.000Z",
  },
  related_links: [
    { label: "Performance", href: "/workspace/p1/runs/run-2/agents/performance?agent=launch-marketing" },
    { label: "View Final Result", href: "/workspace/p1/runs/run-2" },
  ],
  live: false,
  empty_state: null,
  limit: 200,
  offset: 0,
  total: 1,
  ...overrides,
});

const handlers = {
  onSelectAgent: vi.fn(),
  onSelectEvent: vi.fn(),
  onRetry: vi.fn(),
};

describe("AgentContributionTransparency", () => {
  it("shows loading, error, and empty states", () => {
    const { rerender } = render(
      <AgentContributionTransparency projectId="p1" runId="run-2" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("contribution-transparency-loading")).toHaveTextContent("Loading agent contribution");
    rerender(
      <AgentContributionTransparency projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} />,
    );
    expect(screen.getByTestId("contribution-transparency-error")).toHaveTextContent("Agent not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(handlers.onRetry).toHaveBeenCalled();
    rerender(<AgentContributionTransparency projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("contribution-transparency-empty")).toHaveTextContent(
      "Select an agent to inspect contribution activity.",
    );
  });

  it("renders selected agent, units, percentage, inputs, timeline, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentContributionTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        selectedEventId="e-explore"
        viewState={{ view: "contribution", run: "run-2", agent: "launch-marketing", event: "e-explore" }}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("contribution-workspace")).toHaveTextContent("Agent Contribution");
    expect(screen.getByTestId("contribution-overview")).toHaveTextContent("3");
    expect(screen.getByTestId("contribution-percentage")).toHaveTextContent("75%");
    expect(screen.getByTestId("contribution-inputs")).toHaveTextContent("existing contribution inputs");
    expect(screen.getByTestId("contribution-evidence")).toHaveTextContent("Evidence references");
    expect(screen.getByTestId("contribution-proposals")).toHaveTextContent("Observable proposal activity");
    expect(screen.getByTestId("contribution-voting")).toHaveTextContent("Voting information is not available for this run.");
    expect(screen.getByTestId("contribution-verification")).toHaveTextContent("Verification information is not available for this run.");
    expect(screen.getByTestId("contribution-timeline")).toHaveTextContent("Observable activity");
    expect(screen.getByTestId("contribution-inspector")).toHaveTextContent("e-explore");
    expect(screen.getByTestId("contribution-result")).toHaveTextContent("Final result available");
    expect(screen.getByTestId("contribution-workspace")).toHaveTextContent(
      "Only observable contribution metadata is shown. Private reasoning and content are excluded.",
    );
    expect(screen.queryByText(/this agent caused the decision/i)).toBeNull();
    expect(screen.queryByText(/best agent/i)).toBeNull();
    fireEvent.click(within(screen.getByTestId("contribution-agents")).getByRole("button", { name: /launch-sales/ }));
    expect(onAgent).toHaveBeenCalledWith("launch-sales");
    fireEvent.click(within(screen.getByTestId("contribution-timeline")).getByRole("button", { name: /Observable activity/ }));
    expect(onEvent).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("contribution-share-status")).toHaveTextContent("View link copied"));
    expect(writeText.mock.calls[0][0]).toContain("/agents/contribution");
    expect(writeText.mock.calls[0][0]).not.toContain("view=contribution");
    expect(screen.getByTestId("contribution-live")).toHaveTextContent("Run completed");
  });

  it("shows null vs zero, empty states, live refresh, and unavailable result", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("no")) },
    });
    const empty = payload({
      live: true,
      selected_event: null,
      summary: {
        units: 0,
        percentage: null,
        percentage_note: "Contribution percentage is not available until the run has a terminal denominator.",
        meaningful_event_count: 0,
        evidence_reference_count: null,
        proposal_count: 0,
        critique_count: 0,
        votes_cast: null,
      },
      activity_inputs: {
        meaningful_event_count: 0,
        event_types: {},
        evidence_ref_count: null,
        proposal_count: 0,
        critique_count: 0,
        note: "These are existing contribution inputs/telemetry, not newly calculated scores.",
      },
      evidence: {
        evidence_reference_count: null,
        source_count: 0,
        context_pack_count: 0,
        finding_count: null,
        note: "Evidence content is private; only observable references and counts are shown.",
      },
      proposals: [],
      critiques: [],
      voting: {
        votes_cast: null,
        note: "Voting information is not available for this run.",
        empty: "Voting information is not available for this run.",
      },
      verification: {
        finding_count: null,
        ledger_matched: null,
        supported: null,
        unsupported: null,
        contradicted: null,
      },
      timeline: [],
      selected_agent: {
        agent_id: "launch-sales",
        role: "Sales Analyst",
        viewpoint: null,
        units: 0,
        percentage: null,
      },
      final_result: {
        available: false,
        status: "Final result is not available yet.",
        href: "/workspace/p1/runs/run-2",
        note: "The run is still in progress. Contribution data may change.",
        output_id: null,
        recorded_at: null,
      },
      empty_state: "No recorded contribution activity for this agent.",
    });
    const loadContribution = vi.fn().mockResolvedValue(payload({ live: true }));
    const restored = payload({ live: true });
    restored.run = { ...restored.run, terminal: false, live: true, state: "EXPLORING" };
    const { rerender } = render(
      <AgentContributionTransparency
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-sales"
        connection="interrupted"
        viewState={{ view: "contribution", run: "run-2", agent: "launch-sales" }}
        {...handlers}
        onResetView={vi.fn()}
        onClearSelection={vi.fn()}
      />,
    );
    expect(screen.getByTestId("contribution-overview")).toHaveTextContent("0");
    expect(screen.getByTestId("contribution-percentage")).toHaveTextContent(
      "Contribution percentage is not available until the run has a terminal denominator.",
    );
    expect(screen.getByTestId("contribution-overview")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("contribution-timeline")).toHaveTextContent("No recorded contribution activity for this agent.");
    expect(screen.getByTestId("contribution-result")).toHaveTextContent("Final result is not available yet.");
    expect(screen.getByTestId("contribution-live")).toHaveTextContent("Connection interrupted");
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("contribution-share-status")).toHaveTextContent("Unable to copy view link"));
    expect((screen.getByTestId("contribution-manual-url") as HTMLTextAreaElement).value).toContain("/agents/contribution");
    rerender(
      <AgentContributionTransparency
        projectId="p1"
        runId="run-2"
        data={restored}
        selectedAgentId="launch-marketing"
        connection="restored"
        liveTick={1}
        loadContribution={loadContribution}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("contribution-live")).toHaveTextContent("Live updates restored");
    await waitFor(() => expect(loadContribution).toHaveBeenCalled());
    rerender(
      <AgentContributionTransparency
        projectId="p1"
        runId="run-2"
        data={restored}
        selectedAgentId="launch-marketing"
        connection="live"
        liveTick={2}
        loadContribution={loadContribution}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("contribution-live")).toHaveTextContent("● Live");
  });

  it("shows select-agent empty state without ranking language", () => {
    render(
      <AgentContributionTransparency
        projectId="p1"
        runId="run-2"
        data={payload({ empty_state: "Select an agent to inspect contribution activity." })}
        viewState={{ view: "contribution", run: "run-2" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("contribution-select-agent")).toHaveTextContent("Select an agent to inspect contribution activity.");
    expect(screen.queryByTestId("contribution-overview")).toBeNull();
    expect(screen.getByTestId("contribution-workspace")).toHaveTextContent("does not measure intelligence");
  });

  it("keeps event out of the share URL when no agent is selected", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(
      <AgentContributionTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedEventId="e-explore"
        viewState={{ view: "contribution", run: "run-2", event: "e-explore" }}
        {...handlers}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toContain("/agents/contribution");
    expect(writeText.mock.calls[0][0]).not.toContain("event=");
    expect(writeText.mock.calls[0][0]).not.toContain("agent=");
  });
});
