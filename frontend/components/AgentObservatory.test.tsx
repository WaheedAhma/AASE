import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AgentObservatory } from "./AgentObservatory";
import type { ObservatoryEvent } from "@/lib/observatory";
import { CommunicationObservatory } from "./CommunicationObservatory";
import type { CommunicationsResponse } from "@/lib/api";

const feed: ObservatoryEvent[] = [
  {
    id: "1",
    agentId: "launch-marketing",
    agentEvent: "agent_started",
    role: "domain_expert",
    agentStage: "explore",
    category: "agent",
    message: "launch-marketing started exploration",
    timestamp: "2026-08-30T12:41:03.000Z",
    payload: { agent_event: "agent_started", agent_id: "launch-marketing" },
  },
  {
    id: "2",
    agentId: "launch-marketing",
    agentEvent: "memory_retrieval",
    role: "domain_expert",
    agentStage: "explore",
    category: "memory",
    message: "launch-marketing retrieved 2 memories",
    timestamp: "2026-08-30T12:41:07.000Z",
    payload: { memory_count: 2, memory_ids: ["a", "b"] },
  },
  {
    id: "3",
    agentId: "launch-marketing",
    agentEvent: "communication",
    role: "domain_expert",
    agentStage: null,
    category: "communication",
    message: "launch-marketing sent message to orchestrator",
    timestamp: "2026-08-30T12:41:09.000Z",
    payload: { receiver: "orchestrator" },
  },
  {
    id: "4",
    agentId: "launch-marketing",
    agentEvent: "conversation",
    role: "domain_expert",
    agentStage: "meeting",
    category: "conversation",
    message: "launch-marketing speaking",
    timestamp: "2026-08-30T12:41:12.000Z",
    payload: { speaker_id: "launch-marketing" },
  },
];

describe("AgentObservatory", () => {
  it("renders live summary and feed", () => {
    render(
      <AgentObservatory
        summary={{ total: 36, active: 3, completed: 18, waiting: 15, failed: 0 }}
        feed={feed}
        connection="live"
        runState="EXPLORING"
        currentSpeaker="launch-marketing"
      />,
    );
    expect(screen.getByTestId("obs-total")).toHaveTextContent("36 total");
    expect(screen.getByTestId("obs-active")).toHaveTextContent("3");
    expect(screen.getByTestId("obs-completed")).toHaveTextContent("18");
    expect(screen.getByTestId("obs-waiting")).toHaveTextContent("15");
    expect(screen.getByTestId("obs-failed")).toHaveTextContent("0");
    expect(screen.getByTestId("obs-live-badge")).toHaveTextContent("Live");
    expect(screen.getByTestId("obs-feed")).toHaveTextContent("started exploration");
    expect(screen.getByTestId("obs-feed")).toHaveTextContent("retrieved 2 memories");
    expect(screen.getByTestId("obs-feed")).toHaveTextContent("sent message to orchestrator");
    expect(screen.getByTestId("obs-speaker")).toHaveTextContent("launch-marketing");
  });

  it("shows empty feed", () => {
    render(
      <AgentObservatory
        summary={{ total: 2, active: 0, completed: 0, waiting: 2, failed: 0 }}
        feed={[]}
        connection="live"
        runState="EXPLORING"
        currentSpeaker={null}
      />,
    );
    expect(screen.getByTestId("obs-feed-empty")).toHaveTextContent("No live agent activity yet.");
  });

  it("shows reconnecting and restored", () => {
    const { rerender } = render(
      <AgentObservatory
        summary={{ total: 1, active: 0, completed: 0, waiting: 1, failed: 0 }}
        feed={[]}
        connection="interrupted"
        runState="EXPLORING"
        currentSpeaker={null}
      />,
    );
    expect(screen.getByTestId("obs-connection")).toHaveTextContent("Live connection interrupted");
    rerender(
      <AgentObservatory
        summary={{ total: 1, active: 0, completed: 0, waiting: 1, failed: 0 }}
        feed={[]}
        connection="restored"
        runState="EXPLORING"
        currentSpeaker={null}
      />,
    );
    expect(screen.getByTestId("obs-connection")).toHaveTextContent("Live connection restored");
  });

  it("shows historical final state instead of live", () => {
    render(
      <AgentObservatory
        summary={{ total: 36, active: 0, completed: 32, waiting: 0, failed: 4 }}
        feed={feed}
        connection="closed"
        runState="SYNTHESIZING"
        currentSpeaker={null}
      />,
    );
    expect(screen.getByTestId("obs-historical-badge")).toHaveTextContent("Run completed");
    expect(screen.queryByTestId("obs-live-badge")).toBeNull();
    expect(screen.queryByTestId("obs-speaker")).toBeNull();
  });
});

describe("CommunicationObservatory live append", () => {
  const sample: CommunicationsResponse = {
    run_id: "run-1",
    summary: { total_messages: 0, agent_count: 0 },
    communications: [],
  };

  it("appends a live communication event", () => {
    render(
      <CommunicationObservatory
        data={sample}
        liveItems={[
          {
            event_id: "live-1",
            run_id: "run-1",
            message_id: null,
            sender_agent_id: "launch-marketing",
            receiver: "orchestrator",
            receiver_agent_id: "orchestrator",
            message_type: "proposal",
            timestamp: "2026-08-30T12:41:09.000Z",
            message: "launch-marketing sent message to orchestrator",
            trace_id: null,
            payload: {},
            envelope: {},
          },
        ]}
      />,
    );
    expect(screen.getByTestId("comm-timeline")).toHaveTextContent("launch-marketing → orchestrator");
  });
});
