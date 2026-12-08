import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { LiveAgentWorld } from "./LiveAgentWorld";

const transparency = {
  note: "recorded",
  prompt_note: "System instructions are configured but private.",
  event_note: null,
  contribution_note: null,
  impact_note: null,
  comparison_note: null,
  project_id: "p1",
  run: {
    run_id: "run-2",
    project_id: "p1",
    state: "EXPLORING",
    question: "Should we launch?",
    started_at: "2026-02-01T00:00:00.000Z",
    live: true,
    terminal: false,
  },
  user_input: { question: "Should we launch?", documents: [] },
  agents: [{ agent_id: "launch-marketing", role: "Marketing", viewpoint: "growth", activity_count: 2, status: "active" }],
  selected: {
    identity: {
      agent_id: "launch-marketing",
      role: "Marketing",
      viewpoint: "growth",
      memory_scope: "team",
      run_id: "run-2",
      status: "active",
      started_at: "2026-02-01T10:00:00.000Z",
    },
    configuration: {
      role: "Marketing",
      viewpoint: "growth",
      responsibilities: "Market scan",
      expertise: ["market"],
      prompt_status: "Configured",
      prompt_note: "System instructions are configured but private.",
    },
    memory: {
      stored: 2,
      used: 1,
      memory_scope: "team",
      records: [{ memory_id: "87", kind: "stored", timestamp: "2026-02-01T10:01:00.000Z", source_type: "research" }],
      retrievals: [],
    },
    collected: [
      {
        title: "Exploration #1",
        source: "Web research",
        source_identifier: null,
        evidence_reference_count: 3,
        evidence_references: ["e1"],
        status: "recorded",
        timestamp: "2026-02-01T10:02:00.000Z",
        event_id: "ex1",
        related_candidate_id: null,
      },
    ],
    performance: { model_calls: 2, model_tokens: 10, model_latency: 4, execution_count: 1, execution_duration: 8 },
    contribution: { units: 4, percentage: 20 },
    impact: { proposals: 0, linked_candidates: 0, decision_influence: false, findings: 1, evidence_refs: 3 },
    communications: { sent: 1, received: 0, items: [] },
    activity_count: 2,
    timeline: [],
  },
  selected_event: null,
  comparison: [],
  communication_graph: { nodes: [], edges: [] },
  communications: [],
  related_links: [],
  live: true,
};

vi.mock("@/lib/api", () => ({
  api: {
    getRun: () => Promise.resolve({ id: "run-2", state: "EXPLORING", query: "Should we launch?" }),
    eventsUrl: () => "http://localhost/events",
    getAgents: () =>
      Promise.resolve({
        run_id: "run-2",
        agent_count: 2,
        agents: [
          { id: "launch-marketing", role: "domain_expert", objective: "Grow", viewpoint: "launch now" },
          { id: "launch-risk", role: "critic", objective: "Attack", viewpoint: "controlled beta" },
        ],
      }),
    getDiscussion: () =>
      Promise.resolve({
        run_id: "run-2",
        items: [
          {
            event_id: "d1",
            run_id: "run-2",
            timestamp: "2026-02-01T10:03:00.000Z",
            type: "conversation",
            stage: "meeting",
            sender_agent_id: "launch-marketing",
            sender_role: "domain_expert",
            receiver_agent_id: "launch-risk",
            receiver_role: "critic",
            message: "Price around a controlled beta.",
            round: 1,
            related_event_id: null,
            addressed_to: "launch-risk",
            message_type: null,
          },
        ],
        summary: {
          event_count: 1,
          participating_agents: 2,
          conversations: 1,
          communications: 0,
          proposals: 0,
          critiques: 0,
          consensus: 0,
        },
        participation: [{ agent_id: "launch-marketing", messages: 1 }],
        filtered_count: 1,
        limit: 200,
        offset: 0,
      }),
    getConversation: () => Promise.resolve({ run_id: "run-2", turns: [] }),
    getAgentTransparency: () => Promise.resolve(transparency),
    getAgentContributionForAgent: () =>
      Promise.resolve({
        run_id: "run-2",
        run_state: "EXPLORING",
        terminal: false,
        formulas: {},
        agent: {
          agent_id: "launch-marketing",
          role: "domain_expert",
          contribution_units: 4,
          observed_quality_score: null,
          contribution_percentage: 20,
          contribution: {
            activity: { meaningful_event_count: 2, event_types: {} },
            evidence: {
              context_pack_count: 1,
              context_chunk_count: 2,
              context_source_count: 1,
              evidence_ref_count: 3,
              finding_count: 1,
            },
            proposals: { count: 0, linked_candidate_count: 0 },
            critiques: { count: 0 },
            verification: {
              finding_count: null,
              ledger_matched: null,
              supported: null,
              unsupported: null,
              contradicted: null,
            },
            decision_influence: {
              proven: false,
              selected_candidate_count: null,
              selected_candidate_ids: [],
              votes_cast: 0,
            },
            communication: { sent: 1, received: 0 },
            execution: {},
            model: {},
          },
          score_explanation: "Units from recorded activity.",
          limitations: [],
          formulas: {},
        },
      }),
    getAgentImpactForAgent: () =>
      Promise.resolve({
        run_id: "run-2",
        run_state: "EXPLORING",
        terminal: false,
        agent: {
          agent_id: "launch-marketing",
          role: "domain_expert",
          findings: { count: 1, evidence_ref_count: 3, unique_evidence_refs: 1, evidence_refs: ["e1"] },
          proposals: { count: 0, linked_candidates: 0, linked_candidate_ids: [] },
          critique: { count: 0 },
          decision: {
            linked_candidate_count: 0,
            selected_candidate_count: null,
            selected_candidate_ids: [],
            decision_influence: false,
            explanation: "No selected-candidate link recorded.",
          },
          judging: { votes_cast: 0, agent_identity_proven: false, note: "" },
          final_output: { recommendation_match: null },
        },
        limitations: [],
      }),
    getAgentResearchTransparency: () =>
      Promise.resolve({
        sources: [{ source_id: "s1", source_kind: "web", source_type: "research", source_event_id: null, timestamp: null, reference_count: 2 }],
      }),
    getEvidence: () =>
      Promise.resolve({ run_id: "run-2", snapshot_version: null, sources: [], claims: [] }),
    listProjectSources: () => Promise.resolve([]),
    getBranches: () =>
      Promise.resolve({
        run_id: "run-2",
        branches: [{ id: "b1", name: "Tiered launch", world_state: {} }],
        internal_consistency: {
          evidence_coverage: 0.4,
          judge_agreement: 0.5,
          branch_stability: 0.5,
          verification_pass_rate: 0.5,
          composite: null,
          explainer: "Internal consistency inside this run, not a real-world probability.",
        },
      }),
    getResult: () => Promise.reject(new Error("pack not ready")),
  },
}));

class FakeSource {
  addEventListener() {}
  close() {}
  onerror = null;
  onopen = null;
}
vi.stubGlobal("EventSource", FakeSource);

describe("LiveAgentWorld", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists agents separately, shows conversation, and opens collected sources on click", async () => {
    render(<LiveAgentWorld projectId="p1" runId="run-2" question="Should we launch?" />);
    expect(screen.getByTestId("live-agent-world")).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("live-world-roster")).toHaveTextContent("launch-marketing"));
    expect(screen.getByTestId("live-world-roster")).toHaveTextContent("launch-risk");
    expect(screen.getByTestId("live-world-question")).toHaveTextContent("Should we launch?");
    expect(screen.getByTestId("live-world-feed")).toHaveTextContent("Price around a controlled beta.");
    expect(screen.getByTestId("live-world-pipeline")).toHaveTextContent("Society");
    fireEvent.click(screen.getByRole("button", { name: /launch-marketing/ }));
    await waitFor(() => expect(screen.getByTestId("live-world-agent-detail")).toHaveTextContent("Exploration #1"));
    expect(screen.getByTestId("live-world-agent-detail")).toHaveTextContent("Web research");
    expect(screen.getByTestId("live-world-agent-detail")).toHaveTextContent("Evidence refs: 3");
    expect(screen.getByTestId("live-world-agent-detail")).toHaveTextContent("Stored 2");
    expect(screen.getByRole("link", { name: "Agent Detail" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-2/agents/detail?agent=launch-marketing",
    );
    expect(screen.queryByText(/You are in a product-launch meeting/i)).toBeNull();
    expect(screen.queryByText(/chain.of.thought/i)).toBeNull();
    expect(screen.queryByText(/api key/i)).toBeNull();
  });
});
