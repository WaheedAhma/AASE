import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ScenarioView } from "./ScenarioView";
import { IcsBreakdown } from "./IcsBreakdown";

vi.mock("recharts", () => ({
  ResponsiveContainer: () => <div data-testid="chart" />,
  BarChart: () => null,
  Bar: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
}));

const branches = [
  {
    id: "b1",
    name: "Base",
    world_state: { demand_index: 1, cost_index: 1 },
    shocks: [],
    events: [],
    outcome: { impact: 0.7, feasibility: 0.8, risk: 0.2, stability: 0.75 },
  },
  {
    id: "b2",
    name: "Optimistic",
    world_state: { demand_index: 1.12, cost_index: 0.9 },
    shocks: [{ variable: "demand_index", before: 1, after: 1.12, description: "demand +12%" }],
    events: [],
    outcome: { impact: 0.8, feasibility: 0.85, risk: 0.15, stability: 0.82 },
  },
  {
    id: "b3",
    name: "Adverse",
    world_state: { demand_index: 0.85, cost_index: 1.2 },
    shocks: [{ variable: "demand_index", before: 1, after: 0.85, description: "demand −15%" }],
    events: [],
    outcome: { impact: 0.4, feasibility: 0.35, risk: 0.7, stability: 0.38 },
  },
];

describe("ScenarioView", () => {
  it("renders Base Optimistic Adverse cards with outcome metrics", () => {
    render(<ScenarioView branches={branches} />);
    expect(screen.getByTestId("branch-base")).toHaveTextContent("Impact");
    expect(screen.getByTestId("branch-optimistic")).toHaveTextContent("demand +12%");
    expect(screen.getByTestId("branch-adverse")).toHaveTextContent("demand");
    expect(screen.queryByText(/% chance/i)).not.toBeInTheDocument();
  });
});

describe("IcsBreakdown", () => {
  it("shows four ICS components and the required explainer", () => {
    render(
      <IcsBreakdown
        data={{
          evidence_coverage: 0.5,
          judge_agreement: 0.8,
          branch_stability: 0.4,
          verification_pass_rate: 0.6,
          composite: 0.57,
          explainer:
            "This measures agreement/coverage inside this run, not a real-world probability.",
        }}
      />,
    );
    expect(screen.getByTestId("ics-breakdown")).toHaveTextContent("Evidence coverage");
    expect(screen.getByTestId("ics-breakdown")).toHaveTextContent(
      "not a real-world probability",
    );
    expect(screen.queryByText(/chance of success/i)).not.toBeInTheDocument();
  });
});
