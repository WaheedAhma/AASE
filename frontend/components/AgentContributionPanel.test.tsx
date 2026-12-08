import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AgentContributionPanel } from "./AgentContributionPanel";
import type { AgentContributionCard, AgentContributionResponse } from "@/lib/api";

const card = (overrides?: Partial<AgentContributionCard>): AgentContributionCard => ({
  agent_id: "launch-marketing",
  role: "domain_expert",
  contribution_units: 4,
  observed_quality_score: null,
  contribution_percentage: 34.2,
  contribution: {
    activity: { meaningful_event_count: 8, event_types: { exploration: 1 } },
    evidence: {
      context_pack_count: 1,
      context_chunk_count: 2,
      context_source_count: 1,
      evidence_ref_count: 5,
      finding_count: 2,
    },
    proposals: { count: 2, linked_candidate_count: 1 },
    critiques: { count: 3 },
    verification: {
      finding_count: 2,
      ledger_matched: 4,
      supported: 4,
      unsupported: 0,
      contradicted: 0,
    },
    decision_influence: {
      proven: false,
      selected_candidate_count: 0,
      selected_candidate_ids: [],
      votes_cast: 0,
    },
    communication: { sent: 1, received: 0 },
    execution: { runs: 1, successes: 1, failures: 0, duration_ms: 12 },
    model: {
      calls: 1,
      input_tokens: 10,
      output_tokens: 4,
      total_tokens: 14,
      cost_usd: 0.01,
      latency_ms: 50,
    },
  },
  score_explanation:
    "contribution_percentage 34.2% from contribution_units=4. Counts: 8 meaningful activity events; 5 unique evidence references; 2 proposals; 3 critiques; 4 claim-ledger supported matches.",
  limitations: ["Contribution uses persisted event and row counts only."],
  formulas: { contribution: "units", observed_quality_score: "null unless ledger" },
  ...overrides,
});

const pack = (agents: AgentContributionCard[], terminal = true): AgentContributionResponse => ({
  run_id: "run-1",
  run_state: terminal ? "SYNTHESIZING" : "EXPLORING",
  terminal,
  formulas: {},
  agents,
  summary: {
    run_id: "run-1",
    agent_count: agents.length,
    agents_with_contribution_units: agents.filter((row) => row.contribution_units > 0).length,
    contribution_unit_total: agents.reduce((sum, row) => sum + row.contribution_units, 0),
    percentages_available: terminal,
    quality_scores_available: agents.some((row) => row.observed_quality_score !== null),
  },
});

describe("AgentContributionPanel", () => {
  it("renders contribution metrics and explanation", () => {
    render(
      <AgentContributionPanel
        card={card()}
        pack={pack([card(), card({ agent_id: "launch-risk", contribution_percentage: 65.8, contribution_units: 2 })])}
      />,
    );
    expect(screen.getByTestId("contrib-percent")).toHaveTextContent("34.2%");
    expect(screen.getByTestId("contrib-quality")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("contrib-evidence")).toHaveTextContent("5");
    expect(screen.getByTestId("contrib-verified")).toHaveTextContent("4");
    expect(screen.getByTestId("contrib-explanation")).toHaveTextContent("8 meaningful activity events");
    expect(screen.getByTestId("contrib-compare")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("contrib-compare")).toHaveTextContent("N/A");
  });

  it("handles null contribution percentage", () => {
    render(
      <AgentContributionPanel card={card({ contribution_percentage: null })} pack={pack([card({ contribution_percentage: null })], false)} />,
    );
    expect(screen.getByTestId("contrib-percent")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("contribution-pending")).toHaveTextContent("still being calculated");
  });

  it("renders empty and error states", () => {
    const { rerender } = render(<AgentContributionPanel card={null} pack={null} />);
    expect(screen.getByTestId("contribution-empty")).toBeTruthy();
    rerender(<AgentContributionPanel card={null} pack={null} error="Unable to load contribution." />);
    expect(screen.getByTestId("contribution-error")).toHaveTextContent("Unable to load contribution.");
    rerender(<AgentContributionPanel card={null} pack={null} loading />);
    expect(screen.getByTestId("contribution-loading")).toBeTruthy();
  });
});
