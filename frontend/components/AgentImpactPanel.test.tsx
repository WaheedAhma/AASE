import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentImpactPanel } from "./AgentImpactPanel";
import type { AgentImpactCard, AgentImpactResponse } from "@/lib/api";

const card = (overrides?: Partial<AgentImpactCard>): AgentImpactCard => ({
  agent_id: "launch-marketing",
  role: "domain_expert",
  findings: {
    count: 3,
    evidence_ref_count: 7,
    unique_evidence_refs: 5,
    evidence_refs: ["s1", "s2", "s3", "s4", "s5"],
  },
  proposals: { count: 2, linked_candidates: 1, linked_candidate_ids: ["c1"] },
  critique: { count: 1 },
  decision: {
    linked_candidate_count: 1,
    selected_candidate_count: 1,
    selected_candidate_ids: ["c1"],
    decision_influence: true,
    explanation: "A proposal from this agent is linked to the selected candidate.",
  },
  judging: {
    votes_cast: 0,
    agent_identity_proven: false,
    note: "Votes do not prove authorship or decision influence.",
  },
  final_output: { recommendation_match: true },
  ...overrides,
});

const pack = (agents: AgentImpactCard[], terminal = true): AgentImpactResponse => ({
  run_id: "run-1",
  run_state: terminal ? "SYNTHESIZING" : "EXPLORING",
  terminal,
  agents,
  summary: {
    agents_with_findings: 1,
    agents_with_evidence: 1,
    agents_with_proposals: 1,
    agents_with_linked_candidates: 1,
    agents_with_selected_candidates: terminal ? 1 : 0,
    total_evidence_refs: 7,
    total_proposals: 2,
    total_critiques: 1,
  },
  limitations: ["Impact reports persisted relationships only."],
});

describe("AgentImpactPanel", () => {
  it("renders evidence, proposal, decision, and judging sections", () => {
    render(<AgentImpactPanel card={card()} pack={pack([card()])} />);
    expect(screen.getByTestId("agent-impact")).toBeTruthy();
    expect(screen.getByTestId("impact-evidence")).toHaveTextContent("Findings");
    expect(screen.getByTestId("impact-evidence")).toHaveTextContent("3");
    expect(screen.getByTestId("impact-proposals")).toHaveTextContent("Linked candidates");
    expect(screen.getByTestId("impact-proven")).toHaveTextContent("Proven relationship");
    expect(screen.getByTestId("impact-judging")).toHaveTextContent("Votes do not prove authorship");
    expect(screen.getByTestId("impact-complete")).toHaveTextContent("Impact analysis complete");
    fireEvent.click(screen.getByText("View evidence IDs"));
    expect(screen.getByTestId("impact-evidence-ids")).toHaveTextContent("s1");
  });

  it("renders the run-level table without ranking copy", () => {
    const other = card({
      agent_id: "launch-risk",
      findings: { count: 2, evidence_ref_count: 4, unique_evidence_refs: 4, evidence_refs: [] },
      proposals: { count: 1, linked_candidates: 0, linked_candidate_ids: [] },
      decision: {
        linked_candidate_count: 0,
        selected_candidate_count: 0,
        selected_candidate_ids: [],
        decision_influence: false,
        explanation: "No proven decision influence for this agent.",
      },
    });
    render(<AgentImpactPanel card={card()} pack={pack([card(), other])} />);
    expect(screen.getByTestId("impact-table")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("impact-table")).toHaveTextContent("launch-risk");
    expect(screen.getByTestId("impact-table")).toHaveTextContent("not intelligence or performance rankings");
    expect(screen.queryByText(/leaderboard/i)).toBeNull();
  });

  it("handles empty, loading, error, and live states", () => {
    const { rerender } = render(<AgentImpactPanel card={null} pack={null} />);
    expect(screen.getByTestId("impact-empty")).toHaveTextContent("No impact data for this agent.");
    rerender(<AgentImpactPanel card={null} pack={null} loading />);
    expect(screen.getByTestId("impact-loading")).toBeTruthy();
    rerender(<AgentImpactPanel card={null} pack={null} error="Unable to load impact." />);
    expect(screen.getByTestId("impact-error")).toHaveTextContent("Unable to load impact.");
    const liveCard = card({
      decision: {
        ...card().decision,
        decision_influence: null,
        selected_candidate_count: null,
        explanation: "No proven decision influence for this agent.",
      },
    });
    rerender(<AgentImpactPanel card={liveCard} pack={pack([liveCard], false)} />);
    expect(screen.getByTestId("impact-pending")).toHaveTextContent("Impact is still being calculated");
    expect(screen.getByTestId("impact-unproven")).toHaveTextContent("No proven decision influence");
  });

  it("shows empty findings and proposals copy", () => {
    const empty = card({
      findings: { count: 0, evidence_ref_count: 0, unique_evidence_refs: 0, evidence_refs: [] },
      proposals: { count: 0, linked_candidates: 0, linked_candidate_ids: [] },
    });
    render(<AgentImpactPanel card={empty} pack={pack([empty])} />);
    expect(screen.getByTestId("impact-evidence")).toHaveTextContent(
      "No exploration findings recorded for this agent.",
    );
    expect(screen.getByTestId("impact-proposals")).toHaveTextContent("No proposals recorded for this agent.");
  });

  it("refreshes from the impact API when live events arrive", async () => {
    const loadImpact = vi.fn().mockResolvedValue(pack([card({ findings: { ...card().findings, count: 4 } })]));
    const { rerender } = render(
      <AgentImpactPanel
        card={card()}
        pack={pack([card()])}
        runId="run-1"
        liveTick={0}
        loadImpact={loadImpact}
      />,
    );
    await waitFor(() => expect(loadImpact).toHaveBeenCalled());
    rerender(
      <AgentImpactPanel
        card={card()}
        pack={pack([card()])}
        runId="run-1"
        liveTick={1}
        loadImpact={loadImpact}
      />,
    );
    await waitFor(() => expect(loadImpact.mock.calls.length).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(screen.getByTestId("impact-evidence")).toHaveTextContent("4"));
  });
});
