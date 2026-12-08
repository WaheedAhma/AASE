import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentDecisionTransparency } from "./AgentDecisionTransparency";
import type { AgentDecisionTransparencyResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentDecisionTransparencyResponse>): AgentDecisionTransparencyResponse => ({
  note: "Agent decision shows recorded decision participation, contribution, and impact for this run. It does not measure intelligence, causality, or decision quality.",
  event_note: "Only observable metadata is shown. Hidden reasoning and private content are excluded.",
  contribution_note: "Observable contribution",
  impact_note: "Observable impact",
  comparison_note: "Agent comparison is an observational aggregation of persisted run data. It is not a ranking or intelligence evaluation.",
  result_note: "Related observable decision records",
  participation_note: "Recorded decision participation",
  critique_note: "Observable critique activity",
  judge_note: "JudgeVote.judge_id is a judge identity, not proven agent authorship.",
  live_note: "The run is still in progress. Decision and contribution data may change.",
  live_records_note: "Decision records may continue to update while the run is live.",
  empty_select: "Select an agent to inspect decision participation.",
  empty_activity: "No recorded decision activity for this agent.",
  empty_proposals: "No recorded proposals for this agent.",
  empty_critiques: "No recorded critiques for this agent.",
  empty_votes: "No recorded voting activity for this agent.",
  empty_votes_run: "Voting information is not available for this run.",
  empty_result: "Final result is not available yet.",
  empty_agents: "No recorded agents for this run.",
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
    { agent_id: "launch-marketing", role: "Marketing Analyst", viewpoint: "Demand", proposal_count: 1, critique_count: 0, votes_cast: 1, decision_influence: true },
    { agent_id: "launch-sales", role: "Sales Analyst", viewpoint: null, proposal_count: 0, critique_count: 1, votes_cast: 0, decision_influence: false },
  ],
  selected_agent: { agent_id: "launch-marketing", role: "Marketing Analyst", viewpoint: "Demand", proposal_count: 1, critique_count: 0, votes_cast: 1, decision_influence: true },
  overview: {
    agent_id: "launch-marketing",
    proposal_count: 1,
    critique_count: 0,
    votes_cast: 1,
    decision_influence: true,
    decision_influence_label: "Recorded",
    contribution_units: 6,
    contribution_percentage: 60,
  },
  proposals: [{ event_id: "e-p", agent_id: "launch-marketing", candidate_id: "cand-1", timestamp: "2026-02-01T10:00:00.000Z" }],
  critiques: [],
  votes: [{ vote_id: "v1", agent_id: "launch-marketing", candidate_id: "cand-1" }],
  timeline: [{ timestamp: "2026-02-01T10:00:00.000Z", event_type: "proposal", category: "proposal", event_id: "e-p", agent_id: "launch-marketing" }],
  contribution: { contribution_units: 6, contribution_percentage: 60, note: "Observable contribution" },
  impact: { decision_influence: true, decision_influence_label: "Recorded", explanation: "A proposal from this agent is linked to the selected candidate." },
  comparison: [
    { agent_id: "launch-marketing", role: "Marketing Analyst", proposal_count: 1, critique_count: 0, votes_cast: 1, contribution_units: 6, contribution_percentage: 60, decision_influence: true },
    { agent_id: "launch-sales", role: "Sales Analyst", proposal_count: 0, critique_count: 1, votes_cast: 0, contribution_units: 0, contribution_percentage: null, decision_influence: false },
  ],
  selected_event: null,
  selected_candidate: null,
  final_result: {
    available: true,
    status: "Final result available",
    href: "/workspace/p1/runs/run-2",
    note: "Related observable decision records",
    output_id: "out-1",
    recorded_at: "2026-02-01T01:00:00.000Z",
  },
  related_links: [
    { label: "Performance", href: "/workspace/p1/runs/run-2/agents/performance?agent=launch-marketing" },
    { label: "Final Run Result", href: "/workspace/p1/runs/run-2" },
  ],
  live: false,
  empty_state: null,
  empty_activity_state: null,
  empty_proposals_state: null,
  empty_critiques_state: "No recorded critiques for this agent.",
  empty_votes_state: null,
  identity: { agent_id: "launch-marketing" },
  vote_telemetry_available: true,
  ...overrides,
});

const handlers = {
  onSelectAgent: vi.fn(),
  onSelectEvent: vi.fn(),
  onSelectCandidate: vi.fn(),
  onRetry: vi.fn(),
};

describe("AgentDecisionTransparency", () => {
  it("shows loading, error, and empty states", () => {
    const { rerender } = render(
      <AgentDecisionTransparency projectId="p1" runId="run-2" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("decision-loading")).toHaveTextContent("Loading agent decision");
    rerender(<AgentDecisionTransparency projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} />);
    expect(screen.getByTestId("decision-error")).toHaveTextContent("Agent not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(handlers.onRetry).toHaveBeenCalled();
    rerender(<AgentDecisionTransparency projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("decision-empty")).toHaveTextContent("Select an agent to inspect decision participation.");
  });

  it("renders selector, proposals, influence, comparison, and URL actions", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const onCandidate = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentDecisionTransparency
        projectId="p1"
        runId="run-2"
        data={payload({
          selected_event: { event_id: "e-p", event_type: "proposal", note: "Only observable metadata is shown. Hidden reasoning and private content are excluded." },
          selected_candidate: { candidate_id: "cand-1", status: "proposed" },
        })}
        selectedAgentId="launch-marketing"
        selectedEventId="e-p"
        selectedCandidateId="cand-1"
        viewState={{ view: "decision", run: "run-2", agent: "launch-marketing", event: "e-p", candidate: "cand-1" }}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onSelectCandidate={onCandidate}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("decision-agents")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("decision-summary")).toHaveTextContent("Proposals");
    expect(screen.getByTestId("decision-influence")).toHaveTextContent("Recorded");
    expect(screen.getByTestId("decision-contribution")).toHaveTextContent("6");
    expect(screen.getByTestId("decision-impact")).toHaveTextContent("Observable impact");
    expect(screen.getByTestId("decision-proposals")).toHaveTextContent("e-p");
    expect(screen.getByTestId("decision-critiques")).toHaveTextContent("No recorded critiques for this agent.");
    expect(screen.getByTestId("decision-votes")).toHaveTextContent("v1");
    expect(screen.getByTestId("decision-timeline")).toHaveTextContent("proposal");
    expect(screen.getByTestId("decision-event")).toHaveTextContent("e-p");
    expect(screen.getByTestId("decision-candidate")).toHaveTextContent("cand-1");
    expect(screen.getByTestId("decision-comparison")).toHaveTextContent("launch-sales");
    expect(screen.getByTestId("decision-result")).toHaveTextContent("Final result available");
    expect(within(screen.getByTestId("decision-result")).getByRole("link", { name: "Final Run Result" })).toHaveAttribute("href", "/workspace/p1/runs/run-2");
    expect(screen.getByTestId("decision-links")).toHaveTextContent("Performance");
    expect(screen.queryByText("best agent")).toBeNull();
    expect(screen.queryByText("caused the final result")).toBeNull();
    fireEvent.click(within(screen.getByTestId("decision-agents")).getByRole("button", { name: /launch-sales/ }));
    expect(onAgent).toHaveBeenCalledWith("launch-sales");
    fireEvent.click(within(screen.getByTestId("decision-proposals")).getByRole("button", { name: "e-p" }));
    expect(onEvent).toHaveBeenCalled();
    fireEvent.click(within(screen.getByTestId("decision-proposals")).getByRole("button", { name: "cand-1" }));
    expect(onCandidate).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    expect(writeText).toHaveBeenCalled();
  });

  it("shows null vs zero, live, connection, and clipboard failure", async () => {
    const live = payload({
      live: true,
      run: { ...payload().run, live: true, terminal: false, state: "EXPLORING" },
      overview: { ...payload().overview, votes_cast: null, decision_influence: null, decision_influence_label: null, critique_count: 0 },
      contribution: { contribution_units: 0, contribution_percentage: null },
      final_result: { available: false, status: "Final result is not available yet.", href: "/workspace/p1/runs/run-2", note: "Related observable decision records", output_id: null, recorded_at: null },
      empty_votes_state: "Voting information is not available for this run.",
      vote_telemetry_available: false,
      votes: [],
    });
    const { rerender } = render(
      <AgentDecisionTransparency projectId="p1" runId="run-2" data={live} selectedAgentId="launch-marketing" connection="interrupted" {...handlers} />,
    );
    expect(screen.getByTestId("decision-live")).toHaveTextContent("Connection interrupted");
    expect(screen.getByTestId("decision-summary")).toHaveTextContent("0");
    expect(screen.getByTestId("decision-summary")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("decision-votes")).toHaveTextContent("Voting information is not available for this run.");
    expect(screen.getByTestId("decision-result")).toHaveTextContent("Final result is not available yet.");
    expect(screen.getByText(/still in progress/)).toBeTruthy();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error("no")) } });
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    expect(await screen.findByTestId("decision-share-status")).toHaveTextContent("Unable to copy view link");
    expect((screen.getByTestId("decision-manual-url") as HTMLTextAreaElement).value).toContain("/agents/decision");
    rerender(<AgentDecisionTransparency projectId="p1" runId="run-2" data={live} selectedAgentId="launch-marketing" connection="restored" {...handlers} />);
    expect(screen.getByTestId("decision-live")).toHaveTextContent("Live updates restored");
    rerender(<AgentDecisionTransparency projectId="p1" runId="run-2" data={payload()} selectedAgentId="launch-marketing" connection="live" {...handlers} />);
    expect(screen.getByTestId("decision-live")).toHaveTextContent("Run completed");
  });

  it("shows select-agent empty state without fabricated scores", () => {
    render(
      <AgentDecisionTransparency
        projectId="p1"
        runId="run-2"
        data={payload({ empty_state: "Select an agent to inspect decision participation." })}
        viewState={{ view: "decision", run: "run-2" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("decision-select")).toHaveTextContent("Select an agent to inspect decision participation.");
    expect(screen.queryByText("winning agent")).toBeNull();
    expect(screen.getByTestId("decision-workspace")).toHaveTextContent("does not measure intelligence");
  });
});
