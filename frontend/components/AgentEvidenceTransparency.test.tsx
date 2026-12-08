import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentEvidenceTransparency } from "./AgentEvidenceTransparency";
import type { AgentEvidenceTransparencyResponse } from "@/lib/api";

const payload = (overrides?: Partial<AgentEvidenceTransparencyResponse>): AgentEvidenceTransparencyResponse => ({
  note: "Agent evidence and data shows recorded research activity, source metadata, and evidence references for this agent. It does not measure intelligence, reasoning quality, or research quality.",
  event_note: "Only observable metadata is shown. Hidden reasoning and private content are excluded.",
  evidence_note: "Evidence content is private; only observable references are shown.",
  memory_note: "Related observable memory. Memory content is private; only observable metadata is shown.",
  communication_note: "Message content is private; only observable routing metadata is shown.",
  decision_note: "Related observable decision activity",
  live_note: "Research and evidence records may continue to update while the run is live.",
  empty_agent: "Select an agent to inspect collected evidence and data.",
  empty_research: "No recorded research activity for this agent.",
  empty_evidence: "No recorded evidence references for this agent.",
  empty_source: "No recorded source activity for this agent.",
  empty_memory: "No related observable memory for this agent.",
  empty_communication: "No related observable communications for this agent.",
  empty_agents: "No participating agents recorded for this run.",
  project_id: "p1",
  run: {
    run_id: "run-2",
    project_id: "p1",
    question: "Analyze the market opportunity for this product.",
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
      source_count: 1,
      evidence_reference_count: 4,
      memory_stored: 3,
      memory_used: 2,
    },
    {
      agent_id: "launch-sales",
      role: "Sales Analyst",
      viewpoint: null,
      memory_scope: "team",
      research_activity_count: 0,
      source_count: null,
      evidence_reference_count: null,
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
    source_count: 1,
    evidence_reference_count: 4,
    memory_stored: 3,
    memory_used: 2,
  },
  summary: {
    research_activity_count: 2,
    source_count: 1,
    evidence_reference_count: 4,
    memory_count: 1,
    communication_count: 1,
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
  memory_records: [
    {
      memory_id: "mem-1",
      timestamp: "2026-02-01T10:32:15.000Z",
      scope: "team",
      memory_type: "finding",
      source_type: "exploration",
      related_event_id: "e-explore",
      retrieval_count: null,
      used_count: null,
      kind: "stored",
    },
  ],
  communications: [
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
  timeline: [
    {
      timestamp: "2026-02-01T10:32:10.000Z",
      category: "source",
      event_id: "e-pack",
      agent_id: "launch-marketing",
      source_id: "src-web",
      evidence_id: null,
      memory_id: null,
      communication_id: null,
      related_event_id: "e-pack",
      title: null,
      event_type: null,
      source_kind: "context_pack",
      evidence_reference_count: 3,
      source_count: null,
    },
    {
      timestamp: "2026-02-01T10:32:14.000Z",
      category: "research",
      event_id: "e-explore",
      agent_id: "launch-marketing",
      source_id: null,
      evidence_id: null,
      memory_id: null,
      communication_id: null,
      related_event_id: "e-explore",
      title: "Research activity recorded",
      event_type: "exploration",
      source_kind: "agent_event",
      evidence_reference_count: 4,
      source_count: null,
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
  selected_evidence: {
    evidence_id: "ev-1",
    source_kind: "agent_event",
    source_id: null,
    related_event_id: "e-explore",
    timestamp: "2026-02-01T10:32:14.000Z",
    count: 1,
  },
  related_links: [
    { label: "View Agent Research", href: "/workspace/p1/runs/run-2/agents/research?agent=launch-marketing" },
    { label: "View Agent Memory", href: "/workspace/p1/runs/run-2/agents/memory?agent=launch-marketing" },
    { label: "View Agent Communications", href: "/workspace/p1/runs/run-2/agents/collaboration?agent=launch-marketing" },
    { label: "View Agent Decision", href: "/workspace/p1/runs/run-2/agents/decision?agent=launch-marketing" },
  ],
  live: false,
  empty_state: null,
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

describe("AgentEvidenceTransparency", () => {
  it("shows loading, error, and empty states", () => {
    const { rerender } = render(
      <AgentEvidenceTransparency projectId="p1" runId="run-2" data={null} loading {...handlers} />,
    );
    expect(screen.getByTestId("evidence-loading")).toHaveTextContent("Loading agent evidence");
    rerender(
      <AgentEvidenceTransparency projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} />,
    );
    expect(screen.getByTestId("evidence-error")).toHaveTextContent("Agent not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(handlers.onRetry).toHaveBeenCalled();
    rerender(<AgentEvidenceTransparency projectId="p1" runId="run-2" data={null} error="evidence not found" {...handlers} />);
    expect(screen.getByTestId("evidence-error")).toHaveTextContent("Evidence not found.");
    rerender(<AgentEvidenceTransparency projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("evidence-empty")).toHaveTextContent("Select an agent to inspect collected evidence and data.");
  });

  it("renders selector, summary, sections, inspector, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const onSource = vi.fn();
    const onEvidence = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentEvidenceTransparency
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedAgentId="launch-marketing"
        selectedEventId="e-explore"
        selectedSourceId="src-web"
        selectedEvidenceId="ev-1"
        viewState={{
          view: "evidence",
          run: "run-2",
          agent: "launch-marketing",
          event: "e-explore",
          source: "src-web",
          evidence: "ev-1",
        }}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onSelectSource={onSource}
        onSelectEvidence={onEvidence}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByTestId("evidence-workspace")).toHaveTextContent("Agent Evidence & Data");
    expect(screen.getByTestId("evidence-agents")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("evidence-summary")).toHaveTextContent("Research Activities");
    expect(screen.getByTestId("evidence-summary")).toHaveTextContent("4");
    expect(screen.getByTestId("evidence-research")).toHaveTextContent("Research activity recorded");
    expect(screen.getByTestId("evidence-sources")).toHaveTextContent("src-web");
    expect(screen.getByTestId("evidence-references")).toHaveTextContent("ev-1");
    expect(screen.getByTestId("evidence-references")).toHaveTextContent("Evidence content is private");
    expect(screen.getByTestId("evidence-memory")).toHaveTextContent("mem-1");
    expect(screen.getByTestId("evidence-communications")).toHaveTextContent("launch-marketing → orchestrator");
    expect(screen.getByTestId("evidence-timeline")).toHaveTextContent("research");
    expect(screen.getByTestId("evidence-decisions")).toHaveTextContent("Related observable decision activity");
    expect(screen.getByTestId("evidence-inspector")).toHaveTextContent("Selected evidence: ev-1");
    expect(screen.getAllByRole("link", { name: "View Agent Memory" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "View Agent Communications" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "View Agent Decision" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/decision?agent=launch-marketing",
    );
    fireEvent.click(within(screen.getByTestId("evidence-agents")).getByRole("button", { name: /launch-sales/ }));
    expect(onAgent).toHaveBeenCalledWith("launch-sales");
    fireEvent.click(screen.getByRole("button", { name: /Research activity recorded/ }));
    expect(onEvent).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /src-web/ }));
    expect(onSource).toHaveBeenCalledWith("src-web", "launch-marketing");
    fireEvent.click(screen.getByRole("button", { name: /ev-1/ }));
    expect(onEvidence).toHaveBeenCalledWith("ev-1", "launch-marketing");
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Selection" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("evidence-share-status")).toHaveTextContent("View link copied"));
    expect(screen.queryByText(/this evidence caused the decision/i)).toBeNull();
    expect(screen.queryByText(/intelligence score/i)).toBeNull();
    expect(screen.queryByText("private-body")).toBeNull();
    expect(screen.getByTestId("evidence-live")).toHaveTextContent("Run completed");
  });

  it("shows null vs zero, live, connection, clipboard failure, and empty collection", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("no")) },
    });
    const empty = payload({
      live: true,
      selected_event: null,
      selected_source: null,
      selected_evidence: null,
      summary: {
        research_activity_count: 0,
        source_count: null,
        evidence_reference_count: null,
        memory_count: 0,
        communication_count: 0,
        first_research_at: null,
        last_research_at: null,
      },
      research_activities: [],
      sources: [],
      evidence_references: [],
      memory_records: [],
      communications: [],
      timeline: [],
      decision_relationships: [],
      selected_agent: {
        agent_id: "launch-sales",
        role: "Sales Analyst",
        viewpoint: null,
        memory_scope: "team",
        research_activity_count: 0,
        source_count: null,
        evidence_reference_count: null,
        memory_stored: 0,
        memory_used: 0,
      },
      empty_state: "No recorded research activity for this agent.",
    });
    const restored = payload({ live: true });
    restored.run = { ...restored.run, terminal: false, live: true, state: "EXPLORING" };
    const { rerender } = render(
      <AgentEvidenceTransparency
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-sales"
        connection="interrupted"
        viewState={{ view: "evidence", run: "run-2", agent: "launch-sales" }}
        {...handlers}
        onResetView={vi.fn()}
        onClearSelection={vi.fn()}
      />,
    );
    expect(screen.getByTestId("evidence-summary")).toHaveTextContent("Not available for this run");
    expect(screen.getByTestId("evidence-summary")).toHaveTextContent("0");
    expect(screen.getByTestId("evidence-research")).toHaveTextContent("No recorded research activity for this agent.");
    expect(screen.getByTestId("evidence-references")).toHaveTextContent("No recorded evidence references for this agent.");
    expect(screen.getByTestId("evidence-sources")).toHaveTextContent("No recorded source activity for this agent.");
    expect(screen.getByTestId("evidence-live")).toHaveTextContent("Connection interrupted");
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("evidence-share-status")).toHaveTextContent("Unable to copy view link"));
    expect((screen.getByTestId("evidence-manual-url") as HTMLTextAreaElement).value).toContain("/agents/evidence");
    rerender(<AgentEvidenceTransparency projectId="p1" runId="run-2" data={restored} selectedAgentId="launch-marketing" connection="restored" {...handlers} />);
    expect(screen.getByTestId("evidence-live")).toHaveTextContent("Live updates restored");
    rerender(<AgentEvidenceTransparency projectId="p1" runId="run-2" data={restored} selectedAgentId="launch-marketing" connection="live" {...handlers} />);
    expect(screen.getByTestId("evidence-live")).toHaveTextContent("● Live");
  });

  it("shows select-agent empty state without fabricated scores", () => {
    render(
      <AgentEvidenceTransparency
        projectId="p1"
        runId="run-2"
        data={payload({ empty_state: "Select an agent to inspect collected evidence and data." })}
        viewState={{ view: "evidence", run: "run-2" }}
        {...handlers}
      />,
    );
    expect(screen.getByTestId("evidence-select-agent")).toHaveTextContent(
      "Select an agent to inspect collected evidence and data.",
    );
    expect(screen.queryByText("best researcher")).toBeNull();
    expect(screen.getByTestId("evidence-workspace")).toHaveTextContent("does not measure intelligence");
  });
});
