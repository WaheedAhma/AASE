import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AgentWorkspace } from "./AgentWorkspace";
import type { AgentActivityResponse, AgentPerformanceCard } from "@/lib/api";

const emptyGroups = {
  exploration: [] as AgentActivityResponse["agents"][0]["activities"]["exploration"],
  conversation: [] as AgentActivityResponse["agents"][0]["activities"]["conversation"],
  proposals: [] as AgentActivityResponse["agents"][0]["activities"]["proposals"],
  critiques: [] as AgentActivityResponse["agents"][0]["activities"]["critiques"],
  memory_retrieval: [] as AgentActivityResponse["agents"][0]["activities"]["memory_retrieval"],
  other: [] as AgentActivityResponse["agents"][0]["activities"]["other"],
};

const sample: AgentActivityResponse = {
  run_id: "run-1",
  ungrouped_activities: [],
  activities: [],
  summary: {
    run_id: "run-1",
    agent_count: 2,
    active_agents: 1,
    total_activity_events: 1,
    conversation_event_count: 0,
    exploration_event_count: 1,
    proposal_event_count: 0,
    critic_event_count: 0,
  },
  agents: [
    {
      agent_id: "launch-marketing",
      role: "domain_expert",
      viewpoint: "growth marketer biased toward a visible launch",
      memory_scope: "team",
      intake: {
        system_prompt: "You are in a product-launch meeting. Speak as your role only.",
        role_prompt: "You are domain_expert named launch-marketing.",
        user_prompt_shape: "Founder question: {founder_question}",
        data_inputs: ["Founder question"],
        memory_scope: "team",
        memory_rule: "team",
        forbidden_behaviors: [],
        allowed_tools: ["context_pack"],
        model_tier: "standard",
      },
      activity_count: 1,
      event_types: ["exploration"],
      activities: {
        ...emptyGroups,
        exploration: [
          {
            run_id: "run-1",
            event_id: "e1",
            agent_id: "launch-marketing",
            agent_name: null,
            agent_role: "domain_expert",
            event_type: "exploration",
            timestamp: "2026-08-30T08:22:14.000Z",
            status: null,
            message: "Launch campaign this year.",
            payload: { recommendation: "Launch campaign this year." },
          },
        ],
      },
    },
    {
      agent_id: "launch-risk",
      role: "critic",
      viewpoint: null,
      memory_scope: "team",
      intake: null,
      activity_count: 0,
      event_types: [],
      activities: emptyGroups,
    },
  ],
};

const marketingPerf: AgentPerformanceCard = {
  agent_id: "launch-marketing",
  role: "domain_expert",
  activity_count: 12,
  activity_by_type: { exploration: 1 },
  communications_sent: 3,
  communications_received: 4,
  exploration_count: 1,
  proposal_count: 2,
  critique_count: 1,
  conversation_count: 5,
  context_pack_count: 1,
  execution: { runs: 1, successes: 1, failures: 0, duration_ms: 1250 },
  evidence: {
    context_pack_count: 1,
    context_chunk_count: 4,
    context_source_count: 2,
    evidence_ref_count: 2,
  },
  model: {
    calls: 1,
    input_tokens: 10,
    output_tokens: 4,
    total_tokens: 14,
    cost_usd: 0.01,
    latency_ms: 50,
  },
};

const riskPerf: AgentPerformanceCard = {
  agent_id: "launch-risk",
  role: "critic",
  activity_count: 0,
  activity_by_type: {},
  communications_sent: 0,
  communications_received: 0,
  exploration_count: 0,
  proposal_count: 0,
  critique_count: 0,
  conversation_count: 0,
  context_pack_count: 0,
  execution: { runs: null, successes: null, failures: null, duration_ms: null },
  evidence: {
    context_pack_count: 0,
    context_chunk_count: 0,
    context_source_count: 0,
    evidence_ref_count: null,
  },
  model: {
    calls: 0,
    input_tokens: null,
    output_tokens: null,
    total_tokens: null,
    cost_usd: null,
    latency_ms: null,
  },
};

describe("AgentWorkspace", () => {
  it("lists real agents and shows selected activity", () => {
    render(<AgentWorkspace data={sample} />);
    expect(screen.getByTestId("agent-list")).toHaveTextContent("launch-marketing");
    expect(screen.getByTestId("agent-detail")).toHaveTextContent("domain_expert");
    expect(screen.getByTestId("agent-detail")).toHaveTextContent("Launch campaign this year.");
    expect(screen.getByTestId("agent-section-nav")).toHaveTextContent("Impact");
    expect(screen.getByTestId("agent-section-nav")).toHaveTextContent("Replay");
    expect(screen.getByTestId("agent-trace")).toHaveTextContent("Agent Trace");
    fireEvent.click(screen.getByRole("button", { name: /launch-risk/i }));
    expect(screen.getByTestId("agent-empty-activity")).toHaveTextContent(
      "No activity recorded for this agent in this run.",
    );
    expect(screen.getByTestId("agent-detail")).toHaveTextContent("No description available.");
  });

  it("links Discussion for the selected agent", () => {
    render(
      <AgentWorkspace
        data={sample}
        discussionHref="/workspace/p1/runs/run-1/agents/discussion"
      />,
    );
    expect(screen.getByTestId("agent-discussion-link")).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-1/agents/discussion?agent=launch-marketing",
    );
  });

  it("links Comparison for the selected agent", () => {
    render(
      <AgentWorkspace
        data={sample}
        comparisonHref="/workspace/p1/runs/run-1/agents/comparison"
      />,
    );
    expect(screen.getByTestId("agent-comparison-link")).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-1/agents/comparison?agent=launch-marketing",
    );
  });

  it("links Collaboration for the selected agent", () => {
    render(
      <AgentWorkspace
        data={sample}
        collaborationHref="/workspace/p1/runs/run-1/agents/collaboration"
      />,
    );
    expect(screen.getByTestId("agent-collaboration-link")).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-1/agents/collaboration?agent=launch-marketing",
    );
  });

  it("links Activity, Profile, and Transparency for the selected agent", () => {
    render(
      <AgentWorkspace
        data={sample}
        activityHref="/workspace/p1/runs/run-1/agents/activity"
        profileHref="/workspace/p1/runs/run-1/agents/profile"
        transparencyHref="/workspace/p1/runs/run-1/agents/transparency"
      />,
    );
    expect(screen.getByTestId("agent-activity-link")).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-1/agents/activity?agent=launch-marketing",
    );
    expect(screen.getByTestId("agent-profile-link")).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-1/agents/profile?agent=launch-marketing",
    );
    expect(screen.getByTestId("agent-transparency-link")).toHaveAttribute(
      "href",
      "/workspace/p1/runs/run-1/agents/transparency?agent=launch-marketing",
    );
  });

  it("opens the recorded system prompt", () => {
    render(<AgentWorkspace data={sample} />);
    fireEvent.click(screen.getByText(/View system prompt/i));
    expect(screen.getByTestId("system-prompt-body")).toHaveTextContent("product-launch meeting");
  });

  it("shows an empty roster message", () => {
    render(
      <AgentWorkspace
        data={{
          ...sample,
          agents: [],
          summary: { ...sample.summary, agent_count: 0, total_activity_events: 0 },
        }}
      />,
    );
    expect(screen.getByTestId("agents-empty")).toHaveTextContent(
      "No agents are available for this run.",
    );
  });

  it("renders performance metrics from actual telemetry", () => {
    render(
      <AgentWorkspace
        data={sample}
        performanceByAgent={{ "launch-marketing": marketingPerf, "launch-risk": riskPerf }}
      />,
    );
    expect(screen.getByTestId("agent-performance")).toBeTruthy();
    expect(screen.getByTestId("perf-activity")).toHaveTextContent("12");
    expect(screen.getByTestId("perf-sent")).toHaveTextContent("3");
    expect(screen.getByTestId("perf-received")).toHaveTextContent("4");
    expect(screen.getByTestId("perf-duration")).toHaveTextContent("1.25s");
    expect(screen.getByTestId("performance-bars")).toHaveTextContent("Activity");
  });

  it("shows not instrumented when execution was not recorded", () => {
    render(
      <AgentWorkspace data={sample} performanceByAgent={{ "launch-marketing": riskPerf }} />,
    );
    expect(screen.getByTestId("perf-duration")).toHaveTextContent("Not instrumented");
    expect(screen.getByTestId("perf-exec-runs")).toHaveTextContent("Not instrumented");
    expect(screen.getByTestId("perf-tokens")).toHaveTextContent("Not available");
  });

  it("updates performance when the selected agent changes", () => {
    render(
      <AgentWorkspace
        data={sample}
        performanceByAgent={{ "launch-marketing": marketingPerf, "launch-risk": riskPerf }}
      />,
    );
    expect(screen.getByTestId("perf-activity")).toHaveTextContent("12");
    fireEvent.click(screen.getByRole("button", { name: /launch-risk/i }));
    expect(screen.getByTestId("perf-activity")).toHaveTextContent("0");
    expect(screen.getByTestId("perf-duration")).toHaveTextContent("Not instrumented");
  });

  it("renders memory retrieval activity from API data", () => {
    const withRetrieval: AgentActivityResponse = {
      ...sample,
      agents: [
        {
          ...sample.agents[0],
          activity_count: 2,
          event_types: ["exploration", "memory_retrieval"],
          activities: {
            ...emptyGroups,
            exploration: sample.agents[0].activities.exploration,
            memory_retrieval: [
              {
                run_id: "run-1",
                event_id: "mr1",
                agent_id: "launch-marketing",
                agent_name: null,
                agent_role: "domain_expert",
                event_type: "memory_retrieval",
                timestamp: "2026-08-30T08:22:14.000Z",
                status: null,
                message: "2 memories loaded for this run",
                payload: {
                  memory_count: 2,
                  memory_ids: ["abc123", "def456"],
                  memory_types: ["finding", "insight"],
                  memory_scopes: ["team"],
                  source_types: ["exploration"],
                },
              },
            ],
          },
        },
        sample.agents[1],
      ],
    };
    render(<AgentWorkspace data={withRetrieval} />);
    expect(screen.getByText("Memory retrieval")).toBeTruthy();
    expect(screen.getByText("2 memories loaded for this run")).toBeTruthy();
    fireEvent.click(screen.getAllByText(/View event details/i)[1]);
    expect(screen.getByText("abc123, def456")).toBeTruthy();
    expect(screen.getByText("finding, insight")).toBeTruthy();
    expect(screen.getByText("Source types")).toBeTruthy();
    expect(screen.getByText("Memory IDs")).toBeTruthy();
  });

  it("renders observatory summary from recorded activity", () => {
    render(<AgentWorkspace data={sample} runState="SYNTHESIZING" />);
    expect(screen.getByTestId("obs-total")).toHaveTextContent("2 total");
    expect(screen.getByTestId("obs-completed")).toHaveTextContent("1");
    expect(screen.getByTestId("obs-historical-badge")).toHaveTextContent("Run completed");
    expect(screen.getByTestId("obs-status-launch-marketing")).toHaveTextContent("Completed");
    expect(screen.getByTestId("obs-status-launch-risk")).toHaveTextContent("No activity yet");
  });

  it("shows live waiting/active/failed from lifecycle events", () => {
    const live: AgentActivityResponse = {
      ...sample,
      activities: [
        {
          run_id: "run-1",
          event_id: "s1",
          agent_id: "launch-marketing",
          agent_name: null,
          agent_role: "domain_expert",
          event_type: "agent_started",
          timestamp: "2026-08-30T08:22:14.000Z",
          status: null,
          message: "started explore",
          payload: { agent_stage: "explore", agent_event: "agent_started" },
        },
        {
          run_id: "run-1",
          event_id: "f1",
          agent_id: "launch-risk",
          agent_name: null,
          agent_role: "critic",
          event_type: "agent_failed",
          timestamp: "2026-08-30T08:22:15.000Z",
          status: null,
          message: "failed",
          payload: { agent_stage: "explore", agent_event: "agent_failed" },
        },
      ],
    };
    render(<AgentWorkspace data={live} runState="EXPLORING" />);
    expect(screen.getByTestId("obs-live-badge")).toHaveTextContent("Live");
    expect(screen.getByTestId("obs-status-launch-marketing")).toHaveTextContent("Active");
    expect(screen.getByTestId("obs-status-launch-risk")).toHaveTextContent("Failed");
    expect(screen.getByTestId("agent-current-status")).toHaveTextContent("Active");
    expect(screen.getByTestId("obs-feed")).toHaveTextContent("started");
  });

  it("stops live active state after cancellation", () => {
    const live: AgentActivityResponse = {
      ...sample,
      activities: [
        {
          run_id: "run-1",
          event_id: "s1",
          agent_id: "launch-marketing",
          agent_name: null,
          agent_role: "domain_expert",
          event_type: "agent_started",
          timestamp: "2026-08-30T08:22:14.000Z",
          status: null,
          message: "started explore",
          payload: { agent_stage: "explore" },
        },
      ],
    };
    render(<AgentWorkspace data={live} runState="CANCELLED" />);
    expect(screen.getByTestId("obs-historical-badge")).toBeTruthy();
    expect(screen.getByTestId("obs-status-launch-marketing")).toHaveTextContent("Completed");
    expect(screen.queryByTestId("obs-live-badge")).toBeNull();
  });

  it("shows meeting speaker from meeting start events", () => {
    const live: AgentActivityResponse = {
      ...sample,
      activities: [
        {
          run_id: "run-1",
          event_id: "m1",
          agent_id: "launch-marketing",
          agent_name: null,
          agent_role: "domain_expert",
          event_type: "agent_started",
          timestamp: "2026-08-30T08:22:14.000Z",
          status: null,
          message: "started meeting",
          payload: { agent_stage: "meeting" },
        },
      ],
    };
    render(<AgentWorkspace data={live} runState="EXPLORING" />);
    expect(screen.getByTestId("obs-speaker")).toHaveTextContent("launch-marketing");
  });
});
