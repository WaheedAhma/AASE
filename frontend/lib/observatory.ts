import type { AgentActivityCard, AgentActivityEvent, RunEvent } from "@/lib/api";

export const TERMINAL_RUN_STATES = new Set([
  "SYNTHESIZING",
  "CANCELLED",
  "FAILED",
  "DEGRADED_COMPLETE",
]);

export type AgentLiveStatus = "waiting" | "active" | "completed" | "failed" | "idle";

export type ObservatoryCategory =
  | "agent"
  | "memory"
  | "communication"
  | "conversation"
  | "execution"
  | "system";

export type ObservatoryEvent = {
  id: string;
  agentId: string | null;
  agentEvent: string;
  role: string | null;
  agentStage: string | null;
  category: ObservatoryCategory;
  message: string;
  timestamp: string | null;
  payload: Record<string, unknown>;
};

export type ObservatorySummary = {
  total: number;
  active: number;
  completed: number;
  waiting: number;
  failed: number;
};

export type ConnectionStatus = "idle" | "live" | "interrupted" | "restored" | "closed";

export function isLiveRunState(state: string | undefined | null): boolean {
  if (!state) return false;
  return !TERMINAL_RUN_STATES.has(state);
}

export function categoryFor(agentEvent: string): ObservatoryCategory {
  if (agentEvent === "memory_retrieval") return "memory";
  if (agentEvent === "communication") return "communication";
  if (agentEvent === "conversation") return "conversation";
  if (agentEvent === "execution") return "execution";
  if (
    agentEvent === "agent_started" ||
    agentEvent === "agent_completed" ||
    agentEvent === "agent_failed"
  ) {
    return "agent";
  }
  return "system";
}

export function formatObservatoryMessage(payload: Record<string, unknown>): string {
  const agentEvent = String(payload.agent_event || "");
  const agentId = String(payload.agent_id || "agent");
  const stage = String(payload.agent_stage || "");
  if (agentEvent === "agent_started") {
    if (stage === "meeting") return `${agentId} started meeting turn`;
    if (stage === "explore") return `${agentId} started exploration`;
    return `${agentId} started`;
  }
  if (agentEvent === "agent_completed") {
    if (stage === "meeting") return `${agentId} completed turn`;
    if (stage === "explore") return `${agentId} completed exploration`;
    return `${agentId} completed`;
  }
  if (agentEvent === "agent_failed") return `${agentId} failed`;
  if (agentEvent === "memory_retrieval") {
    const count = payload.memory_count;
    const n = typeof count === "number" ? count : 0;
    return `${agentId} retrieved ${n} memories`;
  }
  if (agentEvent === "communication") {
    const receiver = String(payload.receiver || "orchestrator");
    return `${agentId} sent message to ${receiver}`;
  }
  if (agentEvent === "conversation") return `${agentId} speaking`;
  if (agentEvent === "execution") {
    const status = String(payload.status || "completed");
    return `${agentId} execution ${status}`;
  }
  return agentEvent ? `${agentId} ${agentEvent}` : "";
}

export function observatoryEventFromRunEvent(event: RunEvent, index = 0): ObservatoryEvent | null {
  const agentEvent = event.agent_event;
  if (!agentEvent) return null;
  const payload: Record<string, unknown> = {
    agent_event: agentEvent,
    agent_id: event.agent_id,
    role: event.role,
    agent_stage: event.agent_stage,
    receiver: event.receiver,
    message_type: event.message_type,
    memory_count: event.memory_count,
    memory_ids: event.memory_ids,
    memory_types: event.memory_types,
    memory_scopes: event.memory_scopes,
    source_types: event.source_types,
    status: event.status,
    duration_ms: event.duration_ms,
    speaker_id: event.speaker_id,
    round: event.round,
    error: event.error,
  };
  const id = event.event_id || `${agentEvent}:${event.agent_id || "na"}:${index}`;
  return {
    id,
    agentId: event.agent_id ?? null,
    agentEvent,
    role: event.role ?? null,
    agentStage: event.agent_stage ?? null,
    category: categoryFor(agentEvent),
    message: formatObservatoryMessage(payload),
    timestamp: event.emitted_at ?? null,
    payload,
  };
}

export function observatoryEventFromActivity(
  event: AgentActivityEvent,
  index = 0,
): ObservatoryEvent | null {
  const type = event.event_type;
  if (
    type !== "agent_started" &&
    type !== "agent_completed" &&
    type !== "agent_failed" &&
    type !== "memory_retrieval" &&
    type !== "conversation"
  ) {
    return null;
  }
  const payload = {
    agent_event: type,
    agent_id: event.agent_id,
    role: event.agent_role,
    ...event.payload,
  };
  return {
    id: event.event_id || `${type}:${index}`,
    agentId: event.agent_id,
    agentEvent: type,
    role: event.agent_role,
    agentStage: typeof event.payload.agent_stage === "string" ? event.payload.agent_stage : null,
    category: categoryFor(type),
    message:
      type === "conversation" && event.agent_id
        ? `${event.agent_id} speaking`
        : formatObservatoryMessage(payload),
    timestamp: event.timestamp,
    payload,
  };
}

export function observatoryKey(item: ObservatoryEvent): string {
  return `${item.agentEvent}|${item.agentId ?? ""}|${item.agentStage ?? ""}|${item.message}`;
}

export function mergeObservatoryEvents(
  incoming: ObservatoryEvent[],
  existing: Map<string, ObservatoryEvent>,
): Map<string, ObservatoryEvent> {
  const next = new Map(existing);
  for (const item of incoming) {
    next.set(observatoryKey(item), item);
  }
  return next;
}

export function sortedFeed(events: Map<string, ObservatoryEvent> | ObservatoryEvent[]): ObservatoryEvent[] {
  const rows = Array.isArray(events) ? events : [...events.values()];
  return rows.sort((a, b) => {
    const left = a.timestamp || a.id;
    const right = b.timestamp || b.id;
    return left.localeCompare(right);
  });
}

export function deriveAgentStatus(
  agent: AgentActivityCard,
  feed: ObservatoryEvent[],
  runState: string | undefined,
): AgentLiveStatus {
  const live = isLiveRunState(runState);
  const mine = sortedFeed(feed.filter((item) => item.agentId === agent.agent_id));
  let status: AgentLiveStatus = live ? "waiting" : "idle";
  for (const item of mine) {
    if (item.agentEvent === "agent_failed") status = "failed";
    else if (item.agentEvent === "agent_started") status = "active";
    else if (item.agentEvent === "agent_completed") status = "completed";
    else if (item.agentEvent === "conversation" && live) status = "active";
  }
  if (status === "active" && !live) {
    status = mine.some((item) => item.agentEvent === "agent_failed") ? "failed" : "completed";
  }
  if (status === "waiting" || status === "idle") {
    const hasExplore = agent.activities.exploration.length > 0;
    const hasTalk = agent.activities.conversation.length > 0;
    if (hasExplore || hasTalk) return "completed";
  }
  return status;
}

export function summarizeStatuses(
  agents: AgentActivityCard[],
  statuses: Record<string, AgentLiveStatus>,
): ObservatorySummary {
  const summary: ObservatorySummary = {
    total: agents.length,
    active: 0,
    completed: 0,
    waiting: 0,
    failed: 0,
  };
  for (const agent of agents) {
    const status = statuses[agent.agent_id] ?? "idle";
    if (status === "active") summary.active += 1;
    else if (status === "completed") summary.completed += 1;
    else if (status === "waiting") summary.waiting += 1;
    else if (status === "failed") summary.failed += 1;
  }
  return summary;
}

export function currentSpeakerId(feed: ObservatoryEvent[], live: boolean): string | null {
  if (!live) return null;
  let speaker: string | null = null;
  for (const item of sortedFeed(feed)) {
    if (item.agentStage !== "meeting" || !item.agentId) continue;
    if (item.agentEvent === "agent_started" || item.agentEvent === "conversation") {
      speaker = item.agentId;
    }
    if (item.agentEvent === "agent_completed" || item.agentEvent === "agent_failed") {
      if (item.agentId === speaker) speaker = null;
    }
  }
  return speaker;
}

export function memoryEventsForAgent(
  feed: ObservatoryEvent[],
  agentId: string,
): AgentActivityEvent[] {
  return sortedFeed(feed)
    .filter((item) => item.agentId === agentId && item.agentEvent === "memory_retrieval")
    .map((item) => ({
      run_id: "",
      event_id: item.id,
      agent_id: agentId,
      agent_name: null,
      agent_role: item.role,
      event_type: "memory_retrieval",
      timestamp: item.timestamp,
      status: null,
      message: item.message,
      payload: item.payload,
    }));
}
