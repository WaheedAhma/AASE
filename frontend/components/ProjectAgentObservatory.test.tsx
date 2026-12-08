import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ProjectAgentObservatory } from "./ProjectAgentObservatory";
import type {
  ProjectAgentObservatoryResponse,
  ProjectObservatoryAgentRow,
  ProjectObservatoryRunRow,
} from "@/lib/api";

const agentRow = (overrides?: Partial<ProjectObservatoryAgentRow>): ProjectObservatoryAgentRow => ({
  agent_id: "launch-marketing",
  latest_role: "domain_expert",
  run_count: 2,
  completed_run_count: 1,
  failed_run_count: 0,
  activity: { total: 3, exploration: 1, conversation: 1, proposal: 1, critique: 0, steer: 0 },
  communications: { sent: 2, received: 1 },
  memory: { stored: 4, used: 2 },
  model: { calls: 2, tokens: 10, cost: 0.01, latency_ms: 40 },
  execution: { count: 1, duration_ms: 12 },
  evidence: { findings: 1, unique_refs: 2 },
  contribution: { units: 5, percentage_available_run_count: 1, average_percentage: 10 },
  impact: { proposals: 1, linked_candidates: 1, decision_influence_count: 1 },
  discussion: { participation_count: 3 },
  ...overrides,
});

const runRow = (overrides?: Partial<ProjectObservatoryRunRow>): ProjectObservatoryRunRow => ({
  run_id: "run-1",
  question: "Should we launch?",
  status: "SYNTHESIZING",
  started_at: "2026-01-02T00:00:00.000Z",
  live: false,
  agent_metrics: [
    {
      agent_id: "launch-marketing",
      role: "domain_expert",
      activity: 3,
      communications: 2,
      memory_used: 1,
      model_calls: 2,
      evidence_refs: 2,
      contribution_percentage: 10,
      decision_influence: true,
    },
  ],
  ...overrides,
});

const observatory = (
  overrides?: Partial<ProjectAgentObservatoryResponse>,
): ProjectAgentObservatoryResponse => ({
  project_id: "p1",
  note: "not a ranking",
  runs: { items: [runRow()], total: 1, limit: 20, offset: 0 },
  agents: { items: [agentRow()], total: 1, limit: 100, offset: 0 },
  summary: {
    run_count: 1,
    agent_count: 1,
    completed_run_count: 1,
    failed_run_count: 0,
    total_activity_events: 3,
    total_communications: 3,
    total_memory_used: 2,
    total_model_calls: 2,
    total_evidence_refs: 2,
  },
  sort_by: "started_at",
  order: "desc",
  ...overrides,
});

describe("ProjectAgentObservatory", () => {
  it("renders summary, table, matrix, trends, and run links", () => {
    render(
      <ProjectAgentObservatory
        projectId="p1"
        data={observatory()}
        onRetry={() => undefined}
        selectedRunId="run-1"
      />,
    );
    expect(screen.getByTestId("observatory-banner")).toHaveTextContent(
      "They do not measure intelligence, reasoning quality, or agent value.",
    );
    expect(screen.getByTestId("observatory-summary")).toHaveTextContent("Runs");
    expect(screen.getByTestId("observatory-summary")).toHaveTextContent("Agents");
    expect(screen.getByTestId("observatory-summary")).toHaveTextContent("Completed Runs");
    expect(screen.getByTestId("observatory-summary")).toHaveTextContent("Activity Events");
    expect(screen.getByTestId("observatory-agent-table")).toHaveTextContent("launch-marketing");
    expect(screen.getByRole("link", { name: "launch-marketing" })).toHaveAttribute(
      "href",
      "/workspace/p1/agents/history?agent=launch-marketing",
    );
    expect(screen.getByTestId("observatory-matrix")).toHaveTextContent("Activity: 3");
    expect(screen.getByTestId("observatory-matrix")).toHaveTextContent("Comms: 2");
    expect(screen.getByTestId("observatory-trends")).toHaveTextContent("Activity across runs");
    expect(screen.getByTestId("observatory-run-state")).toHaveTextContent("Run completed");
    expect(screen.getByRole("link", { name: "Analytics" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-1/analytics",
    );
    expect(screen.getByRole("link", { name: "Agents" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-1/agents",
    );
    expect(screen.queryByText(/best agent/i)).toBeNull();
    expect(screen.queryByText(/intelligence score/i)).toBeNull();
    expect(screen.queryByText(/smartest/i)).toBeNull();
  });

  it("handles empty, loading, error, live, null, and zero values", () => {
    const onRetry = vi.fn();
    const onSelect = vi.fn();
    const { rerender } = render(
      <ProjectAgentObservatory
        projectId="p1"
        data={observatory({
          runs: { items: [], total: 0, limit: 20, offset: 0 },
          agents: { items: [], total: 0, limit: 100, offset: 0 },
          summary: {
            run_count: 0,
            agent_count: 0,
            completed_run_count: 0,
            failed_run_count: 0,
            total_activity_events: 0,
            total_communications: 0,
            total_memory_used: 0,
            total_model_calls: 0,
            total_evidence_refs: null,
          },
        })}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByTestId("observatory-empty")).toHaveTextContent("No runs or agents recorded");
    expect(screen.getByTestId("observatory-summary")).toHaveTextContent("Not available");
    rerender(
      <ProjectAgentObservatory
        projectId="p1"
        data={null}
        loading
        onRetry={onRetry}
      />,
    );
    expect(screen.getByTestId("observatory-loading")).toHaveTextContent("Loading project observatory");
    rerender(
      <ProjectAgentObservatory
        projectId="p1"
        data={null}
        error="Unable to load project observatory."
        onRetry={onRetry}
      />,
    );
    expect(screen.getByTestId("observatory-error")).toHaveTextContent("Unable to load project observatory.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
    const live = runRow({
      live: true,
      status: "EXPLORING",
      agent_metrics: [
        {
          agent_id: "launch-marketing",
          role: "domain_expert",
          activity: 0,
          communications: 0,
          memory_used: 0,
          model_calls: 0,
          evidence_refs: null,
          contribution_percentage: null,
          decision_influence: null,
        },
      ],
    });
    rerender(
      <ProjectAgentObservatory
        projectId="p1"
        data={observatory({
          runs: { items: [live], total: 1, limit: 20, offset: 0 },
          agents: {
            items: [
              agentRow({
                activity: { total: 0, exploration: 0, conversation: 0, proposal: 0, critique: 0, steer: 0 },
                communications: { sent: 0, received: 0 },
                evidence: { findings: 0, unique_refs: null },
                contribution: { units: 0, percentage_available_run_count: 0, average_percentage: null },
                impact: { proposals: 0, linked_candidates: 0, decision_influence_count: null },
              }),
            ],
            total: 1,
            limit: 100,
            offset: 0,
          },
          summary: { ...observatory().summary, completed_run_count: 0, total_evidence_refs: null },
        })}
        selectedRunId="run-1"
        onSelectRun={onSelect}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByTestId("observatory-live")).toHaveTextContent("● Live");
    expect(screen.getByTestId("observatory-agent-launch-marketing")).toHaveTextContent("Not available");
    expect(screen.getByTestId("observatory-agent-launch-marketing")).toHaveTextContent("0");
    fireEvent.change(screen.getByLabelText("Select run"), { target: { value: "run-1" } });
    expect(onSelect).toHaveBeenCalledWith("run-1");
  });

  it("supports sorting and pagination controls", () => {
    const onSort = vi.fn();
    const onRunPage = vi.fn();
    const onAgentPage = vi.fn();
    render(
      <ProjectAgentObservatory
        projectId="p1"
        data={observatory({
          runs: { items: [runRow()], total: 80, limit: 20, offset: 0 },
          agents: { items: [agentRow()], total: 120, limit: 100, offset: 0 },
        })}
        onRetry={() => undefined}
        onSort={onSort}
        onRunPage={onRunPage}
        onAgentPage={onAgentPage}
      />,
    );
    fireEvent.change(screen.getByLabelText("Sort observatory"), { target: { value: "activity" } });
    expect(onSort).toHaveBeenCalledWith("activity", "desc");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onRunPage).toHaveBeenCalledWith(20);
    fireEvent.click(screen.getByRole("button", { name: "Next agents" }));
    expect(onAgentPage).toHaveBeenCalledWith(100);
  });

  it("refreshes observatory when live events arrive and keeps cancelled status", async () => {
    const loadObservatory = vi
      .fn()
      .mockResolvedValue(observatory({ summary: { ...observatory().summary, total_activity_events: 9 } }));
    const { rerender } = render(
      <ProjectAgentObservatory
        projectId="p1"
        data={observatory()}
        liveTick={0}
        loadObservatory={loadObservatory}
        onRetry={() => undefined}
      />,
    );
    await waitFor(() => expect(loadObservatory).toHaveBeenCalled());
    rerender(
      <ProjectAgentObservatory
        projectId="p1"
        data={observatory()}
        liveTick={1}
        loadObservatory={loadObservatory}
        onRetry={() => undefined}
      />,
    );
    await waitFor(() => expect(loadObservatory.mock.calls.length).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(screen.getByTestId("observatory-summary")).toHaveTextContent("9"));
    rerender(
      <ProjectAgentObservatory
        projectId="p1"
        data={observatory({
          runs: {
            items: [runRow({ status: "CANCELLED", live: false })],
            total: 1,
            limit: 20,
            offset: 0,
          },
        })}
        selectedRunId="run-1"
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("observatory-run-state")).toHaveTextContent("CANCELLED");
    expect(screen.queryByText("Run completed")).toBeNull();
  });
});
