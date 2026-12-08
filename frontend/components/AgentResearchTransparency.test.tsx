import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentResearchTransparency } from "./AgentResearchTransparency";
import type { AgentResearchTransparencyResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentResearchTransparencyResponse>): AgentResearchTransparencyResponse => ({
  note: "Agent research shows recorded exploration and evidence-reference metadata for this run. It does not measure intelligence, reasoning quality, or research quality.",
  event_note: "Only observable metadata is shown. Hidden reasoning and private content are excluded.",
  evidence_note: "Evidence content is private; only observable references are shown.",
  memory_note: "Memory content is private; only observable metadata is shown.",
  communication_note: "Message content is private; only observable routing metadata is shown.",
  decision_note: "Related observable record",
  empty_agent: "Select an agent to inspect research activity.",
  empty_research: "No recorded research activity for this agent.",
  empty_evidence: "No recorded evidence references for this agent.",
  empty_source: "No recorded source metadata for this agent.",
  empty_agents: "No participating agents recorded for this run.",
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
      memory_scope: "team",
      research_activity_count: 2,
      evidence_reference_count: 4,
      source_reference_count: 1,
      memory_stored: 3,
      memory_used: 2,
    },
    {
      agent_id: "launch-sales",
      role: "Sales Analyst",
      viewpoint: null,
      memory_scope: "team",
      research_activity_count: 0,
      evidence_reference_count: null,
      source_reference_count: null,
      memory_stored: 0,
      memory_used: 0,
    },
  ],
  selected_agent: {
    agent_id: "launch-marketing",
    role: "Marketing Analyst",
    viewpoint: "Customer acquisition",
    memory_scope: "team",
    research_activity_count: 2,
    evidence_reference_count: 4,
    source_reference_count: 1,
    memory_stored: 3,
    memory_used: 2,
  },
  summary: {
    research_activity_count: 2,
    research_event_count: 2,
    evidence_reference_count: 4,
    source_reference_count: 1,
    first_research_at: "2026-02-01T10:32:14.000Z",
    last_research_at: "2026-02-01T10:32:21.000Z",
  },
  research_activities: [
    {
      event_id: "e-explore",
      timestamp: "2026-02-01T10:32:14.000Z",
      event_type: "exploration",
      category: "research",
      title: "Research activity recorded",
      stage: "explore",
      status: "completed",
      agent_id: "launch-marketing",
      source_kind: "agent_event",
      source_event_id: "e-explore",
      evidence_reference_count: 4,
      evidence_reference_ids: ["ev-1", "ev-2"],
      source_ids: [],
      related_memory_id: null,
      related_candidate_id: "cand-1",
      context_source_count: null,
    },
  ],
  sources: [
    {
      source_id: "src-web",
      source_kind: "agent_event",
      source_type: "context_pack",
      source_event_id: "e-pack",
      timestamp: "2026-02-01T10:32:10.000Z",
      reference_count: 3,
    },
  ],
  evidence_references: [
    {
      evidence_id: "ev-1",
      source_kind: "agent_event",
      source_id: null,
      related_event_id: "e-explore",
      timestamp: "2026-02-01T10:32:14.000Z",
      count: 1,
    },
  ],
  memory_relationships: [
    {
      memory_id: "mem-1",
      timestamp: "2026-02-01T10:32:15.000Z",
      scope: "team",
      memory_type: "finding",
      source_type: "exploration",
      related_research_event_id: "e-explore",
      retrieval_count: null,
      kind: "stored",
    },
  ],
  communication_relationships: [
    {
      communication_id: "msg-1",
      timestamp: "2026-02-01T10:32:16.000Z",
      sender_agent_id: "launch-marketing",
      receiver_agent_id: "orchestrator",
      communication_type: "proposal",
      related_event_id: "e-explore",
      note: "Related observable record",
    },
  ],
  decision_relationships: [
    {
      kind: "candidate",
      related_id: "cand-1",
      related_event_id: "e-explore",
      timestamp: "2026-02-01T10:32:14.000Z",
      note: "Related observable record",
    },
  ],
  selected_event: {
    event_id: "e-explore",
    timestamp: "2026-02-01T10:32:14.000Z",
    event_type: "exploration",
    category: "research",
    title: "Research activity recorded",
    stage: "explore",
    status: "completed",
    agent_id: "launch-marketing",
    source_kind: "agent_event",
    source_event_id: "e-explore",
    evidence_reference_count: 4,
    evidence_reference_ids: ["ev-1", "ev-2"],
    source_ids: [],
    related_memory_id: null,
    related_candidate_id: "cand-1",
    context_source_count: null,
  },
  selected_source: {
    source_id: "src-web",
    source_kind: "agent_event",
    source_type: "context_pack",
    source_event_id: "e-pack",
    timestamp: "2026-02-01T10:32:10.000Z",
    reference_count: 3,
  },
  related_links: [
    { label: "View Event", href: "/workspace/p1/runs/run-2/agents/replay?agent=launch-marketing&event=e-explore" },
    { label: "View Agent Activity", href: "/workspace/p1/runs/run-2/agents/activity?agent=launch-marketing" },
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

describe("AgentResearchTransparency", () => {
  it("shows loading, error, and empty states", () => {
    const { rerender } = render(
      <AgentResearchTransparency projectId="p1" runId="run-2" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("research-loading")).toHaveTextContent("Loading agent research");
    rerender(
      <AgentResearchTransparency projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} />,
    );
    expect(screen.getByTestId("research-error")).toHaveTextContent("Agent not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(handlers.onRetry).toHaveBeenCalled();
    rerender(<AgentResearchTransparency projectId="p1" runId="run-2" data={null} error="source not found" {...handlers} />);
    expect(screen.getByTestId("research-error")).toHaveTextContent("Source not found.");
    rerender(<AgentResearchTransparency projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("research-empty")).toHaveTextContent("Select an agent to inspect research activity.");
  });

  it("renders selector, summary, timeline, panels, inspector, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const onSource = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentResearchTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        selectedEventId="e-explore"
        selectedSourceId="src-web"
        viewState={{ view: "research", run: "run-2", agent: "launch-marketing", event: "e-explore", source: "src-web" }}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onSelectSource={onSource}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("research-agents")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("research-agents")).toHaveTextContent("2 research activities");
    expect(screen.getByTestId("research-summary")).toHaveTextContent("4");
    expect(screen.getByTestId("research-timeline")).toHaveTextContent("Research activity recorded");
    expect(screen.getByTestId("research-timeline")).toHaveTextContent("Evidence references: 4");
    expect(screen.getByTestId("research-sources")).toHaveTextContent("src-web");
    expect(screen.getByTestId("research-evidence")).toHaveTextContent("ev-1");
    expect(screen.getByTestId("research-evidence")).toHaveTextContent("Evidence content is private");
    expect(screen.getByTestId("research-memory")).toHaveTextContent("mem-1");
    expect(screen.getByTestId("research-memory")).toHaveTextContent("Memory content is private");
    expect(screen.getByTestId("research-communications")).toHaveTextContent("launch-marketing → orchestrator");
    expect(screen.getByTestId("research-decisions")).toHaveTextContent("Related observable record");
    expect(screen.getByTestId("research-inspector")).toHaveTextContent("e-explore");
    expect(screen.getByTestId("research-inspector")).toHaveTextContent("Only observable metadata is shown");
    expect(screen.getByRole("link", { name: "View Agent Activity" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/activity?agent=launch-marketing",
    );
    expect(screen.getByTestId("research-breadcrumbs")).toHaveTextContent("Research");
    fireEvent.click(within(screen.getByTestId("research-agents")).getByRole("button", { name: /launch-sales/ }));
    expect(onAgent).toHaveBeenCalledWith("launch-sales");
    fireEvent.click(screen.getByRole("button", { name: /Research activity recorded/ }));
    expect(onEvent).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /src-web/ }));
    expect(onSource).toHaveBeenCalledWith("src-web", "launch-marketing");
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("research-share-status")).toHaveTextContent("View link copied"));
    expect(screen.queryByText(/intelligence score/i)).toBeNull();
    expect(screen.queryByText(/best researcher/i)).toBeNull();
    expect(screen.queryByText("private-body")).toBeNull();
    expect(screen.getByTestId("research-live")).toHaveTextContent("Run completed");
  });

  it("shows null vs zero, live, connection, clipboard failure, and empty research", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("no")) },
    });
    const empty = payload({
      live: true,
      selected_event: null,
      selected_source: null,
      summary: {
        research_activity_count: 0,
        research_event_count: 0,
        evidence_reference_count: null,
        source_reference_count: null,
        first_research_at: null,
        last_research_at: null,
      },
      research_activities: [],
      sources: [],
      evidence_references: [],
      memory_relationships: [],
      communication_relationships: [],
      decision_relationships: [],
      selected_agent: {
        agent_id: "launch-sales",
        role: "Sales Analyst",
        viewpoint: null,
        memory_scope: "team",
        research_activity_count: 0,
        evidence_reference_count: null,
        source_reference_count: null,
        memory_stored: 0,
        memory_used: 0,
      },
      empty_state: "No recorded research activity for this agent.",
    });
    const restored = payload({ live: true });
    restored.run = { ...restored.run, terminal: false, live: true, state: "EXPLORING" };
    const { rerender } = render(
      <AgentResearchTransparency
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-sales"
        connection="interrupted"
        viewState={{ view: "research", run: "run-2", agent: "launch-sales" }}
        {...handlers}
        onResetView={vi.fn()}
        onClearSelection={vi.fn()}
      />,
    );
    expect(screen.getByTestId("research-agents")).toHaveTextContent("0 research activities");
    expect(screen.getByTestId("research-agents")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("research-summary")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("research-summary")).toHaveTextContent("0");
    expect(screen.getByTestId("research-timeline")).toHaveTextContent("No recorded research activity for this agent.");
    expect(screen.getByTestId("research-evidence")).toHaveTextContent("No recorded evidence references for this agent.");
    expect(screen.getByTestId("research-sources")).toHaveTextContent("No recorded source metadata for this agent.");
    expect(screen.getByTestId("research-live")).toHaveTextContent("Connection interrupted");
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("research-share-status")).toHaveTextContent("Unable to copy view link"));
    expect((screen.getByTestId("research-manual-url") as HTMLTextAreaElement).value).toContain("/agents/research");
    rerender(<AgentResearchTransparency projectId="p1" runId="run-2" data={restored} connection="restored" {...handlers} />);
    expect(screen.getByTestId("research-live")).toHaveTextContent("Live updates restored");
    rerender(<AgentResearchTransparency projectId="p1" runId="run-2" data={restored} connection="live" {...handlers} />);
    expect(screen.getByTestId("research-live")).toHaveTextContent("● Live");
  });

  it("deep-links a selected event without ranking language", () => {
    render(
      <AgentResearchTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        selectedEventId="e-explore"
        viewState={{ view: "research", run: "run-2", agent: "launch-marketing", event: "e-explore", from: "2026-01-01" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("research-inspector")).toHaveTextContent("exploration");
    expect(screen.getByTestId("research-inspector")).toHaveTextContent("ev-1, ev-2");
    expect(screen.queryByText(/research quality score/i)).toBeNull();
    expect(screen.queryByText(/smartest/i)).toBeNull();
  });
});
