import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentObservabilitySearch } from "./AgentObservabilitySearch";
import type { AgentObservabilitySearchResponse, ObservabilitySearchItem } from "@/lib/api";

const item = (overrides?: Partial<ObservabilitySearchItem>): ObservabilitySearchItem => ({
  id: "research:e-explore",
  timestamp: "2026-02-01T10:32:10.000Z",
  agent_id: "launch-marketing",
  category: "research",
  title: "Research context recorded",
  event_id: "e-explore",
  event_type: "exploration",
  status: null,
  related_event_id: "e-explore",
  related_source_id: null,
  related_memory_id: null,
  related_candidate_id: null,
  communication_id: null,
  model: null,
  counts: { evidence_ref_count: 1 },
  href: "/workspace/p1/runs/run-2/agents/research?agent=launch-marketing&event=e-explore",
  timeline_href: "/workspace/p1/runs/run-2/agents/timeline?agent=launch-marketing&event=e-explore",
  ...overrides,
});

const payload = (overrides?: Partial<AgentObservabilitySearchResponse>): AgentObservabilitySearchResponse => ({
  note: "Search covers recorded observable metadata for this run.",
  privacy_note: "Search covers observable metadata only. Private reasoning and content are excluded.",
  live_note: "The run is still in progress. Observability data may change.",
  empty_state: "No observable records found.",
  empty_hint: "Try a different search term or adjust the filters.",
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
  agent_id: "launch-marketing",
  agents: [
    { agent_id: "launch-marketing", role: "Marketing Analyst", viewpoint: null },
    { agent_id: "launch-sales", role: "Sales Analyst", viewpoint: null },
  ],
  available_categories: ["research", "decision", "memory"],
  available_statuses: ["team", "completed"],
  category: null,
  query: "e-explore",
  status: null,
  items: [item(), item({ id: "memory:m1", timestamp: "2026-02-01T09:00:00.000Z", category: "memory", title: "Memory record stored", event_id: "m1", status: "team", counts: { evidence_ref_count: 0 } })],
  selected: item(),
  navigation: [{ label: "Activity", href: "/workspace/p1/runs/run-2/agents/activity?agent=launch-marketing" }],
  live: false,
  limit: 50,
  offset: 0,
  total: 2,
  ...overrides,
});

const handlers = {
  onSelectAgent: vi.fn(),
  onSelectEvent: vi.fn(),
  onRetry: vi.fn(),
};

describe("AgentObservabilitySearch", () => {
  it("shows loading, error, and empty states", () => {
    const { rerender } = render(<AgentObservabilitySearch projectId="p1" runId="run-2" data={null} loading {...handlers} />);
    expect(screen.getByTestId("observability-search-loading")).toHaveTextContent("Searching observable records");
    rerender(<AgentObservabilitySearch projectId="p1" runId="run-2" data={null} error="agent not found" {...handlers} />);
    expect(screen.getByTestId("observability-search-error")).toHaveTextContent("The requested observability view was not found.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(handlers.onRetry).toHaveBeenCalled();
    rerender(<AgentObservabilitySearch projectId="p1" runId="run-2" data={null} {...handlers} />);
    expect(screen.getByTestId("observability-search-empty")).toHaveTextContent("No observable records found.");
  });

  it("renders search, filters, results, selected record, and URL actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onAgent = vi.fn();
    const onEvent = vi.fn();
    const onCategory = vi.fn();
    const onStatus = vi.fn();
    const onQuery = vi.fn();
    const onFrom = vi.fn();
    const onTo = vi.fn();
    const onPage = vi.fn();
    const onReset = vi.fn();
    const onClear = vi.fn();
    render(
      <AgentObservabilitySearch
        projectId="p1"
        runId="run-2"
        data={payload({ limit: 1, total: 2 })}
        selectedAgentId="launch-marketing"
        selectedEventId="e-explore"
        selectedCategory="research"
        selectedStatus="team"
        query="e-explore"
        debounceMs={0}
        viewState={{ view: "search", run: "run-2", agent: "launch-marketing", event: "e-explore", category: "research", q: "e-explore", status: "team" }}
        onSelectAgent={onAgent}
        onSelectEvent={onEvent}
        onSelectCategory={onCategory}
        onSelectStatus={onStatus}
        onQueryChange={onQuery}
        onFromChange={onFrom}
        onToChange={onTo}
        onPage={onPage}
        onRetry={vi.fn()}
        onResetView={onReset}
        onClearSearch={onClear}
      />,
    );
    expect(screen.getByTestId("observability-search-workspace")).toHaveTextContent("Search Observability");
    expect(screen.getByTestId("observability-search-workspace")).toHaveTextContent("Search covers observable metadata only.");
    expect(screen.getByTestId("observability-search-results")).toHaveTextContent("Research context recorded");
    expect(screen.getByTestId("observability-search-inspector")).toHaveTextContent("e-explore");
    expect(screen.getByTestId("observability-search-inspector")).toHaveTextContent("Open related observability");
    expect(screen.getByRole("link", { name: "Unified Timeline" })).toHaveAttribute("href", expect.stringContaining("/agents/timeline"));
    expect(screen.queryByText(/caused/i)).toBeNull();
    expect(screen.queryByText(/private-cot/i)).toBeNull();
    fireEvent.change(screen.getByTestId("observability-search-input"), { target: { value: "launch-sales" } });
    await waitFor(() => expect(onQuery).toHaveBeenCalledWith("launch-sales"));
    fireEvent.click(within(screen.getByTestId("observability-search-agents")).getByRole("button", { name: "All agents" }));
    expect(onAgent).toHaveBeenCalledWith("");
    fireEvent.click(within(screen.getByTestId("observability-search-categories")).getByRole("button", { name: "Research" }));
    expect(onCategory).toHaveBeenCalledWith("research");
    fireEvent.click(within(screen.getByTestId("observability-search-statuses")).getByRole("button", { name: "team" }));
    expect(onStatus).toHaveBeenCalledWith("team");
    fireEvent.change(within(screen.getByTestId("observability-search-time")).getByLabelText("From"), { target: { value: "2026-02-01T00:00" } });
    expect(onFrom).toHaveBeenCalled();
    fireEvent.change(within(screen.getByTestId("observability-search-time")).getByLabelText("To"), { target: { value: "2026-02-02T00:00" } });
    expect(onTo).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reset View" }));
    expect(onReset).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear Search" }));
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(screen.getByTestId("observability-search-share-status")).toHaveTextContent("View link copied"));
    expect(writeText.mock.calls[0][0]).toContain("/agents/search");
    expect(writeText.mock.calls[0][0]).toContain("q=e-explore");
    expect(writeText.mock.calls[0][0]).not.toContain("view=");
    expect(screen.getByTestId("observability-search-live")).toHaveTextContent("Run completed");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onPage).toHaveBeenCalledWith(1);
  });

  it("shows empty results, null vs zero, live refresh, and event requires agent in share URL", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    const empty = payload({
      live: true,
      selected: null,
      items: [],
      total: 0,
      query: "missing",
    });
    const loadSearch = vi.fn().mockResolvedValue(payload({ live: true }));
    const restored = payload({ live: true });
    restored.run = { ...restored.run, terminal: false, live: true, state: "EXPLORING" };
    const { rerender } = render(
      <AgentObservabilitySearch
        projectId="p1"
        runId="run-2"
        data={empty}
        selectedAgentId="launch-marketing"
        query="missing"
        connection="interrupted"
        viewState={{ view: "search", run: "run-2", agent: "launch-marketing", q: "missing" }}
        {...handlers}
        onResetView={vi.fn()}
        onClearSearch={vi.fn()}
      />,
    );
    expect(screen.getByTestId("observability-search-results")).toHaveTextContent("No observable records found.");
    expect(screen.getByTestId("observability-search-results")).toHaveTextContent("Try a different search term or adjust the filters.");
    expect(screen.getByTestId("observability-search-live")).toHaveTextContent("Connection interrupted");
    rerender(
      <AgentObservabilitySearch projectId="p1" runId="run-2" data={restored} selectedAgentId="launch-marketing" connection="restored" liveTick={1} loadSearch={loadSearch} {...handlers} />,
    );
    expect(screen.getByTestId("observability-search-live")).toHaveTextContent("Live updates restored");
    await waitFor(() => expect(loadSearch).toHaveBeenCalled());
    const zero = payload({
      selected: null,
      items: [item({ id: "research:zero", event_id: "zero", counts: { evidence_ref_count: 0 } })],
      total: 1,
    });
    rerender(<AgentObservabilitySearch projectId="p1" runId="run-2" data={zero} {...handlers} />);
    expect(screen.getByTestId("observability-search-results")).toHaveTextContent("Evidence references: 0");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    rerender(
      <AgentObservabilitySearch
        projectId="p1"
        runId="run-2"
        data={payload()}
        selectedEventId="e-explore"
        viewState={{ view: "search", run: "run-2", event: "e-explore", q: "e-explore" }}
        {...handlers}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share View" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toContain("/agents/search");
    expect(writeText.mock.calls[0][0]).toContain("q=e-explore");
    expect(writeText.mock.calls[0][0]).not.toContain("event=");
    expect(writeText.mock.calls[0][0]).not.toContain("agent=");
  });
});
