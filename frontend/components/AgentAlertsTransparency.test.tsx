import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentAlertsTransparency } from "./AgentAlertsTransparency";
import type { AgentAlertRow, AgentAlertsResponse } from "@/lib/api";

const alertRow = (overrides?: Partial<AgentAlertRow>): AgentAlertRow => ({
  id: "trust:trust_gate_attention:launch-marketing:",
  agent_id: "launch-marketing",
  category: "trust",
  severity: "warning",
  title: "Trust-gate state requires attention",
  message: "Trust-gate state requires attention",
  timestamp: "2026-02-01T10:32:10.000Z",
  event_id: "e-trust",
  source_id: null,
  memory_id: null,
  candidate_id: null,
  related_event_id: "e-trust",
  status: "warning",
  href: "/workspace/p1/runs/run-2/agents/trust?agent=launch-marketing",
  alert_type: "trust_gate_attention",
  ...overrides,
});

const payload = (overrides?: Partial<AgentAlertsResponse>): AgentAlertsResponse => ({
  note: "Agent alerts list observable telemetry conditions that may require attention.",
  privacy_note: "Only observable alert metadata is shown. Private reasoning and content are excluded.",
  empty_state: "No observable alerts for this run.",
  empty_secondary: "Available telemetry does not currently expose any attention-worthy conditions.",
  select_agent: "Select an agent to inspect observable alerts.",
  live_note: "The run is still in progress; final-result telemetry may change.",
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
  alerts: [
    alertRow(),
    alertRow({
      id: "contribution:contribution_percentage:launch-marketing:",
      category: "contribution",
      severity: "info",
      title: "Contribution percentage is not available yet",
      message: "Contribution percentage is not available until the run has a terminal denominator.",
      event_id: null,
      related_event_id: null,
      status: "partial",
      href: "/workspace/p1/runs/run-2/agents/contribution?agent=launch-marketing",
      alert_type: "contribution_percentage",
      contribution_percentage: null,
      contribution_units: 2,
    }),
  ],
  selected: alertRow(),
  filters: { severity: null, domain: null, from: null, to: null },
  available_severities: ["warning", "info"],
  available_domains: ["contribution", "trust", "result"],
  final_result: {
    available: true,
    status: "Final result is available.",
    href: "/workspace/p1/runs/run-2",
    note: "Final result is available.",
  },
  navigation: [{ label: "Health", href: "/workspace/p1/runs/run-2/agents/health" }],
  live: false,
  limit: 200,
  offset: 0,
  total: 2,
  info_count: 1,
  warning_count: 1,
  domains_with_alerts: ["contribution", "trust"],
  ...overrides,
});

const handlers = {
  onSelectAgent: vi.fn(),
  onSelectEvent: vi.fn(),
  onRetry: vi.fn(),
};

describe("AgentAlertsTransparency", () => {
  it("shows loading, error, no data, and no-agent states", () => {
    const { rerender } = render(<AgentAlertsTransparency projectId="p1" runId="run-2" data={null} loading {...handlers} />);
    expect(screen.getByTestId("agent-alerts-loading")).toHaveTextContent("Loading agent alerts");
    rerender(<AgentAlertsTransparency projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} />);
    expect(screen.getByTestId("agent-alerts-error")).toHaveTextContent("The requested observability view was not found.");
    rerender(<AgentAlertsTransparency projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("agent-alerts-empty")).toHaveTextContent("Alert information is not available for this run.");
    rerender(<AgentAlertsTransparency projectId="p1" runId="run-2" data={payload({ alerts: [], total: 0, info_count: 0, warning_count: 0, selected: null })} {...handlers} />);
    expect(screen.getByTestId("agent-alerts-rows")).toHaveTextContent("Select an agent to inspect observable alerts.");
  });

  it("renders selected agent alerts, filters, privacy, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const onSeverity = vi.fn();
    const onDomain = vi.fn();
    const onFrom = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentAlertsTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        selectedEventId="e-trust"
        selectedSeverity="warning"
        selectedDomain="trust"
        viewState={{ view: "alerts", run: "run-2", agent: "launch-marketing", event: "e-trust", severity: "warning", domain: "trust", from: "2026-01-01" }}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onSelectSeverity={onSeverity}
        onSelectDomain={onDomain}
        onFromChange={onFrom}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearFilters={onClear}
      />,
    );
    expect(screen.getByTestId("agent-alerts-workspace")).toHaveTextContent("Agent Alerts");
    expect(screen.getByTestId("agent-alerts-workspace")).toHaveTextContent("Observable conditions that may require attention");
    expect(screen.getByTestId("agent-alerts-privacy")).toHaveTextContent("Only observable alert metadata is shown");
    expect(screen.getByTestId("agent-alerts-count")).toHaveTextContent("2");
    expect(screen.getByTestId("agent-alerts-counts")).toHaveTextContent("Warning: 1");
    expect(screen.getByTestId("agent-alerts-counts")).toHaveTextContent("Info: 1");
    expect(screen.getByTestId("agent-alerts-rows")).toHaveTextContent("Warning");
    expect(screen.getByTestId("agent-alerts-rows")).toHaveTextContent("Info");
    expect(screen.getByTestId("agent-alerts-rows")).toHaveTextContent("Trust-gate state requires attention");
    expect(screen.getByTestId("agent-alerts-rows")).toHaveTextContent("Contribution percentage is not available yet");
    expect(screen.getByTestId("agent-alerts-rows")).toHaveTextContent("Percentage: Not available");
    expect(screen.getByTestId("agent-alerts-selected")).toHaveTextContent("Trust-gate state requires attention");
    expect(screen.getByTestId("agent-alerts-result")).toHaveTextContent("Final result is available.");
    expect(screen.getByTestId("agent-alerts-live")).toHaveTextContent("Run completed");
    expect(screen.getByRole("link", { name: "Health" })).toHaveAttribute("href", "/workspace/p1/runs/run-2/agents/health");
    expect(screen.queryByText(/unhealthy/i)).toBeNull();
    expect(screen.queryByText(/ranking/i)).toBeNull();
    fireEvent.click(within(screen.getByTestId("agent-alerts-agents")).getByRole("button", { name: "launch-sales" }));
    expect(onAgent).toHaveBeenCalledWith("launch-sales");
    fireEvent.click(within(screen.getByTestId("agent-alerts-severities")).getByRole("button", { name: "Warning" }));
    expect(onSeverity).toHaveBeenCalledWith(null);
    fireEvent.click(within(screen.getByTestId("agent-alerts-domains")).getByRole("button", { name: "Trust" }));
    expect(onDomain).toHaveBeenCalledWith(null);
    fireEvent.change(within(screen.getByTestId("agent-alerts-time")).getByLabelText("From"), { target: { value: "2026-02-01T00:00" } });
    expect(onFrom).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Filters" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Inspect event" }));
    expect(onEvent).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("agent-alerts-share-status")).toHaveTextContent("View link copied"));
    expect(writeText.mock.calls[0][0]).toContain("/agents/alerts");
    expect(writeText.mock.calls[0][0]).toContain("agent=launch-marketing");
    expect(writeText.mock.calls[0][0]).toContain("severity=warning");
    expect(writeText.mock.calls[0][0]).toContain("domain=trust");
    expect(writeText.mock.calls[0][0]).not.toContain("view=");
  });

  it("shows empty state, live refresh, interrupted, restored, and event requires agent", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const empty = payload({
      live: true,
      alerts: [],
      total: 0,
      info_count: 0,
      warning_count: 0,
      selected: null,
      empty_state: "No observable alerts for this run.",
      final_result: {
        available: false,
        status: "Final result is not available yet.",
        href: "/workspace/p1/runs/run-2",
        note: "The run is still in progress; final-result telemetry may change.",
      },
    });
    empty.run = { ...empty.run, terminal: false, live: true, state: "EXPLORING" };
    const loadAlerts = vi.fn().mockResolvedValue(payload({ live: true }));
    const { rerender } = render(
      <AgentAlertsTransparency
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-marketing"
        connection="interrupted"
        viewState={{ view: "alerts", run: "run-2", agent: "launch-marketing" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("agent-alerts-rows")).toHaveTextContent("No observable alerts for this run.");
    expect(screen.getByTestId("agent-alerts-rows")).toHaveTextContent("Available telemetry does not currently expose any attention-worthy conditions.");
    expect(screen.getByTestId("agent-alerts-result")).toHaveTextContent("Final result is not available yet.");
    expect(screen.getByTestId("agent-alerts-live")).toHaveTextContent("Connection interrupted");
    const restored = payload({ live: true });
    restored.run = { ...restored.run, terminal: false, live: true, state: "EXPLORING" };
    rerender(
      <AgentAlertsTransparency
        projectId="p1"
        runId="run-2"
        data={restored}
        selectedAgentId="launch-marketing"
        connection="restored"
        liveTick={1}
        loadAlerts={loadAlerts}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("agent-alerts-live")).toHaveTextContent("Live updates restored");
    await waitFor(() => expect(loadAlerts).toHaveBeenCalled());
    rerender(
      <AgentAlertsTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedEventId="e-trust"
        viewState={{ view: "alerts", run: "run-2", event: "e-trust" }}
        {...handlers}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("agent-alerts-share-status")).toHaveTextContent("View link copied"));
    expect(writeText.mock.calls[0][0]).toContain("/agents/alerts");
    expect(writeText.mock.calls[0][0]).not.toContain("event=");
  });
});
