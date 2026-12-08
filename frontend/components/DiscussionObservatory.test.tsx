import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DiscussionObservatory } from "./DiscussionObservatory";
import type { DiscussionItem, DiscussionResponse } from "@/lib/api";
import { mergeDiscussionItems, observatoryToDiscussionItem } from "@/lib/discussion";
import type { ObservatoryEvent } from "@/lib/observatory";
import { AgentsSubNav } from "./AgentsSubNav";

const item = (overrides: Partial<DiscussionItem>): DiscussionItem => ({
  event_id: "e1",
  run_id: "run-1",
  timestamp: "2026-08-30T10:42:01.000Z",
  type: "conversation",
  stage: "meeting",
  sender_agent_id: "launch-marketing",
  sender_role: "domain_expert",
  receiver_agent_id: null,
  receiver_role: null,
  message: "Position around health and convenience.",
  round: 1,
  related_event_id: null,
  addressed_to: "all_agents",
  message_type: null,
  ...overrides,
});

const pack = (items: DiscussionItem[]): DiscussionResponse => ({
  run_id: "run-1",
  items,
  summary: {
    event_count: items.length,
    participating_agents: 2,
    conversations: 1,
    communications: 1,
    proposals: 0,
    critiques: 0,
    consensus: 0,
  },
  participation: [
    { agent_id: "launch-marketing", messages: 1 },
    { agent_id: "launch-risk", messages: 1 },
  ],
  filtered_count: items.length,
  limit: 500,
  offset: 0,
});

const sampleItems: DiscussionItem[] = [
  item({}),
  item({
    event_id: "e2",
    timestamp: "2026-08-30T10:42:04.000Z",
    type: "communication",
    stage: "explore",
    sender_agent_id: "launch-risk",
    sender_role: "critic",
    receiver_agent_id: "launch-orchestrator",
    message: "Watch customer acquisition cost.",
    round: null,
    addressed_to: null,
    message_type: "note",
  }),
];

const liveConvo: ObservatoryEvent = {
  id: "sse-3",
  agentId: "launch-orchestrator",
  agentEvent: "conversation",
  role: "orchestrator",
  agentStage: "meeting",
  category: "conversation",
  message: "launch-orchestrator speaking",
  timestamp: "2026-08-30T10:42:10.000Z",
  payload: { round: 2 },
};

describe("DiscussionObservatory", () => {
  it("renders discussion, participation, and direction", () => {
    render(<DiscussionObservatory data={pack(sampleItems)} runState="SYNTHESIZING" />);
    expect(screen.getByTestId("discussion-timeline")).toHaveTextContent("Position around health");
    expect(screen.getByTestId("discussion-timeline")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("discussion-timeline")).toHaveTextContent("Team");
    expect(screen.getByTestId("discussion-timeline")).toHaveTextContent("launch-orchestrator");
    expect(screen.getByTestId("discussion-participation")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("discussion-summary")).toHaveTextContent("Events");
    expect(screen.getByTestId("discussion-historical")).toHaveTextContent("Run completed");
  });

  it("filters by agent, type, and search", () => {
    render(<DiscussionObservatory data={pack(sampleItems)} />);
    fireEvent.change(screen.getByTestId("discussion-agent-filter"), {
      target: { value: "launch-marketing" },
    });
    expect(screen.getByTestId("discussion-timeline")).toHaveTextContent("health and convenience");
    expect(screen.getByTestId("discussion-timeline")).not.toHaveTextContent("acquisition cost");
    fireEvent.change(screen.getByTestId("discussion-agent-filter"), { target: { value: "all" } });
    fireEvent.change(screen.getByTestId("discussion-type-filter"), { target: { value: "communication" } });
    expect(screen.getAllByTestId("discussion-item").length).toBe(1);
    fireEvent.change(screen.getByTestId("discussion-type-filter"), { target: { value: "all" } });
    fireEvent.change(screen.getByTestId("discussion-search"), { target: { value: "zzz-none" } });
    expect(screen.getByTestId("discussion-empty")).toHaveTextContent("No discussion messages match this search.");
  });

  it("honors initial agent filter from deep link", () => {
    render(<DiscussionObservatory data={pack(sampleItems)} initialAgent="launch-marketing" />);
    expect(screen.getByTestId("discussion-agent-filter")).toHaveValue("launch-marketing");
    expect(screen.getByTestId("discussion-timeline")).not.toHaveTextContent("acquisition cost");
  });

  it("shows empty, loading, and error states", () => {
    const { rerender } = render(<DiscussionObservatory data={pack([])} />);
    expect(screen.getByTestId("discussion-empty")).toHaveTextContent(
      "No agent discussion has been recorded for this run yet.",
    );
    rerender(<DiscussionObservatory data={null} loading />);
    expect(screen.getByTestId("discussion-loading")).toBeTruthy();
    rerender(<DiscussionObservatory data={null} error="Unable to load discussion." />);
    expect(screen.getByTestId("discussion-error")).toHaveTextContent("Unable to load discussion.");
  });

  it("shows live indicator and appends SSE without duplicating persisted items", () => {
    const persisted = pack(sampleItems);
    const { rerender } = render(
      <DiscussionObservatory data={persisted} liveEvents={[]} runState="EXPLORING" />,
    );
    expect(screen.getByTestId("discussion-live")).toHaveTextContent("Live");
    expect(screen.getAllByTestId("discussion-item").length).toBe(2);
    const duplicateStart: ObservatoryEvent = {
      id: "sse-dup",
      agentId: "launch-marketing",
      agentEvent: "conversation",
      role: "domain_expert",
      agentStage: "meeting",
      category: "conversation",
      message: "speaking",
      timestamp: "2026-08-30T10:42:01.000Z",
      payload: {},
    };
    rerender(
      <DiscussionObservatory
        data={persisted}
        liveEvents={[duplicateStart, liveConvo, liveConvo]}
        runState="EXPLORING"
      />,
    );
    expect(screen.getAllByTestId("discussion-item").length).toBe(3);
    expect(screen.getByTestId("discussion-timeline")).toHaveTextContent("launch-orchestrator");
  });

  it("keeps chronological order", () => {
    const reversed = pack([sampleItems[1], sampleItems[0]]);
    render(<DiscussionObservatory data={reversed} />);
    const nodes = screen.getAllByTestId("discussion-item");
    expect(nodes[0]).toHaveTextContent("health and convenience");
    expect(nodes[1]).toHaveTextContent("acquisition cost");
  });

  it("expands safe metadata only", () => {
    render(<DiscussionObservatory data={pack([sampleItems[0]])} />);
    fireEvent.click(screen.getByText("View details"));
    expect(screen.getByTestId("discussion-details")).toHaveTextContent("meeting");
    expect(screen.getByTestId("discussion-details")).not.toHaveTextContent("chain_of_thought");
  });
});

describe("discussion merge helpers", () => {
  it("drops duplicate live items", () => {
    const converted = observatoryToDiscussionItem(liveConvo);
    expect(converted).not.toBeNull();
    expect(mergeDiscussionItems([], [converted!, converted!]).length).toBe(1);
  });
});

describe("AgentsSubNav", () => {
  it("links Overview, Communications, Discussion, and Comparison", () => {
    render(<AgentsSubNav projectId="p1" runId="r1" />);
    expect(screen.getByRole("link", { name: "Discussion" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/discussion",
    );
    expect(screen.getByRole("link", { name: "Communications" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/communications",
    );
    expect(screen.getByRole("link", { name: /^Overview$/ })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents",
    );
    expect(screen.getByRole("link", { name: "Comparison" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/comparison",
    );
    expect(screen.getByRole("link", { name: "Agent Detail" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/detail",
    );
    expect(screen.getByRole("link", { name: "Historical" })).toHaveAttribute(
      "href",
      "/workspace/p1/agents/history",
    );
    expect(screen.getByRole("link", { name: "Observatory" })).toHaveAttribute(
      "href",
      "/workspace/p1/agents/observatory",
    );
    expect(screen.getByRole("link", { name: "Trends" })).toHaveAttribute(
      "href",
      "/workspace/p1/agents/trends",
    );
    expect(screen.getByRole("link", { name: "Run History" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/history",
    );
    expect(screen.getByRole("link", { name: "Observability" })).toHaveAttribute(
      "href",
      "/workspace/p1/observability",
    );
    expect(screen.getByRole("link", { name: "Drill-down" })).toHaveAttribute(
      "href",
      "/workspace/p1/observability/drilldown",
    );
    expect(screen.getByRole("link", { name: "Investigation" })).toHaveAttribute(
      "href",
      "/workspace/p1/observability/investigation",
    );
    expect(screen.getByRole("link", { name: "Run Analytics" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/analytics",
    );
    expect(screen.getByRole("link", { name: "Replay" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/replay",
    );
    expect(screen.getByRole("link", { name: "Transparency" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/transparency",
    );
    expect(screen.getByRole("link", { name: "Profile" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/profile",
    );
    expect(screen.getByRole("link", { name: "Activity" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/activity",
    );
    expect(screen.getByRole("link", { name: "Collaboration" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/collaboration",
    );
    expect(screen.getByRole("link", { name: "Conversation Timeline" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/conversation-timeline",
    );
    expect(screen.getByRole("link", { name: "Research" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/research",
    );
    expect(screen.getByRole("link", { name: "Memory" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/memory",
    );
    expect(screen.getByRole("link", { name: "Performance" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/performance",
    );
    expect(screen.getByRole("link", { name: "Decision" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/decision",
    );
    expect(screen.getByRole("link", { name: "Evidence & Data" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/evidence",
    );
    expect(screen.getByRole("link", { name: "Execution" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/execution",
    );
    expect(screen.getByRole("link", { name: "Trust" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/trust",
    );
    expect(screen.getByRole("link", { name: "Contribution" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/contribution",
    );
    expect(screen.getByRole("link", { name: "Impact" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/impact",
    );
    expect(screen.getByRole("link", { name: "Observability Overview" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/overview",
    );
    expect(screen.getByRole("link", { name: "Unified Timeline" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/timeline",
    );
    expect(screen.getByRole("link", { name: /^Search$/ })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/search",
    );
    expect(screen.getByRole("link", { name: "Audit" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/audit",
    );
    expect(screen.getByRole("link", { name: "Health" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/health",
    );
    expect(screen.getByRole("link", { name: "Alerts" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/alerts",
    );
  }, 15000);
});
