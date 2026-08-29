import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SocietyView } from "./SocietyView";
import { CandidateArena } from "./CandidateArena";
import { LaunchReport } from "./LaunchReport";
import { RunLiveStatus } from "./RunLiveStatus";

vi.mock("@xyflow/react", () => ({
  ReactFlow: () => <div data-testid="society-graph" />,
  Background: () => null,
  Controls: () => null,
}));

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  BarChart: () => <div data-testid="chart" />,
  Bar: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
}));

vi.mock("@/lib/api", () => ({
  api: {
    getProgress: () =>
      Promise.resolve({
        agent_count: 2,
        evidence_count: 1,
        branch_progress: { built: 0, expected: 3 },
      }),
    eventsUrl: () => "http://localhost/events",
    cancelRun: vi.fn(),
    getRun: vi.fn(),
    steerRun: vi.fn(),
  },
}));

class FakeSource {
  addEventListener() {}
  close() {}
  onerror = null;
}
vi.stubGlobal("EventSource", FakeSource);

describe("SocietyView", () => {
  it("shows role responsibilities, including disagreement-capable critics", () => {
    render(
      <SocietyView
        agents={[
          { id: "launch-marketing", role: "domain_expert", objective: "Grow", viewpoint: "launch now" },
          { id: "launch-risk", role: "critic", objective: "Attack", viewpoint: "controlled beta" },
        ]}
      />,
    );
    expect(screen.getByTestId("society-roster")).toHaveTextContent("Attacks weak plans");
    expect(screen.getByText(/controlled beta/)).toBeInTheDocument();
  });
});

describe("CandidateArena", () => {
  it("surfaces disagreement and verification badges", () => {
    render(
      <CandidateArena
        candidates={[
          {
            id: "c1",
            family: "launch_now",
            status: "eliminated",
            summary: "Go now",
            critic: [{ defects: [{ item: "legal_regulatory", defect: "Missing legal constraint" }] }],
            pairwise: { wins: 1, losses: 4 },
            disagreement: true,
            verification: [{ claim: "TAM", status: "unknown" }],
            scores: {},
          },
        ]}
      />,
    );
    expect(screen.getByTestId("disagreement")).toBeInTheDocument();
    expect(screen.getByText(/unknown/i)).toBeInTheDocument();
  });
});

describe("LaunchReport", () => {
  it("renders mapped sections without forbidden probability wording", () => {
    render(
      <LaunchReport
        evidenceHref="/evidence"
        pack={{
          run_id: "r1",
          recommendation: "hybrid_controlled_beta",
          rationale: ["Grounded in replay."],
          second_best: "staged_launch",
          expected_outcomes: [],
          evidence_refs: ["src-1"],
          assumptions: ["Robustness test only."],
          risks: [{ title: "Regulator delay", severity: "high", mitigation: "Hold GA" }],
          unknowns: ["Hidden KPI"],
          internal_consistency: {
            evidence_coverage: 0.5,
            judge_agreement: 0.5,
            branch_stability: 0.5,
            verification_pass_rate: 0.5,
            explainer:
              "This measures agreement/coverage inside this run, not a real-world probability.",
          },
          decision_flip_conditions: ["30 days: freeze the cohort"],
          metadata: { profile: "standard" },
        }}
      />,
    );
    expect(screen.getByTestId("report-recommendation")).toHaveTextContent("hybrid_controlled_beta");
    expect(screen.getByText(/human approval/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Execute$/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/chance of success/i)).not.toBeInTheDocument();
    expect(screen.getByText(/30 days/)).toBeInTheDocument();
  });
});

describe("RunLiveStatus cancel confirm", () => {
  it("asks before cancelling", () => {
    render(
      <RunLiveStatus
        runId="run-1"
        initial={{
          id: "run-1",
          project_id: "p",
          state: "EXPLORING",
          state_version: 1,
          query: "q",
          mode: "combined",
          profile: "fast",
          running_spend_usd: 0,
          estimated_cost_usd: null,
          cancel_reason: null,
          lease_owner: null,
          created_at: "",
          updated_at: "",
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Cancel this run/i }));
    expect(screen.getByTestId("cancel-confirm")).toBeInTheDocument();
  });
});
