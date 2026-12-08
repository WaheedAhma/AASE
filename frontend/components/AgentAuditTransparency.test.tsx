import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentAuditTransparency } from "./AgentAuditTransparency";
import type { AgentAuditResponse, AgentAuditRow } from "@/lib/api";

const row = (overrides?: Partial<AgentAuditRow>): AgentAuditRow => ({
  id: "research:e-explore",
  timestamp: "2026-02-01T10:32:10.000Z",
  agent_id: "launch-marketing",
  category: "research",
  title: "Research context recorded",
  status: null,
  event_id: "e-explore",
  source_id: null,
  memory_id: null,
  candidate_id: null,
  related_event_id: "e-explore",
  record_type: "exploration",
  counts: { evidence_ref_count: 1 },
  ...overrides,
});

const payload = (overrides?: Partial<AgentAuditResponse>): AgentAuditResponse => ({
  note: "Agent audit is a read-only record of observable activity.",
  privacy_note: "Only observable audit metadata is shown. Private reasoning and content are excluded.",
  live_note: "The run is still in progress. Audit data may change.",
  empty_state: "No observable audit records match the current filters.",
  empty_filters: "No observable audit records match the current filters.",
  empty_telemetry: "Audit information is not available for this run.",
  select_agent: "Select an agent to inspect its observable audit trail.",
  project_id: "p1",
  run_id: "run-2",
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
  agent_id: "launch-marketing",
  agents: [
    { agent_id: "launch-marketing", role: "Marketing Analyst", viewpoint: null },
    { agent_id: "launch-sales", role: "Sales Analyst", viewpoint: null },
  ],
  available_categories: ["research", "decision"],
  available_statuses: ["team", "completed"],
  filters: { category: null, status: null, from: null, to: null },
  rows: [row(), row({ id: "memory:m1", event_id: "m1", category: "memory", title: "Memory record stored", status: "team", counts: { evidence_ref_count: 0 } })],
  selected: row(),
  final_result: {
    available: true,
    status: "Final result available",
    href: "/workspace/p1/runs/run-2",
    note: "Final result available",
  },
  navigation: [],
  live: false,
  limit: 200,
  offset: 0,
  total: 2,
  ...overrides,
});

const handlers = {
  onSelectAgent: vi.fn(),
  onSelectEvent: vi.fn(),
  onRetry: vi.fn(),
};

describe("AgentAuditTransparency", () => {
  it("shows loading, error, no agent, and empty telemetry states", () => {
    const { rerender } = render(<AgentAuditTransparency projectId="p1" runId="run-2" data={null} loading {...handlers} />);
    expect(screen.getByTestId("agent-audit-loading")).toHaveTextContent("Loading agent audit");
    rerender(<AgentAuditTransparency projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} />);
    expect(screen.getByTestId("agent-audit-error")).toHaveTextContent("The requested observability view was not found.");
    rerender(<AgentAuditTransparency projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("agent-audit-empty")).toHaveTextContent("Audit information is not available for this run.");
    rerender(<AgentAuditTransparency projectId="p1" runId="run-2" data={payload()} {...handlers} />);
    expect(screen.getByTestId("agent-audit-rows")).toHaveTextContent("Select an agent to inspect its observable audit trail.");
  });

  it("renders selected agent, rows, filters, exports, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const createObjectURL = vi.fn().mockReturnValue("blob:audit");
    const revoke = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revoke });
    const loadAudit = vi.fn().mockResolvedValue("timestamp,id\n2026,research:e-explore");
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const onCategory = vi.fn();
    const onStatus = vi.fn();
    const onFrom = vi.fn();
    const onTo = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentAuditTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        selectedEventId="e-explore"
        selectedCategory="research"
        selectedStatus="team"
        viewState={{ view: "audit", run: "run-2", agent: "launch-marketing", event: "e-explore", category: "research", status: "team" }}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onSelectCategory={onCategory}
        onSelectStatus={onStatus}
        onFromChange={onFrom}
        onToChange={onTo}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearFilters={onClear}
        loadAudit={loadAudit}
      />,
    );
    expect(screen.getByTestId("agent-audit-workspace")).toHaveTextContent("Agent Audit");
    expect(screen.getByTestId("agent-audit-workspace")).toHaveTextContent("Only observable audit metadata is shown.");
    expect(screen.getByTestId("agent-audit-rows")).toHaveTextContent("Research context recorded");
    expect(screen.getByTestId("agent-audit-count")).toHaveTextContent("2");
    expect(screen.getByTestId("agent-audit-result")).toHaveTextContent("Final result available");
    expect(screen.getByTestId("agent-audit-counts")).toHaveTextContent("Evidence references: 1");
    expect(screen.getByTestId("agent-audit-counts")).toHaveTextContent("Evidence references: 0");
    expect(screen.queryByText(/caused/i)).toBeNull();
    fireEvent.click(within(screen.getByTestId("agent-audit-agents")).getByRole("button", { name: "launch-sales" }));
    expect(onAgent).toHaveBeenCalledWith("launch-sales");
    fireEvent.click(within(screen.getByTestId("agent-audit-categories")).getByRole("button", { name: "Research" }));
    expect(onCategory).toHaveBeenCalledWith("research");
    fireEvent.click(within(screen.getByTestId("agent-audit-statuses")).getByRole("button", { name: "team" }));
    expect(onStatus).toHaveBeenCalledWith("team");
    fireEvent.change(within(screen.getByTestId("agent-audit-time")).getByLabelText("From"), { target: { value: "2026-02-01T00:00" } });
    expect(onFrom).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Filters" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Export JSON" }));
    expect(screen.getByTestId("agent-audit-export-status")).toHaveTextContent("JSON export prepared");
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    await waitFor(() => expect(loadAudit).toHaveBeenCalled());
    expect(loadAudit.mock.calls.some((call) => call[2]?.format === "csv")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("agent-audit-share-status")).toHaveTextContent("View link copied"));
    expect(writeText.mock.calls[0][0]).toContain("/agents/audit");
    expect(writeText.mock.calls[0][0]).not.toContain("view=");
    expect(screen.getByTestId("agent-audit-live")).toHaveTextContent("Run completed");
  });

  it("shows empty filters, live refresh, and event requires agent", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const empty = payload({
      live: true,
      rows: [],
      total: 0,
      selected: null,
      empty_state: "No observable audit records match the current filters.",
      final_result: { available: false, status: "Final result is not available yet.", href: "/workspace/p1/runs/run-2", note: "The run is still in progress. Audit data may change." },
    });
    const loadAudit = vi.fn().mockResolvedValue(payload({ live: true }));
    const restored = payload({ live: true });
    restored.run = { ...restored.run, terminal: false, live: true, state: "EXPLORING" };
    const { rerender } = render(
      <AgentAuditTransparency
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-marketing"
        connection="interrupted"
        viewState={{ view: "audit", run: "run-2", agent: "launch-marketing" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("agent-audit-rows")).toHaveTextContent("No observable audit records match the current filters.");
    expect(screen.getByTestId("agent-audit-result")).toHaveTextContent("Final result is not available yet.");
    expect(screen.getByTestId("agent-audit-live")).toHaveTextContent("Connection interrupted");
    rerender(
      <AgentAuditTransparency projectId="p1" runId="run-2" data={restored} selectedAgentId="launch-marketing" connection="restored" liveTick={1} loadAudit={loadAudit} {...handlers} />,
    );
    expect(screen.getByTestId("agent-audit-live")).toHaveTextContent("Live updates restored");
    await waitFor(() => expect(loadAudit).toHaveBeenCalled());
    rerender(
      <AgentAuditTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedEventId="e-explore"
        viewState={{ view: "audit", run: "run-2", event: "e-explore" }}
        {...handlers}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toContain("/agents/audit");
    expect(writeText.mock.calls[0][0]).not.toContain("event=");
    expect(writeText.mock.calls[0][0]).not.toContain("agent=");
  });
});
