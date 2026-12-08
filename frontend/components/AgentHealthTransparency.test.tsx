import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentHealthTransparency } from "./AgentHealthTransparency";
import type { AgentHealthDomain, AgentHealthResponse } from "@/lib/api";

const domain = (overrides: Partial<AgentHealthDomain> & Pick<AgentHealthDomain, "name" | "status">): AgentHealthDomain => ({
  record_count: 0,
  message: `${overrides.name} message`,
  first_timestamp: null,
  last_timestamp: null,
  ...overrides,
});

const payload = (overrides?: Partial<AgentHealthResponse>): AgentHealthResponse => ({
  note: "Observability health reports whether persisted telemetry exists for each surface. It does not measure agent quality, ranking, or success.",
  privacy_note: "Only observable metadata is shown. Private reasoning and content are excluded.",
  disclaimer:
    "Telemetry availability describes what was persisted for this run. It does not measure agent quality or success.",
  unavailable_meaning: "Unavailable means telemetry was not persisted; it does not mean the agent failed.",
  live_note: "The run is still in progress. Observability coverage may change.",
  empty_state: null,
  select_agent: "Select an agent to inspect telemetry availability.",
  empty_telemetry: "No observable telemetry has been persisted for this agent in this run.",
  project_id: "p1",
  run_id: "run-2",
  agent_id: "launch-marketing",
  run_status: "SYNTHESIZING",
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
    { agent_id: "launch-marketing", role: "Marketing Analyst", viewpoint: null },
    { agent_id: "launch-sales", role: "Sales Analyst", viewpoint: null },
  ],
  domains: [
    domain({ name: "activity", status: "available", record_count: 3, message: "Observable activity records are available.", first_timestamp: "2026-02-01T10:00:00.000Z" }),
    domain({ name: "research", status: "partial", record_count: 1, message: "Research activity exists but evidence references are unavailable." }),
    domain({ name: "evidence", status: "unavailable", record_count: 0, message: "No persisted evidence telemetry was recorded." }),
    domain({ name: "memory", status: "partial", record_count: 1, memory_used_count: null, message: "Memory records exist but used-count telemetry is unavailable." }),
    domain({ name: "execution", status: "available", record_count: 1 }),
    domain({ name: "model_calls", status: "available", record_count: 2 }),
    domain({ name: "performance", status: "available", record_count: 3, performance_score: null, score_note: "Performance score is not available for this run.", message: "Performance score is not available for this run." }),
    domain({ name: "trust", status: "partial", record_count: 1, trust_score: null }),
    domain({
      name: "contribution",
      status: "partial",
      record_count: 2,
      contribution_units: 2,
      contribution_percentage: null,
      percentage_note: "Contribution percentage is not available until the run has a terminal denominator.",
    }),
    domain({ name: "decision", status: "available", record_count: 1 }),
    domain({ name: "impact", status: "available", record_count: 1 }),
    domain({ name: "collaboration", status: "available", record_count: 1 }),
    domain({ name: "timeline", status: "available", record_count: 8 }),
    domain({ name: "audit", status: "available", record_count: 8 }),
    domain({ name: "final_result", status: "available", record_count: 1, message: "Final result is available." }),
  ],
  coverage: { available: 10, partial: 3, unavailable: 2 },
  domains_available: 10,
  domains_partial: 3,
  domains_unavailable: 2,
  final_result: {
    available: true,
    status: "Final result is available.",
    href: "/workspace/p1/runs/run-2",
    note: "Final result is available.",
  },
  navigation: [{ label: "Audit", href: "/workspace/p1/runs/run-2/agents/audit" }],
  live: false,
  limit: 200,
  offset: 0,
  total: 15,
  ...overrides,
});

const handlers = {
  onSelectAgent: vi.fn(),
  onRetry: vi.fn(),
};

describe("AgentHealthTransparency", () => {
  it("shows loading, error, no data, and no-agent states", () => {
    const { rerender } = render(<AgentHealthTransparency projectId="p1" runId="run-2" data={null} loading {...handlers} />);
    expect(screen.getByTestId("agent-health-loading")).toHaveTextContent("Loading observability health");
    rerender(<AgentHealthTransparency projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} />);
    expect(screen.getByTestId("agent-health-error")).toHaveTextContent("The requested observability view was not found.");
    rerender(<AgentHealthTransparency projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("agent-health-empty")).toHaveTextContent("Observability health is not available for this run.");
    rerender(<AgentHealthTransparency projectId="p1" runId="run-2" data={payload()} {...handlers} />);
    expect(screen.getByTestId("agent-health-domains")).toHaveTextContent("Select an agent to inspect telemetry availability.");
  });

  it("renders selected agent domains, summary, privacy, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onAgent = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentHealthTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        selectedEventId="e-explore"
        viewState={{ view: "health", run: "run-2", agent: "launch-marketing", event: "e-explore", from: "2026-01-01", limit: 200 }}
        onSelectAgent={onAgent}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("agent-health-workspace")).toHaveTextContent("Observability Health");
    expect(screen.getByTestId("agent-health-workspace")).toHaveTextContent("Read-only telemetry availability for this agent and run.");
    expect(screen.getByTestId("agent-health-disclaimer")).toHaveTextContent("Telemetry availability describes what was persisted");
    expect(screen.getByTestId("agent-health-privacy")).toHaveTextContent("Only observable metadata is shown");
    expect(screen.getByTestId("agent-health-unavailable-meaning")).toHaveTextContent("does not mean the agent failed");
    expect(screen.getByTestId("agent-health-summary")).toHaveTextContent("Available: 10");
    expect(screen.getByTestId("agent-health-summary")).toHaveTextContent("Partial: 3");
    expect(screen.getByTestId("agent-health-summary")).toHaveTextContent("Unavailable: 2");
    expect(screen.getByTestId("agent-health-summary")).not.toHaveTextContent("%");
    expect(screen.getByTestId("agent-health-domain-activity")).toHaveAttribute("data-status", "available");
    expect(screen.getByTestId("agent-health-domain-activity")).toHaveTextContent("Available");
    expect(screen.getByTestId("agent-health-domain-research")).toHaveTextContent("Partial");
    expect(screen.getByTestId("agent-health-domain-evidence")).toHaveTextContent("Unavailable");
    expect(screen.getByTestId("agent-health-domain-evidence")).toHaveTextContent("Record count: 0");
    expect(screen.getByTestId("agent-health-domain-memory")).toHaveTextContent("Used count: Not available");
    expect(screen.getByTestId("agent-health-domain-performance")).toHaveTextContent("Performance score is not available for this run.");
    expect(screen.getByTestId("agent-health-domain-contribution")).toHaveTextContent("Contribution percentage is not available until the run has a terminal denominator.");
    expect(screen.getByTestId("agent-health-result")).toHaveTextContent("Final result is available.");
    expect(screen.getByTestId("agent-health-live")).toHaveTextContent("Run completed");
    expect(screen.getByTestId("agent-health-no-score")).toHaveTextContent("no health score");
    expect(screen.queryByText(/Healthy/i)).toBeNull();
    expect(screen.queryByText(/Unhealthy/i)).toBeNull();
    expect(screen.queryByText(/ranking/i)).toBeNull();
    expect(screen.getByRole("link", { name: "Audit" })).toHaveAttribute("href", "/workspace/p1/runs/run-2/agents/audit");
    fireEvent.click(within(screen.getByTestId("agent-health-agents")).getByRole("button", { name: "launch-sales" }));
    expect(onAgent).toHaveBeenCalledWith("launch-sales");
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("agent-health-share-status")).toHaveTextContent("View link copied"));
    expect(writeText.mock.calls[0][0]).toContain("/agents/health");
    expect(writeText.mock.calls[0][0]).toContain("agent=launch-marketing");
    expect(writeText.mock.calls[0][0]).toContain("event=e-explore");
    expect(writeText.mock.calls[0][0]).not.toContain("view=");
  });

  it("shows empty telemetry, live refresh, interrupted, restored, and event requires agent", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const empty = payload({
      live: true,
      empty_state: "No observable telemetry has been persisted for this agent in this run.",
      coverage: { available: 0, partial: 0, unavailable: 15 },
      domains_available: 0,
      domains_partial: 0,
      domains_unavailable: 15,
      domains: payload().domains.map((row) => ({ ...row, status: "unavailable", record_count: row.name === "memory" ? null : 0 })),
      final_result: {
        available: false,
        status: "Final result is not available yet.",
        href: "/workspace/p1/runs/run-2",
        note: "The run is still in progress. Observability coverage may change.",
      },
    });
    empty.run = { ...empty.run, terminal: false, live: true, state: "EXPLORING" };
    empty.run_status = "EXPLORING";
    const loadHealth = vi.fn().mockResolvedValue(payload({ live: true }));
    const { rerender } = render(
      <AgentHealthTransparency
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-marketing"
        connection="interrupted"
        viewState={{ view: "health", run: "run-2", agent: "launch-marketing" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("agent-health-empty-telemetry")).toHaveTextContent("No observable telemetry has been persisted for this agent in this run.");
    expect(screen.getByTestId("agent-health-empty-telemetry")).toHaveTextContent("Unavailable telemetry does not indicate agent failure.");
    expect(screen.getByTestId("agent-health-domain-memory")).toHaveTextContent("Record count: not available");
    expect(screen.getByTestId("agent-health-result")).toHaveTextContent("Final result is not available yet.");
    expect(screen.getByTestId("agent-health-live")).toHaveTextContent("Connection interrupted");
    const restored = payload({ live: true });
    restored.run = { ...restored.run, terminal: false, live: true, state: "EXPLORING" };
    rerender(
      <AgentHealthTransparency
        projectId="p1"
        runId="run-2"
        data={restored}
        selectedAgentId="launch-marketing"
        connection="restored"
        liveTick={1}
        loadHealth={loadHealth}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("agent-health-live")).toHaveTextContent("Live updates restored");
    await waitFor(() => expect(loadHealth).toHaveBeenCalled());
    rerender(
      <AgentHealthTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedEventId="e-explore"
        viewState={{ view: "health", run: "run-2", event: "e-explore" }}
        {...handlers}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("agent-health-share-status")).toHaveTextContent("View link copied"));
    expect(writeText.mock.calls[0][0]).toContain("/agents/health");
    expect(writeText.mock.calls[0][0]).not.toContain("event=");
  });
});
