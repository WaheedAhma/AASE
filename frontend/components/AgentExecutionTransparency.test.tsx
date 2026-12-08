import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentExecutionTransparency } from "./AgentExecutionTransparency";
import type { AgentExecutionTransparencyResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentExecutionTransparencyResponse>): AgentExecutionTransparencyResponse => ({
  note: "Agent execution shows recorded runtime and model-call metadata for this run. It does not measure intelligence, reasoning quality, or execution quality.",
  event_note: "Only observable execution metadata is shown.",
  model_note: "Model-call details are limited to observable metadata.",
  privacy_note: "Private reasoning and content are not shown.",
  live_note: "The run is still in progress. Execution data may change.",
  empty_select: "Select an agent to inspect execution activity.",
  empty_execution: "No recorded execution activity for this agent.",
  empty_model: "No recorded model calls for this agent.",
  empty_research: "No recorded research execution for this agent.",
  empty_communication: "No recorded communication activity for this agent.",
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
    {
      agent_id: "launch-marketing",
      role: "Marketing Analyst",
      viewpoint: "Customer acquisition",
      execution_count: 1,
      model_call_count: 1,
      duration_ms: 12,
    },
    {
      agent_id: "launch-sales",
      role: "Sales Analyst",
      viewpoint: null,
      execution_count: null,
      model_call_count: 0,
      duration_ms: null,
    },
  ],
  selected_agent: {
    agent_id: "launch-marketing",
    role: "Marketing Analyst",
    viewpoint: "Customer acquisition",
    execution_count: 1,
    model_call_count: 1,
    duration_ms: 12,
  },
  summary: {
    execution_count: 1,
    execution_start: "2026-02-01T10:32:10.000Z",
    execution_end: "2026-02-01T10:32:10.000Z",
    duration: 12,
    event_count: 2,
    model_call_count: 1,
    research_count: 1,
    communication_count: 1,
  },
  executions: [
    {
      event_id: "e-exec",
      timestamp: "2026-02-01T10:32:10.000Z",
      agent_id: "launch-marketing",
      status: "success",
      duration_ms: 12,
      event_type: "execution",
    },
  ],
  model_calls: [
    {
      model_call_id: "mc-1",
      agent_id: "launch-marketing",
      timestamp: "2026-02-01T10:32:11.000Z",
      model: "aase-micro",
      related_event_id: null,
    },
  ],
  research_activities: [
    {
      event_id: "e-explore",
      timestamp: "2026-02-01T10:32:12.000Z",
      event_type: "exploration",
      title: "Research activity",
      evidence_reference_count: 2,
      source_reference_count: null,
      related_event_id: "e-explore",
    },
  ],
  communications: [
    {
      communication_id: "msg-1",
      timestamp: "2026-02-01T10:32:13.000Z",
      sender_agent_id: "launch-marketing",
      receiver_agent_id: "orchestrator",
      communication_type: "proposal",
      related_event_id: "e-exec",
      note: null,
    },
  ],
  timeline: [
    {
      timestamp: "2026-02-01T10:32:10.000Z",
      category: "execution",
      event_type: "execution",
      title: "Execution",
      event_id: "e-exec",
      agent_id: "launch-marketing",
      status: "success",
      duration_ms: 12,
      related_event_id: "e-exec",
      evidence_reference_count: null,
      source_reference_count: null,
    },
  ],
  comparison: [
    { agent_id: "launch-marketing", role: "Marketing Analyst", execution_count: 1, model_calls: 1 },
    { agent_id: "launch-sales", role: "Sales Analyst", execution_count: null, model_calls: 0 },
  ],
  selected_event: {
    timestamp: "2026-02-01T10:32:10.000Z",
    category: "execution",
    event_type: "execution",
    title: "Execution",
    event_id: "e-exec",
    agent_id: "launch-marketing",
    status: "success",
    duration_ms: 12,
    related_event_id: "e-exec",
    evidence_reference_count: null,
    source_reference_count: null,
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

describe("AgentExecutionTransparency", () => {
  it("shows loading, error, and empty states", () => {
    const { rerender } = render(
      <AgentExecutionTransparency projectId="p1" runId="run-2" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("execution-loading")).toHaveTextContent("Loading agent execution");
    rerender(
      <AgentExecutionTransparency projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} />,
    );
    expect(screen.getByTestId("execution-error")).toHaveTextContent("Agent not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(handlers.onRetry).toHaveBeenCalled();
    rerender(<AgentExecutionTransparency projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("execution-empty")).toHaveTextContent("Select an agent to inspect execution activity.");
  });

  it("renders selector, summary, timeline, model calls, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentExecutionTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        selectedEventId="e-exec"
        viewState={{ view: "execution", run: "run-2", agent: "launch-marketing", event: "e-exec" }}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("execution-workspace")).toHaveTextContent("Agent Execution");
    expect(screen.getByTestId("execution-summary")).toHaveTextContent("1");
    expect(screen.getByTestId("execution-timeline")).toHaveTextContent("Execution");
    expect(screen.getByTestId("execution-models")).toHaveTextContent("mc-1");
    expect(screen.getByTestId("execution-models")).toHaveTextContent("Model-call details are limited");
    expect(screen.getByTestId("execution-research")).toHaveTextContent("Research activity");
    expect(screen.getByTestId("execution-communications")).toHaveTextContent("launch-marketing → orchestrator");
    expect(screen.getByTestId("execution-result")).toHaveTextContent("Final result available");
    expect(screen.getAllByRole("link", { name: "View Final Result" })[0]).toHaveAttribute("href", "/workspace/p1/runs/run-2");
    expect(screen.getByTestId("execution-workspace")).toHaveTextContent("Only observable execution metadata is shown.");
    expect(screen.getByTestId("execution-workspace")).toHaveTextContent("Private reasoning and content are not shown.");
    fireEvent.click(within(screen.getByTestId("execution-agents")).getByRole("button", { name: /launch-sales/ }));
    expect(onAgent).toHaveBeenCalledWith("launch-sales");
    fireEvent.click(within(screen.getByTestId("execution-records")).getByRole("button", { name: /Execution/ }));
    expect(onEvent).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("execution-share-status")).toHaveTextContent("View link copied"));
    expect(screen.queryByText(/this agent caused the final result/i)).toBeNull();
    expect(screen.getByTestId("execution-live")).toHaveTextContent("Run completed");
  });

  it("shows null vs zero, empty execution, live connection, and unavailable result", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("no")) },
    });
    const empty = payload({
      live: true,
      selected_event: null,
      summary: {
        execution_count: null,
        execution_start: null,
        execution_end: null,
        duration: null,
        event_count: 0,
        model_call_count: 0,
        research_count: 0,
        communication_count: 0,
      },
      executions: [],
      model_calls: [],
      research_activities: [],
      communications: [],
      timeline: [],
      selected_agent: {
        agent_id: "launch-sales",
        role: "Sales Analyst",
        viewpoint: null,
        execution_count: null,
        model_call_count: 0,
        duration_ms: null,
      },
      final_result: {
        available: false,
        status: "Final result is not available yet.",
        href: "/workspace/p1/runs/run-2",
        note: "The run is still in progress. Execution data may change.",
        output_id: null,
        recorded_at: null,
      },
      empty_state: "No recorded execution activity for this agent.",
    });
    const restored = payload({ live: true });
    restored.run = { ...restored.run, terminal: false, live: true, state: "EXPLORING" };
    const { rerender } = render(
      <AgentExecutionTransparency
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-sales"
        connection="interrupted"
        viewState={{ view: "execution", run: "run-2", agent: "launch-sales" }}
        {...handlers}
        onResetView={vi.fn()}
        onClearSelection={vi.fn()}
      />,
    );
    expect(screen.getByTestId("execution-summary")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("execution-summary")).toHaveTextContent("0");
    expect(screen.getByTestId("execution-records")).toHaveTextContent("No recorded execution activity for this agent.");
    expect(screen.getByTestId("execution-models")).toHaveTextContent("No recorded model calls for this agent.");
    expect(screen.getByTestId("execution-research")).toHaveTextContent("No recorded research execution for this agent.");
    expect(screen.getByTestId("execution-result")).toHaveTextContent("Final result is not available yet.");
    expect(screen.getByTestId("execution-live")).toHaveTextContent("Connection interrupted");
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("execution-share-status")).toHaveTextContent("Unable to copy view link"));
    expect((screen.getByTestId("execution-manual-url") as HTMLTextAreaElement).value).toContain("/agents/execution");
    rerender(
      <AgentExecutionTransparency projectId="p1" runId="run-2" data={restored} selectedAgentId="launch-marketing" connection="restored" {...handlers} />,
    );
    expect(screen.getByTestId("execution-live")).toHaveTextContent("Live updates restored");
    rerender(
      <AgentExecutionTransparency projectId="p1" runId="run-2" data={restored} selectedAgentId="launch-marketing" connection="live" {...handlers} />,
    );
    expect(screen.getByTestId("execution-live")).toHaveTextContent("● Live");
  });

  it("shows select-agent empty state without fabricated scores", () => {
    render(
      <AgentExecutionTransparency
        projectId="p1"
        runId="run-2"
        data={payload({ empty_state: "Select an agent to inspect execution activity." })}
        viewState={{ view: "execution", run: "run-2" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("execution-select-agent")).toHaveTextContent("Select an agent to inspect execution activity.");
    expect(screen.queryByText("performance score")).toBeNull();
    expect(screen.getByTestId("execution-workspace")).toHaveTextContent("does not measure intelligence");
  });
});
