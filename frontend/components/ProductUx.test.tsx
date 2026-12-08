import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SocietyView } from "./SocietyView";
import { CandidateArena } from "./CandidateArena";
import { LaunchReport } from "./LaunchReport";
import { ConversationLog } from "./ConversationLog";
import { AgentIntakeFlow } from "./AgentIntakeFlow";
import { RunLiveStatus } from "./RunLiveStatus";
import { RunNav } from "./RunNav";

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

  it("shows the built system prompt when intake is present", () => {
    render(
      <SocietyView
        agents={[
          {
            id: "launch-risk",
            role: "critic",
            objective: "Attack",
            viewpoint: "controlled beta",
            intake: {
              system_prompt: "You are in a product-launch meeting. Speak as your role only.",
              role_prompt: "You are critic named launch-risk. Viewpoint: controlled beta.",
              user_prompt_shape: "Founder question: {founder_question}",
              data_inputs: ["Founder question"],
              memory_scope: "team",
              memory_rule: "Same-role messages only.",
              forbidden_behaviors: [],
              allowed_tools: ["context_pack"],
              model_tier: "expert",
            },
          },
        ]}
      />,
    );
    fireEvent.click(screen.getByText(/System prompt, memory, data/i));
    expect(screen.getByTestId("system-prompt-launch-risk")).toHaveTextContent(
      "product-launch meeting",
    );
  });
});

describe("AgentIntakeFlow", () => {
  it("shows the seven intake stages", () => {
    render(<AgentIntakeFlow />);
    expect(screen.getByTestId("agent-intake-flow")).toHaveTextContent("Meeting prompt");
    expect(screen.getByTestId("agent-intake-flow")).toHaveTextContent("Trust gate");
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

describe("RunNav", () => {
  it("includes the Agents workspace link", () => {
    render(<RunNav projectId="p" runId="r" />);
    expect(screen.getByRole("link", { name: "Agents" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents",
    );
    expect(screen.getByRole("link", { name: "Analytics" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/analytics",
    );
    expect(screen.getByRole("link", { name: "Compare" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/compare",
    );
    expect(screen.getByRole("link", { name: "Transparency" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/transparency",
    );
    expect(screen.getByRole("link", { name: "Profile" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/profile",
    );
    expect(screen.getByRole("link", { name: "Activity" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/activity",
    );
    expect(screen.getByRole("link", { name: "Collaboration" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/collaboration",
    );
    expect(screen.getByRole("link", { name: "Conversation Timeline" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/conversation-timeline",
    );
    expect(screen.getByRole("link", { name: "Research" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/research",
    );
    expect(screen.getByRole("link", { name: "Memory" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/memory",
    );
    expect(screen.getByRole("link", { name: "Performance" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/performance",
    );
    expect(screen.getByRole("link", { name: "Decision" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/decision",
    );
    expect(screen.getByRole("link", { name: "Evidence & Data" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/evidence",
    );
    expect(screen.getByRole("link", { name: "Execution" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/execution",
    );
    expect(screen.getByRole("link", { name: "Trust" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/trust",
    );
    expect(screen.getByRole("link", { name: "Contribution" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/contribution",
    );
    expect(screen.getByRole("link", { name: "Impact" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/impact",
    );
    expect(screen.getByRole("link", { name: "Observability Overview" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/overview",
    );
    expect(screen.getByRole("link", { name: "Unified Timeline" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/timeline",
    );
    expect(screen.getByRole("link", { name: "Search" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/search",
    );
    expect(screen.getByRole("link", { name: "Audit" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/audit",
    );
    expect(screen.getByRole("link", { name: "Health" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/health",
    );
    expect(screen.getByRole("link", { name: "Alerts" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/alerts",
    );
    expect(screen.getByRole("link", { name: "Comparison" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/comparison",
    );
    expect(screen.getByRole("link", { name: "Agent Detail" })).toHaveAttribute(
      "href",
      "/workspace/p/runs/r/agents/detail",
    );
  });
});

describe("ConversationLog", () => {
  it("shows a reply from one agent to another", () => {
    render(
      <ConversationLog
        turns={[
          {
            round: 1,
            speaker_id: "launch-risk",
            speaker_role: "critic",
            text: "I heard marketing. We still need a controlled beta.",
          },
        ]}
      />,
    );
    expect(screen.getByTestId("conversation-log")).toHaveTextContent("controlled beta");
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
