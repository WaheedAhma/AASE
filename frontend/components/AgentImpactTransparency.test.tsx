import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentImpactTransparency } from "./AgentImpactTransparency";
import type { AgentImpactTransparencyResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentImpactTransparencyResponse>): AgentImpactTransparencyResponse => ({
  note: "Agent impact and decision influence shows recorded relationships from the existing impact builder. It does not measure intelligence, ranking, or causal responsibility.",
  event_note: "Only observable impact and decision metadata is shown. Private reasoning and content are excluded.",
  privacy_note: "Only observable impact and decision metadata is shown. Private reasoning and content are excluded.",
  evidence_note: "Evidence content is private; only observable references are shown.",
  memory_note: "Memory content is private; only observable metadata is shown.",
  related_note: "Related observable record",
  influence_note: "Decision influence is shown only when recorded by the existing decision/impact builder. It is not inferred from activity.",
  contribution_note: "Contribution is an observable input to the run; it is not presented as proof of causality.",
  live_note: "The run is still in progress. Impact and decision data may change.",
  empty_select: "Select an agent to inspect impact and decision influence.",
  empty_impact: "No recorded impact activity for this agent.",
  empty_influence: "Decision influence is not available for this run.",
  empty_voting: "Voting information is not available for this run.",
  empty_voting_agent: "No recorded voting activity for this agent.",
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
    { agent_id: "launch-marketing", role: "Marketing Analyst", viewpoint: null, findings_count: 1, proposal_count: 1, critique_count: 0, decision_influence: true },
    { agent_id: "launch-sales", role: "Sales Analyst", viewpoint: null, findings_count: 0, proposal_count: 0, critique_count: 1, decision_influence: false },
  ],
  selected_agent: {
    agent_id: "launch-marketing",
    role: "Marketing Analyst",
    viewpoint: null,
    findings_count: 1,
    proposal_count: 1,
    critique_count: 0,
    decision_influence: true,
  },
  observable_impact: {
    findings_count: 1,
    proposal_count: 1,
    critique_count: 0,
    linked_candidate_count: 1,
    linked_candidate_ids: ["cand-1"],
    selected_candidate_count: 1,
    selected_candidate_ids: ["cand-1"],
    evidence_ref_count: 1,
    unique_evidence_refs: 1,
    evidence_refs: ["s1"],
  },
  decision_influence: {
    decision_influence: true,
    decision_influence_label: "Recorded",
    note: "Decision influence is shown only when recorded by the existing decision/impact builder. It is not inferred from activity.",
    empty: null,
  },
  contribution: {
    contribution_units: 3,
    contribution_percentage: 75,
    percentage_note: null,
    meaningful_event_count: 1,
    evidence_ref_count: 1,
    proposal_count: 1,
    critique_count: 0,
    verification: { ledger_matched: null },
    note: "Contribution is an observable input to the run; it is not presented as proof of causality.",
  },
  evidence: { evidence_ref_count: 1, unique_evidence_refs: 1, evidence_refs: ["s1"], note: "Evidence content is private; only observable references are shown." },
  research: { research_activity_count: 1, source_count: null, evidence_reference_count: 1, note: "Related observable record" },
  memory: { memory_count: 1, memory_stored_count: 1, note: "Memory content is private; only observable metadata is shown." },
  proposals: [
    { event_id: "e-prop", agent_id: "launch-marketing", timestamp: "2026-02-01T10:32:14.000Z", event_type: "proposal", candidate_id: "cand-1", status: "proposed", related_event_id: "e-prop", note: "Related observable record" },
  ],
  critiques: [],
  voting: { votes_cast: null, agent_identity_proven: null, note: "Voting information is not available for this run.", empty: "Voting information is not available for this run." },
  related_records: [],
  communications: [
    { communication_id: "msg-1", timestamp: "2026-02-01T10:32:13.000Z", sender_agent_id: "launch-marketing", receiver_agent_id: "orchestrator", communication_type: "proposal", related_event_id: "e-prop", note: "Related observable record" },
  ],
  comparison: [
    { agent_id: "launch-marketing", role: "Marketing Analyst", findings_count: 1, proposal_count: 1, decision_influence: true, contribution_units: 3, selected: true },
    { agent_id: "launch-sales", role: "Sales Analyst", findings_count: 0, proposal_count: 0, decision_influence: false, contribution_units: 1, selected: false },
  ],
  limitations: ["Impact reports persisted relationships only."],
  performance_activity_count: 2,
  timeline: [
    {
      timestamp: "2026-02-01T10:32:10.000Z",
      category: "contribution",
      event_type: "exploration",
      title: "Recorded contribution",
      event_id: "e-explore",
      agent_id: "launch-marketing",
      note: "Related observable record",
      related_event_id: "e-explore",
      candidate_id: null,
    },
  ],
  selected_event: {
    timestamp: "2026-02-01T10:32:10.000Z",
    category: "contribution",
    event_type: "exploration",
    title: "Recorded contribution",
    event_id: "e-explore",
    agent_id: "launch-marketing",
    note: "Related observable record",
    related_event_id: "e-explore",
    candidate_id: null,
  },
  selected_candidate: { candidate_id: "cand-1", status: "proposed", note: "Related observable record" },
  final_result: {
    available: true,
    status: "Final result available",
    href: "/workspace/p1/runs/run-2",
    note: "Final result available",
    output_id: "out-1",
    recorded_at: "2026-02-01T11:00:00.000Z",
  },
  related_links: [{ label: "Contribution", href: "/workspace/p1/runs/run-2/agents/contribution?agent=launch-marketing" }],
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

describe("AgentImpactTransparency", () => {
  it("shows loading, error, and empty states", () => {
    const { rerender } = render(
      <AgentImpactTransparency projectId="p1" runId="run-2" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("impact-transparency-loading")).toHaveTextContent("Loading agent impact");
    rerender(<AgentImpactTransparency projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} />);
    expect(screen.getByTestId("impact-transparency-error")).toHaveTextContent("Agent not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(handlers.onRetry).toHaveBeenCalled();
    rerender(<AgentImpactTransparency projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("impact-transparency-empty")).toHaveTextContent("Select an agent to inspect impact and decision influence.");
  });

  it("renders selected agent, recorded influence, proposals, timeline, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const onCandidate = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentImpactTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        selectedEventId="e-explore"
        selectedCandidateId="cand-1"
        viewState={{ view: "impact", run: "run-2", agent: "launch-marketing", event: "e-explore", candidate: "cand-1" }}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onSelectCandidate={onCandidate}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("impact-workspace")).toHaveTextContent("Agent Impact");
    expect(screen.getByTestId("impact-observable")).toHaveTextContent("1");
    expect(screen.getByTestId("impact-influence")).toHaveTextContent("Recorded");
    expect(screen.getByTestId("impact-influence")).toHaveTextContent("not inferred from activity");
    expect(screen.getByTestId("impact-contribution")).toHaveTextContent("3");
    expect(screen.getByTestId("impact-evidence")).toHaveTextContent("Evidence content is private");
    expect(screen.getByTestId("impact-evidence")).toHaveTextContent("Memory content is private");
    expect(screen.getByTestId("impact-proposals")).toHaveTextContent("Observable proposal activity");
    expect(screen.getByTestId("impact-voting")).toHaveTextContent("Voting information is not available for this run.");
    expect(screen.getByTestId("impact-communications")).toHaveTextContent("launch-marketing → orchestrator");
    expect(screen.getByTestId("impact-timeline")).toHaveTextContent("Recorded contribution");
    expect(screen.getByTestId("impact-comparison")).toHaveTextContent("launch-sales");
    expect(screen.getByTestId("impact-inspector")).toHaveTextContent("e-explore");
    expect(screen.getByTestId("impact-selected-candidate")).toHaveTextContent("cand-1");
    expect(screen.getByTestId("impact-result")).toHaveTextContent("Final result available");
    expect(screen.getByTestId("impact-workspace")).toHaveTextContent("Only observable impact and decision metadata is shown.");
    expect(screen.queryByText(/caused the decision/i)).toBeNull();
    expect(screen.queryByText(/best agent/i)).toBeNull();
    fireEvent.click(within(screen.getByTestId("impact-agents")).getByRole("button", { name: /launch-sales/ }));
    expect(onAgent).toHaveBeenCalledWith("launch-sales");
    fireEvent.click(within(screen.getByTestId("impact-timeline")).getByRole("button", { name: /Recorded contribution/ }));
    expect(onEvent).toHaveBeenCalled();
    fireEvent.click(within(screen.getByTestId("impact-proposals")).getByRole("button", { name: /Observable proposal activity/ }));
    expect(onCandidate).toHaveBeenCalledWith("cand-1");
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("impact-share-status")).toHaveTextContent("View link copied"));
    expect(writeText.mock.calls[0][0]).toContain("/agents/impact");
    expect(writeText.mock.calls[0][0]).toContain("candidate=cand-1");
    expect(writeText.mock.calls[0][0]).not.toContain("view=impact");
    expect(screen.getByTestId("impact-live")).toHaveTextContent("Run completed");
  });

  it("shows not recorded, unavailable, zero vs null, live refresh, and empty result", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("no")) },
    });
    const empty = payload({
      live: true,
      selected_event: null,
      selected_candidate: null,
      observable_impact: {
        findings_count: 0,
        proposal_count: 0,
        critique_count: 0,
        linked_candidate_count: 0,
        linked_candidate_ids: [],
        selected_candidate_count: null,
        selected_candidate_ids: [],
        evidence_ref_count: 0,
        unique_evidence_refs: 0,
        evidence_refs: [],
      },
      decision_influence: {
        decision_influence: null,
        decision_influence_label: "Not available for this run",
        note: "Decision influence is shown only when recorded by the existing decision/impact builder. It is not inferred from activity.",
        empty: "Decision influence is not available for this run",
      },
      contribution: {
        contribution_units: 0,
        contribution_percentage: null,
        percentage_note: "Contribution percentage is not available until the run has a terminal denominator.",
        meaningful_event_count: 0,
        evidence_ref_count: null,
        proposal_count: 0,
        critique_count: 0,
        verification: { ledger_matched: null },
        note: "Contribution is an observable input to the run; it is not presented as proof of causality.",
      },
      voting: { votes_cast: 0, agent_identity_proven: false, note: "Judge note", empty: "No recorded voting activity for this agent." },
      proposals: [],
      critiques: [],
      communications: [],
      timeline: [],
      selected_agent: { agent_id: "launch-sales", role: "Sales Analyst", viewpoint: null, findings_count: 0, proposal_count: 0, critique_count: 0, decision_influence: false },
      final_result: {
        available: false,
        status: "Final result is not available yet.",
        href: "/workspace/p1/runs/run-2",
        note: "The run is still in progress. Impact and decision data may change.",
        output_id: null,
        recorded_at: null,
      },
    });
    const loadImpact = vi.fn().mockResolvedValue(payload({ live: true }));
    const restored = payload({ live: true });
    restored.run = { ...restored.run, terminal: false, live: true, state: "EXPLORING" };
    const { rerender } = render(
      <AgentImpactTransparency
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-sales"
        connection="interrupted"
        viewState={{ view: "impact", run: "run-2", agent: "launch-sales" }}
        {...handlers}
        onResetView={vi.fn()}
        onClearSelection={vi.fn()}
      />,
    );
    expect(screen.getByTestId("impact-observable")).toHaveTextContent("0");
    expect(screen.getByTestId("impact-influence")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("impact-contribution")).toHaveTextContent("Contribution percentage is not available until the run has a terminal denominator.");
    expect(screen.getByTestId("impact-voting")).toHaveTextContent("No recorded voting activity for this agent.");
    expect(screen.getByTestId("impact-timeline")).toHaveTextContent("No recorded impact activity for this agent.");
    expect(screen.getByTestId("impact-result")).toHaveTextContent("Final result is not available yet.");
    expect(screen.getByTestId("impact-live")).toHaveTextContent("Connection interrupted");
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("impact-share-status")).toHaveTextContent("Unable to copy view link"));
    expect((screen.getByTestId("impact-manual-url") as HTMLTextAreaElement).value).toContain("/agents/impact");
    rerender(
      <AgentImpactTransparency
        projectId="p1"
        runId="run-2"
        data={payload({
          decision_influence: {
            decision_influence: false,
            decision_influence_label: "Not recorded",
            note: "Decision influence is shown only when recorded by the existing decision/impact builder. It is not inferred from activity.",
            empty: "No recorded decision influence",
          },
        })}
        selectedAgentId="launch-marketing"
        {...handlers}
      />,
    );
    expect(screen.getByTestId("impact-influence")).toHaveTextContent("Not recorded");
    rerender(
      <AgentImpactTransparency projectId="p1" runId="run-2" data={restored} selectedAgentId="launch-marketing" connection="restored" liveTick={1} loadImpact={loadImpact} {...handlers} />,
    );
    expect(screen.getByTestId("impact-live")).toHaveTextContent("Live updates restored");
    await waitFor(() => expect(loadImpact).toHaveBeenCalled());
    rerender(
      <AgentImpactTransparency projectId="p1" runId="run-2" data={restored} selectedAgentId="launch-marketing" connection="live" liveTick={2} loadImpact={loadImpact} {...handlers} />,
    );
    expect(screen.getByTestId("impact-live")).toHaveTextContent("● Live");
  });

  it("shows select-agent empty state without ranking language", () => {
    render(
      <AgentImpactTransparency
        projectId="p1"
        runId="run-2"
        data={payload({ empty_state: "Select an agent to inspect impact and decision influence." })}
        viewState={{ view: "impact", run: "run-2" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("impact-select-agent")).toHaveTextContent("Select an agent to inspect impact and decision influence.");
    expect(screen.queryByTestId("impact-observable")).toBeNull();
  });

  it("keeps event and candidate out of the share URL when no agent is selected", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(
      <AgentImpactTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedEventId="e-explore"
        selectedCandidateId="cand-1"
        viewState={{ view: "impact", run: "run-2", event: "e-explore", candidate: "cand-1" }}
        {...handlers}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toContain("/agents/impact");
    expect(writeText.mock.calls[0][0]).not.toContain("event=");
    expect(writeText.mock.calls[0][0]).not.toContain("candidate=");
    expect(writeText.mock.calls[0][0]).not.toContain("agent=");
  });
});
