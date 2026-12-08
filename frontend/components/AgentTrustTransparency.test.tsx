import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentTrustTransparency } from "./AgentTrustTransparency";
import type { AgentTrustTransparencyResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentTrustTransparencyResponse>): AgentTrustTransparencyResponse => ({
  note: "Agent trust and reliability shows recorded trust-gate and verification metadata for this run. It does not measure intelligence, honesty, or agent quality.",
  event_note: "Only observable trust and reliability metadata is shown.",
  privacy_note: "Private reasoning and hidden evaluation details are not shown.",
  evidence_note: "Evidence content is private; only observable references are shown.",
  related_note: "Related observable record",
  live_note: "The run is still in progress. Trust and reliability data may change.",
  empty_select: "Select an agent to inspect trust and reliability activity.",
  empty_trust: "No recorded trust activity for this agent.",
  empty_validation: "No recorded validation activity for this agent.",
  empty_verification: "No recorded verification activity for this agent.",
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
      trust_score: null,
      ledger_matched: 1,
    },
    {
      agent_id: "launch-sales",
      role: "Sales Analyst",
      viewpoint: null,
      trust_score: null,
      ledger_matched: null,
    },
  ],
  selected_agent: {
    agent_id: "launch-marketing",
    role: "Marketing Analyst",
    viewpoint: "Customer acquisition",
    trust_score: null,
    ledger_matched: 1,
  },
  summary: {
    trust_score: null,
    trust_status: null,
    reliability_status: null,
    verification_count: 1,
    validation_count: null,
    supported: 1,
    unsupported: 0,
    contradicted: 0,
    finding_count: 1,
    referenced_source_count: 1,
  },
  run_trust_gate: {
    scope: "run",
    available: true,
    event_id: "re-1",
    timestamp: "2026-02-01T10:31:00.000Z",
    trusted: 0,
    quarantined: 1,
    rejected: 0,
    deduplicated: 0,
    snapshot_version: "snap-1",
    note: "Run-level trust-gate telemetry. It is not attributed to a single agent.",
  },
  verification: {
    finding_count: 1,
    ledger_matched: 1,
    supported: 1,
    unsupported: 0,
    contradicted: 0,
  },
  validations: [],
  referenced_sources: [
    {
      source_id: "src-mkt",
      trust_status: "trusted",
      source_class: "web",
      timestamp: "2026-02-01T10:32:00.000Z",
      note: "Evidence content is private; only observable references are shown.",
    },
  ],
  decision_relationships: [
    {
      event_id: "e-prop",
      timestamp: "2026-02-01T10:32:14.000Z",
      event_type: "proposal",
      note: "Related observable record",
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
      note: "Related observable record",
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
      scope: "agent",
      note: "Related observable record",
      related_event_id: "e-exec",
    },
  ],
  selected_event: {
    timestamp: "2026-02-01T10:32:10.000Z",
    category: "execution",
    event_type: "execution",
    title: "Execution",
    event_id: "e-exec",
    agent_id: "launch-marketing",
    scope: "agent",
    note: "Related observable record",
    related_event_id: "e-exec",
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
    { label: "Execution", href: "/workspace/p1/runs/run-2/agents/execution?agent=launch-marketing" },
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

describe("AgentTrustTransparency", () => {
  it("shows loading, error, and empty states", () => {
    const { rerender } = render(
      <AgentTrustTransparency projectId="p1" runId="run-2" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("trust-loading")).toHaveTextContent("Loading agent trust");
    rerender(
      <AgentTrustTransparency projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} />,
    );
    expect(screen.getByTestId("trust-error")).toHaveTextContent("Agent not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(handlers.onRetry).toHaveBeenCalled();
    rerender(<AgentTrustTransparency projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("trust-empty")).toHaveTextContent("Select an agent to inspect trust and reliability activity.");
  });

  it("renders selector, summary, timeline, selected event, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentTrustTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        selectedEventId="e-exec"
        viewState={{ view: "trust", run: "run-2", agent: "launch-marketing", event: "e-exec" }}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("trust-workspace")).toHaveTextContent("Agent Trust & Reliability");
    expect(screen.getByTestId("trust-summary")).toHaveTextContent("Trust score");
    expect(screen.getByTestId("trust-summary")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("trust-summary")).toHaveTextContent("1");
    expect(screen.getByTestId("trust-summary")).toHaveTextContent("0");
    expect(screen.getByTestId("trust-reliability")).toHaveTextContent("Ledger matched");
    expect(screen.getByTestId("trust-timeline")).toHaveTextContent("Execution");
    expect(screen.getByTestId("trust-inspector")).toHaveTextContent("e-exec");
    expect(screen.getByTestId("trust-decisions")).toHaveTextContent("Related observable record");
    expect(screen.getByTestId("trust-result")).toHaveTextContent("Final result available");
    expect(screen.getAllByRole("link", { name: "View Final Result" })[0]).toHaveAttribute("href", "/workspace/p1/runs/run-2");
    expect(screen.getByTestId("trust-workspace")).toHaveTextContent("Only observable trust and reliability metadata is shown.");
    expect(screen.getByTestId("trust-workspace")).toHaveTextContent("Private reasoning and hidden evaluation details are not shown.");
    expect(screen.getByTestId("trust-workspace")).toHaveTextContent("Evidence content is private; only observable references are shown.");
    fireEvent.click(within(screen.getByTestId("trust-agents")).getByRole("button", { name: /launch-sales/ }));
    expect(onAgent).toHaveBeenCalledWith("launch-sales");
    fireEvent.click(within(screen.getByTestId("trust-timeline")).getByRole("button", { name: /Execution/ }));
    expect(onEvent).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("trust-share-status")).toHaveTextContent("View link copied"));
    expect(writeText.mock.calls[0][0]).toContain("/agents/trust");
    expect(writeText.mock.calls[0][0]).toContain("agent=launch-marketing");
    expect(writeText.mock.calls[0][0]).not.toContain("view=trust");
    expect(screen.queryByText(/this agent was trusted because/i)).toBeNull();
    expect(screen.queryByText(/this trust event caused the decision/i)).toBeNull();
    expect(screen.getByTestId("trust-live")).toHaveTextContent("Run completed");
  });

  it("shows null vs zero, empty trust/validation/verification, live refresh, and unavailable result", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("no")) },
    });
    const empty = payload({
      live: true,
      selected_event: null,
      summary: {
        trust_score: null,
        trust_status: null,
        reliability_status: null,
        verification_count: null,
        validation_count: null,
        supported: null,
        unsupported: null,
        contradicted: 0,
        finding_count: 0,
        referenced_source_count: 0,
      },
      verification: {
        finding_count: 0,
        ledger_matched: null,
        supported: null,
        unsupported: null,
        contradicted: null,
      },
      validations: [],
      referenced_sources: [],
      decision_relationships: [],
      communications: [],
      timeline: [],
      selected_agent: {
        agent_id: "launch-sales",
        role: "Sales Analyst",
        viewpoint: null,
        trust_score: null,
        ledger_matched: null,
      },
      final_result: {
        available: false,
        status: "Final result is not available yet.",
        href: "/workspace/p1/runs/run-2",
        note: "The run is still in progress. Trust and reliability data may change.",
        output_id: null,
        recorded_at: null,
      },
      empty_state: "No recorded trust activity for this agent.",
    });
    const loadTrust = vi.fn().mockResolvedValue(payload({ live: true }));
    const restored = payload({ live: true });
    restored.run = { ...restored.run, terminal: false, live: true, state: "EXPLORING" };
    const { rerender } = render(
      <AgentTrustTransparency
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-sales"
        connection="interrupted"
        viewState={{ view: "trust", run: "run-2", agent: "launch-sales" }}
        {...handlers}
        onResetView={vi.fn()}
        onClearSelection={vi.fn()}
      />,
    );
    expect(screen.getByTestId("trust-summary")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("trust-summary")).toHaveTextContent("0");
    expect(screen.getByTestId("trust-reliability")).toHaveTextContent("No recorded trust activity for this agent.");
    expect(screen.getByTestId("trust-validation")).toHaveTextContent("No recorded validation activity for this agent.");
    expect(screen.getByTestId("trust-verification-empty")).toHaveTextContent("No recorded verification activity for this agent.");
    expect(screen.getByTestId("trust-result")).toHaveTextContent("Final result is not available yet.");
    expect(screen.getByTestId("trust-live")).toHaveTextContent("Connection interrupted");
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("trust-share-status")).toHaveTextContent("Unable to copy view link"));
    expect((screen.getByTestId("trust-manual-url") as HTMLTextAreaElement).value).toContain("/agents/trust");
    rerender(
      <AgentTrustTransparency
        projectId="p1"
        runId="run-2"
        data={restored}
        selectedAgentId="launch-marketing"
        connection="restored"
        liveTick={1}
        loadTrust={loadTrust}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("trust-live")).toHaveTextContent("Live updates restored");
    await waitFor(() => expect(loadTrust).toHaveBeenCalled());
    rerender(
      <AgentTrustTransparency
        projectId="p1"
        runId="run-2"
        data={restored}
        selectedAgentId="launch-marketing"
        connection="live"
        liveTick={2}
        loadTrust={loadTrust}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("trust-live")).toHaveTextContent("● Live");
    await waitFor(() => expect(loadTrust.mock.calls.length).toBeGreaterThan(1));
  });

  it("shows select-agent empty state without fabricated scores", () => {
    render(
      <AgentTrustTransparency
        projectId="p1"
        runId="run-2"
        data={payload({ empty_state: "Select an agent to inspect trust and reliability activity." })}
        viewState={{ view: "trust", run: "run-2" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("trust-select-agent")).toHaveTextContent("Select an agent to inspect trust and reliability activity.");
    expect(screen.queryByTestId("trust-summary")).toBeNull();
    expect(screen.getByTestId("trust-workspace")).toHaveTextContent("does not measure intelligence");
    expect(within(screen.getByTestId("trust-agents")).getByRole("button", { name: /launch-sales/ })).toHaveTextContent(
      "Not available for this run",
    );
  });

  it("keeps event out of the share URL when no agent is selected", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(
      <AgentTrustTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedEventId="e-exec"
        viewState={{ view: "trust", run: "run-2", event: "e-exec" }}
        {...handlers}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toContain("/agents/trust");
    expect(writeText.mock.calls[0][0]).not.toContain("event=");
    expect(writeText.mock.calls[0][0]).not.toContain("agent=");
  });
});
