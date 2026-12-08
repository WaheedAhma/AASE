import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ProjectObservabilityOverview } from "./ProjectObservabilityOverview";
import type {
  ProjectOverviewAgent,
  ProjectOverviewResponse,
  ProjectRunAnalyticsRun,
} from "@/lib/api";

const runRow = (overrides?: Partial<ProjectRunAnalyticsRun>): ProjectRunAnalyticsRun => ({
  run_id: "run-2",
  question: "Should we launch?",
  state: "SYNTHESIZING",
  started_at: "2026-02-01T00:00:00.000Z",
  completed_at: "2026-02-01T01:00:00.000Z",
  duration: 3600000,
  agent_count: 1,
  live: false,
  terminal: true,
  activity_count: 12,
  communications: 3,
  memory_used: 2,
  memory_stored: 1,
  model_calls: 3,
  model_tokens: 10,
  model_cost: 0.01,
  model_latency: 9,
  execution_count: 1,
  execution_duration: 12,
  evidence_refs: 2,
  candidate_count: 1,
  conversation_count: 8,
  exploration_count: 1,
  proposal_count: 1,
  critique_count: 0,
  steer_count: 0,
  contribution_units: 5,
  contribution_percentage: 100,
  decision_influence: true,
  changes: {},
  ...overrides,
});

const agentRow = (overrides?: Partial<ProjectOverviewAgent>): ProjectOverviewAgent => ({
  agent_id: "launch-marketing",
  run_count: 2,
  activity_count: 12,
  communications_sent: 1,
  communications_received: 2,
  memory_used: 1,
  model_calls: 3,
  execution_count: 1,
  execution_duration: 12,
  evidence_refs: 2,
  contribution_units: 5,
  contribution_percentage: 40,
  decision_influence_count: 1,
  ...overrides,
});

const payload = (overrides?: Partial<ProjectOverviewResponse>): ProjectOverviewResponse => ({
  note: "Recorded activity and system telemetry across this project.",
  project_id: "p1",
  summary: {
    project_id: "p1",
    total_runs: 2,
    completed_runs: 1,
    failed_runs: 0,
    cancelled_runs: 0,
    degraded_runs: 0,
    active_runs: 0,
    synthesizing_runs: 1,
    agent_count: 1,
    activity_count: 12,
    communications: 3,
    conversations: 8,
    explorations: 1,
    proposals: 1,
    critiques: 0,
    steer: 0,
    memory_stored: 1,
    memory_used: 2,
    model_calls: 3,
    model_tokens: 10,
    execution_count: 1,
    execution_duration: 12,
    evidence_refs: 2,
    candidate_count: 1,
  },
  runs: [runRow()],
  agents: [agentRow()],
  activity: [
    {
      event_id: "e1",
      run_id: "run-2",
      timestamp: "2026-02-01T00:10:00.000Z",
      category: "Conversation",
      title: "Conversation",
      agent_id: "launch-marketing",
      stage: "meeting",
    },
  ],
  trends: {
    activity: {
      increased: 1,
      decreased: 0,
      unchanged: 0,
      not_comparable: 1,
      latest_delta: 3,
      latest_percentage_change: 60,
      latest_direction: "increased",
      comparable: true,
    },
  },
  state_distribution: { SYNTHESIZING: 1 },
  live: false,
  run_limit: 20,
  agent_limit: 20,
  filtered_run_count: 1,
  ...overrides,
});

describe("ProjectObservabilityOverview", () => {
  it("renders loading and error", () => {
    const { rerender } = render(
      <ProjectObservabilityOverview
        projectId="p1"
        data={null}
        loading
        onSelectRun={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("project-overview-loading")).toBeTruthy();
    const onRetry = vi.fn();
    rerender(
      <ProjectObservabilityOverview
        projectId="p1"
        data={null}
        error="Unable to load project observability."
        onSelectRun={() => undefined}
        onRetry={onRetry}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("renders empty, cards, states, tables, activity, trends, and hub links", () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <ProjectObservabilityOverview
        projectId="p1"
        data={payload({
          runs: [],
          agents: [],
          activity: [],
          summary: { ...payload().summary, total_runs: 0, completed_runs: 0, synthesizing_runs: 0 },
        })}
        onSelectRun={onSelect}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("project-overview-empty")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Run Analytics" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/analytics",
    );
    expect(screen.getByRole("link", { name: "Run History" })).toHaveAttribute("href", "/workspace/p1/runs/history");
    expect(screen.getByRole("link", { name: "Agent Observatory" })).toHaveAttribute(
      "href",
      "/workspace/p1/agents/observatory",
    );
    expect(screen.getByRole("link", { name: "Agent Historical" })).toHaveAttribute(
      "href",
      "/workspace/p1/agents/history",
    );
    expect(screen.getByRole("link", { name: "Agent Trends" })).toHaveAttribute("href", "/workspace/p1/agents/trends");
    rerender(
      <ProjectObservabilityOverview
        projectId="p1"
        data={payload()}
        selectedRunId="run-2"
        onSelectRun={onSelect}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("project-overview-summary")).toHaveTextContent("Runs");
    expect(screen.getByTestId("project-overview-summary")).toHaveTextContent("Agents");
    expect(screen.getByTestId("project-overview-secondary")).toHaveTextContent("Explorations");
    expect(screen.getByTestId("project-overview-states")).toHaveTextContent("Completed");
    expect(screen.getByTestId("project-overview-states")).toHaveTextContent("Synthesizing");
    expect(screen.queryByTestId("project-overview-states")?.textContent).not.toMatch(/Failed/);
    expect(screen.getByTestId("project-overview-runs")).toHaveTextContent("Should we launch?");
    expect(screen.getByTestId("project-overview-agents")).toHaveTextContent("Recorded contribution");
    expect(screen.getByTestId("project-overview-agents")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("project-overview-activity")).toHaveTextContent("Conversation");
    expect(screen.getByTestId("project-overview-trends")).toHaveTextContent("Activity");
    expect(screen.getByTestId("project-overview-delta")).toHaveTextContent(
      "Activity increased by 3 recorded events.",
    );
    expect(screen.getByRole("link", { name: "Agent Comparison" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/comparison",
    );
    expect(screen.getAllByRole("link", { name: "Agent Replay" })[0]).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/replay",
    );
    expect(screen.getAllByRole("link", { name: "Run Comparison" })[0]).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/compare",
    );
    expect(screen.getByRole("link", { name: "Discussion" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/discussion",
    );
    expect(screen.getByRole("link", { name: "Communications" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/communications",
    );
    expect(screen.getByRole("link", { name: "Agent Activity" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/activity",
    );
    expect(screen.getByRole("link", { name: "Agent Transparency" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/transparency",
    );
    expect(screen.getByRole("link", { name: "Agent Profile" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/profile",
    );
    fireEvent.click(screen.getByTestId("project-overview-run-run-2"));
    expect(onSelect).toHaveBeenCalledWith("run-2");
    expect(screen.queryByText(/intelligence score/i)).toBeNull();
    expect(screen.queryByText(/best agent/i)).toBeNull();
    expect(screen.queryByText(/quality score/i)).toBeNull();
  });

  it("renders null vs zero, live, interruption, and restoration", () => {
    const onState = vi.fn();
    const live = runRow({
      run_id: "run-live",
      live: true,
      terminal: false,
      state: "EXPLORING",
      activity_count: 0,
      model_calls: 0,
      model_tokens: null,
      evidence_refs: null,
      execution_duration: null,
    });
    const { rerender } = render(
      <ProjectObservabilityOverview
        projectId="p1"
        data={payload({
          runs: [live],
          live: true,
          agents: [
            agentRow({
              contribution_percentage: null,
              execution_count: null,
              execution_duration: null,
              evidence_refs: null,
              model_calls: 0,
            }),
          ],
          summary: { ...payload().summary, execution_count: null, evidence_refs: null, model_calls: 0 },
        })}
        selectedRunId="run-live"
        connection="live"
        onSelectRun={() => undefined}
        onRetry={() => undefined}
        onState={onState}
      />,
    );
    expect(screen.getByTestId("project-overview-run-run-live")).toHaveTextContent("● Live");
    expect(screen.getByTestId("project-overview-live")).toHaveTextContent("● Live");
    expect(screen.getByTestId("project-overview-summary")).toHaveTextContent("Not available");
    expect(screen.getByTestId("project-overview-summary")).toHaveTextContent("0");
    expect(screen.getByTestId("project-overview-agents")).toHaveTextContent("Not available");
    fireEvent.change(screen.getByLabelText("State"), { target: { value: "failed" } });
    expect(onState).toHaveBeenCalledWith("failed");
    rerender(
      <ProjectObservabilityOverview
        projectId="p1"
        data={payload({ runs: [live], live: true })}
        selectedRunId="run-live"
        connection="interrupted"
        onSelectRun={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("project-overview-live")).toHaveTextContent("Connection interrupted");
    rerender(
      <ProjectObservabilityOverview
        projectId="p1"
        data={payload({ runs: [live], live: true })}
        selectedRunId="run-live"
        connection="restored"
        onSelectRun={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("project-overview-live")).toHaveTextContent("Live updates restored");
    rerender(
      <ProjectObservabilityOverview
        projectId="p1"
        data={payload({
          runs: [runRow({ live: false, terminal: true })],
          live: false,
        })}
        selectedRunId="run-2"
        connection="closed"
        onSelectRun={() => undefined}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("project-overview-live")).toHaveTextContent("Run completed");
  });
});
