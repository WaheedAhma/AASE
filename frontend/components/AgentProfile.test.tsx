import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentProfile } from "./AgentProfile";
import type { AgentProfileResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentProfileResponse>): AgentProfileResponse => ({
  note: "Agent profile shows recorded identity, configuration metadata, and activity for this agent. It does not measure intelligence, reasoning quality, or agent value.",
  prompt_note: "System instructions are configured but private.",
  event_note: "Only observable metadata is shown. Hidden reasoning and private content are excluded.",
  contribution_note: "Contribution reflects recorded activity using the existing project formula.",
  impact_note: "Impact reflects recorded evidence and persisted proposal relationships.",
  project_id: "p1",
  run: {
    run_id: "run-2",
    project_id: "p1",
    state: "SYNTHESIZING",
    question: "Should we launch?",
    started_at: "2026-02-01T00:00:00.000Z",
    live: false,
    terminal: true,
  },
  identity: {
    project_id: "p1",
    run_id: "run-2",
    agent_id: "launch-marketing",
    role: "Marketing Analyst",
    viewpoint: "Customer acquisition and market positioning",
    responsibilities: "Marketing research and market analysis",
    status: "completed",
    memory_scope: "team",
  },
  configuration: {
    model: "standard",
    provider: null,
    model_identifier: "aase-standard",
    temperature: null,
    memory_scope: "team",
    capabilities: ["context_pack"],
    configuration_status: "Configured",
    prompt_status: "Configured",
    prompt_note: "System instructions are configured but private.",
  },
  activity: {
    activity_count: 12,
    communications_sent: 5,
    communications_received: 0,
    memory_stored: 7,
    memory_used: 4,
    model_calls: 8,
    execution_count: 2,
    execution_duration: 20,
    evidence_refs: 4,
    proposal_count: 1,
    critique_count: 0,
  },
  contribution: { units: 24, percentage: 24, decision_influence: false },
  impact: {
    findings: 1,
    evidence_refs: 4,
    proposals: 1,
    linked_candidates: 1,
    decision_influence: false,
  },
  memory: {
    memory_scope: "team",
    stored: 7,
    used: 4,
    retrieval_count: 1,
    memory_ids: ["123", "87"],
  },
  communications: {
    sent: 5,
    received: 0,
    total: 5,
    communication_ids: ["msg-1"],
    peer_communication: true,
  },
  event: null,
  timeline: [
    {
      event_id: "e1",
      timestamp: "2026-02-01T10:32:10.000Z",
      category: "agent",
      title: "Agent started",
      stage: "explore",
      status: "active",
      type: "agent_started",
    },
  ],
  related_links: [
    { label: "Agent Transparency", href: "/workspace/p1/runs/run-2/agents/transparency?agent=launch-marketing" },
    { label: "Agent Replay", href: "/workspace/p1/runs/run-2/agents/replay?agent=launch-marketing" },
    { label: "View Agent Memory", href: "/workspace/p1/runs/run-2/agents/memory?agent=launch-marketing" },
  ],
  live: false,
  ...overrides,
});

const handlers = {
  onSelectEvent: () => undefined,
  onRetry: () => undefined,
};

describe("AgentProfile", () => {
  it("renders loading, error, and empty", () => {
    const { rerender } = render(
      <AgentProfile projectId="p1" runId="run-2" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("profile-loading")).toBeTruthy();
    const onRetry = vi.fn();
    rerender(
      <AgentProfile projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} onRetry={onRetry} />,
    );
    expect(screen.getByTestId("profile-error")).toHaveTextContent("Agent not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
    rerender(<AgentProfile projectId="p1" runId="run-2" data={null} error="event not found for this agent" {...handlers} />);
    expect(screen.getByText("Event not found for this agent.")).toBeTruthy();
    rerender(<AgentProfile projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("profile-empty")).toBeTruthy();
  });

  it("renders identity, configuration, activity, memory, comms, contribution, impact, timeline, and links", () => {
    const onEvent = vi.fn();
    const onReset = vi.fn();
    const onBack = vi.fn();
    render(
      <AgentProfile
        projectId="p1"
        runId="run-2"
        data={payload()}
        onSelectEvent={onEvent}
        onRetry={() => undefined}
        onResetView={onReset}
        onBackToTransparency={onBack}
      />,
    );
    expect(screen.getByTestId("profile-header")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("profile-identity")).toHaveTextContent("Marketing Analyst");
    expect(screen.getByTestId("profile-identity")).toHaveTextContent("Customer acquisition");
    expect(screen.getByTestId("profile-identity")).toHaveTextContent("Marketing research");
    expect(screen.getByTestId("profile-configuration")).toHaveTextContent("aase-standard");
    expect(screen.getByTestId("profile-configuration")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("profile-system-instructions")).toHaveTextContent("Configured");
    expect(screen.getByTestId("profile-system-instructions")).toHaveTextContent("private");
    expect(screen.getByTestId("profile-activity")).toHaveTextContent("12");
    expect(screen.getByTestId("profile-memory")).toHaveTextContent("123");
    expect(screen.getByTestId("profile-communications")).toHaveTextContent("msg-1");
    expect(screen.getByTestId("profile-contribution")).toHaveTextContent("24");
    expect(screen.getByTestId("profile-impact")).toHaveTextContent("Findings");
    expect(screen.getByRole("link", { name: "Agent Transparency" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "View Agent Memory" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Project" })).toHaveAttribute("href", "/workspace/p1/observability");
    fireEvent.click(screen.getByRole("button", { name: /Agent started/ }));
    expect(onEvent).toHaveBeenCalledWith("e1");
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Back to Agent Transparency" }));
    expect(onBack).toHaveBeenCalled();
    expect(screen.queryByText(/intelligence score/i)).toBeNull();
    expect(screen.queryByText(/best agent/i)).toBeNull();
    expect(screen.queryByText(/You are in a product-launch meeting/i)).toBeNull();
  });

  it("renders live, interruption, restoration, event inspector, and share", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    const live = payload({
      live: true,
      run: { ...payload().run, live: true, terminal: false, state: "EXPLORING" },
      contribution: { units: 0, percentage: null, decision_influence: null },
      activity: { ...payload().activity, model_calls: 0, execution_count: null, evidence_refs: null },
      event: payload().timeline[0],
    });
    const { rerender } = render(
      <AgentProfile
        projectId="p1"
        runId="run-2"
        data={live}
        selectedEventId="e1"
        connection="live"
        viewState={{ view: "profile", run: "run-2", agent: "launch-marketing", event: "e1" }}
        origin="https://example.test"
        {...handlers}
      />,
    );
    expect(screen.getByTestId("profile-live")).toHaveTextContent("● Live");
    expect(screen.getByTestId("profile-contribution")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("profile-activity")).toHaveTextContent("0");
    expect(screen.getByTestId("profile-event")).toHaveTextContent("Only observable metadata is shown");
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText).toHaveBeenCalledWith(
      "https://example.test/workspace/p1/runs/run-2/agents/profile?agent=launch-marketing&event=e1",
    );
    expect(screen.getByTestId("profile-share-status")).toHaveTextContent("View link copied");
    rerender(
      <AgentProfile projectId="p1" runId="run-2" data={live} selectedEventId="e1" connection="interrupted" {...handlers} />,
    );
    expect(screen.getByTestId("profile-live")).toHaveTextContent("Connection interrupted");
    expect(screen.getByTestId("profile-event")).toHaveTextContent("e1");
    rerender(
      <AgentProfile projectId="p1" runId="run-2" data={live} selectedEventId="e1" connection="restored" {...handlers} />,
    );
    expect(screen.getByTestId("profile-live")).toHaveTextContent("Live updates restored");
    rerender(<AgentProfile projectId="p1" runId="run-2" data={payload()} connection="closed" {...handlers} />);
    expect(screen.getByTestId("profile-live")).toHaveTextContent("Run completed");
  });

  it("shows clipboard failure copy", async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    render(
      <AgentProfile
        projectId="p1"
        runId="run-2"
        data={payload()}
        viewState={{ view: "profile", run: "run-2", agent: "launch-marketing" }}
        origin="https://example.test"
        {...handlers}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() =>
      expect(screen.getByTestId("profile-share-status")).toHaveTextContent("Unable to copy view link"),
    );
    expect(screen.getByLabelText("Copy URL manually")).toBeTruthy();
  });
});
