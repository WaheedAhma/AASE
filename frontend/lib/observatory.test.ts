import { describe, expect, it } from "vitest";
import type { AgentActivityCard } from "@/lib/api";
import {
  currentSpeakerId,
  deriveAgentStatus,
  isLiveRunState,
  observatoryEventFromRunEvent,
  summarizeStatuses,
  type ObservatoryEvent,
} from "./observatory";

const agent = (id: string, extras?: Partial<AgentActivityCard>): AgentActivityCard => ({
  agent_id: id,
  role: "domain_expert",
  viewpoint: null,
  memory_scope: "team",
  intake: null,
  activity_count: 0,
  event_types: [],
  activities: {
    exploration: [],
    conversation: [],
    proposals: [],
    critiques: [],
    memory_retrieval: [],
    other: [],
  },
  ...extras,
});

const event = (partial: Partial<ObservatoryEvent> & Pick<ObservatoryEvent, "id" | "agentEvent">): ObservatoryEvent => ({
  agentId: "launch-marketing",
  role: "domain_expert",
  agentStage: "explore",
  category: "agent",
  message: partial.message ?? partial.agentEvent,
  timestamp: partial.timestamp ?? "2026-08-30T12:00:00.000Z",
  payload: {},
  ...partial,
});

describe("observatory derivation", () => {
  it("marks live started agents active and others waiting", () => {
    const marketing = agent("launch-marketing");
    const risk = agent("launch-risk");
    const feed = [event({ id: "s", agentEvent: "agent_started" })];
    expect(deriveAgentStatus(marketing, feed, "EXPLORING")).toBe("active");
    expect(deriveAgentStatus(risk, feed, "EXPLORING")).toBe("waiting");
  });

  it("marks completed and failed from events", () => {
    const marketing = agent("launch-marketing");
    const risk = agent("launch-risk");
    expect(
      deriveAgentStatus(marketing, [event({ id: "c", agentEvent: "agent_completed" })], "EXPLORING"),
    ).toBe("completed");
    expect(
      deriveAgentStatus(risk, [event({ id: "f", agentId: "launch-risk", agentEvent: "agent_failed" })], "EXPLORING"),
    ).toBe("failed");
  });

  it("clears active when the run is terminal", () => {
    const marketing = agent("launch-marketing");
    expect(
      deriveAgentStatus(marketing, [event({ id: "s", agentEvent: "agent_started" })], "SYNTHESIZING"),
    ).toBe("completed");
    expect(
      deriveAgentStatus(marketing, [event({ id: "s", agentEvent: "agent_started" })], "CANCELLED"),
    ).toBe("completed");
    expect(isLiveRunState("CANCELLED")).toBe(false);
  });

  it("summarizes counts from real statuses", () => {
    const summary = summarizeStatuses(
      [agent("a"), agent("b"), agent("c"), agent("d")],
      { a: "active", b: "completed", c: "waiting", d: "failed" },
    );
    expect(summary).toEqual({ total: 4, active: 1, completed: 1, waiting: 1, failed: 1 });
  });

  it("tracks current speaker only while live", () => {
    const feed: ObservatoryEvent[] = [
      event({
        id: "1",
        agentEvent: "agent_started",
        agentStage: "meeting",
        message: "started meeting",
      }),
    ];
    expect(currentSpeakerId(feed, true)).toBe("launch-marketing");
    expect(currentSpeakerId(feed, false)).toBeNull();
    feed.push(
      event({
        id: "2",
        agentEvent: "agent_completed",
        agentStage: "meeting",
        message: "completed turn",
      }),
    );
    expect(currentSpeakerId(feed, true)).toBeNull();
  });

  it("ignores SSE payloads without agent_event", () => {
    expect(
      observatoryEventFromRunEvent({
        run_id: "r",
        state: "EXPLORING",
        state_version: 1,
        stage: "exploring",
      }),
    ).toBeNull();
  });
});
