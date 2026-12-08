import type { AgentTraceItem, AgentTraceSummary } from "@/lib/api";
import type { ObservatoryEvent } from "@/lib/observatory";

const TYPE_RANK: Record<string, number> = {
  agent_started: 0,
  memory_retrieval: 1,
  context_pack: 2,
  exploration: 3,
  communication_sent: 4,
  communication_received: 5,
  conversation: 6,
  proposal: 7,
  critique: 8,
  execution: 9,
  model_call: 10,
  agent_completed: 11,
  agent_failed: 12,
};

export const TRACE_FILTERS = [
  "all",
  "agent",
  "memory",
  "evidence",
  "communication",
  "conversation",
  "decision",
  "model",
  "execution",
] as const;

export type TraceFilter = (typeof TRACE_FILTERS)[number];

export function sourceKey(item: AgentTraceItem): string {
  return `${item.source_kind}:${item.source_event_id}:${item.type}`;
}

export function semanticKey(item: AgentTraceItem): string {
  return `${item.type}|${item.timestamp ?? ""}|${item.stage ?? ""}`;
}

export function sortTraceItems(items: AgentTraceItem[]): AgentTraceItem[] {
  return [...items].sort((a, b) => {
    const left = a.timestamp || "";
    const right = b.timestamp || "";
    if (left !== right) return left.localeCompare(right);
    const rank = (TYPE_RANK[a.type] ?? 99) - (TYPE_RANK[b.type] ?? 99);
    if (rank !== 0) return rank;
    return a.source_event_id.localeCompare(b.source_event_id);
  });
}

export function mergeTraceTimeline(
  persisted: AgentTraceItem[],
  live: AgentTraceItem[],
): AgentTraceItem[] {
  const bySource = new Set(persisted.map(sourceKey));
  const bySem = new Set(persisted.map(semanticKey));
  const extra: AgentTraceItem[] = [];
  const liveSeen = new Set<string>();
  for (const item of live) {
    const key = sourceKey(item);
    if (bySource.has(key) || liveSeen.has(key)) continue;
    if (bySem.has(semanticKey(item))) continue;
    liveSeen.add(key);
    extra.push(item);
  }
  return sortTraceItems([...persisted, ...extra]);
}

export function summarizeTimeline(items: AgentTraceItem[]): AgentTraceSummary {
  let memoryCount = 0;
  let evidenceCount = 0;
  let sent = 0;
  let received = 0;
  let conversation = 0;
  let proposals = 0;
  let critiques = 0;
  let modelCalls = 0;
  for (const item of items) {
    if (item.type === "memory_retrieval") {
      const n = item.metadata.memory_count;
      memoryCount += typeof n === "number" ? n : 0;
    }
    if (item.type === "context_pack") {
      const n = item.metadata.context_chunk_count;
      evidenceCount += typeof n === "number" ? n : 0;
    }
    if (item.type === "communication_sent") sent += 1;
    if (item.type === "communication_received") received += 1;
    if (item.type === "conversation") conversation += 1;
    if (item.type === "proposal") proposals += 1;
    if (item.type === "critique") critiques += 1;
    if (item.type === "model_call") modelCalls += 1;
  }
  return {
    event_count: items.length,
    memory_count: memoryCount,
    evidence_count: evidenceCount,
    communications_sent: sent,
    communications_received: received,
    conversation_turns: conversation,
    proposals,
    critiques,
    model_calls: modelCalls,
  };
}

function item(
  event: ObservatoryEvent,
  type: string,
  category: string,
  title: string,
  description: string,
  extra: Record<string, unknown> = {},
): AgentTraceItem {
  return {
    timestamp: event.timestamp,
    type,
    category,
    stage: event.agentStage,
    title,
    description,
    source_event_id: event.id,
    source_kind: "sse",
    metadata: extra,
  };
}

export function observatoryToTraceItem(
  event: ObservatoryEvent,
  agentId: string,
): AgentTraceItem | null {
  const ae = event.agentEvent;
  if (ae === "communication") {
    const sender = event.agentId;
    const receiver = typeof event.payload.receiver === "string" ? event.payload.receiver : "";
    if (sender === agentId) {
      return item(
        event,
        "communication_sent",
        "communication",
        "Communication sent",
        `Sent ${String(event.payload.message_type || "message")} to ${receiver || "unknown"}.`,
        {
          direction: "sent",
          sender_agent_id: sender,
          receiver,
          message_type: event.payload.message_type,
        },
      );
    }
    if (receiver === agentId) {
      return item(
        event,
        "communication_received",
        "communication",
        "Communication received",
        `Received ${String(event.payload.message_type || "message")} from ${sender || "unknown"}.`,
        {
          direction: "received",
          sender_agent_id: sender,
          receiver,
          message_type: event.payload.message_type,
        },
      );
    }
    return null;
  }
  if (event.agentId !== agentId) return null;
  if (ae === "agent_started") {
    const stage = event.agentStage;
    const description =
      stage === "meeting"
        ? "Meeting turn started."
        : stage === "explore"
          ? "Explore stage started."
          : "Agent execution started.";
    return item(event, "agent_started", "agent", "Agent started", description);
  }
  if (ae === "agent_completed") {
    const stage = event.agentStage;
    const description =
      stage === "meeting"
        ? "Meeting turn completed."
        : stage === "explore"
          ? "Explore stage completed successfully."
          : "Agent execution completed.";
    return item(event, "agent_completed", "agent", "Agent completed", description);
  }
  if (ae === "agent_failed") {
    return item(event, "agent_failed", "agent", "Agent failed", "Agent execution failed.");
  }
  if (ae === "memory_retrieval") {
    const count = typeof event.payload.memory_count === "number" ? event.payload.memory_count : 0;
    return item(
      event,
      "memory_retrieval",
      "memory",
      "Memory retrieved",
      count ? `${count} relevant memories loaded from prior runs.` : "Memory retrieval recorded.",
      {
        memory_count: count,
        memory_ids: event.payload.memory_ids ?? [],
        memory_types: event.payload.memory_types ?? [],
        memory_scopes: event.payload.memory_scopes ?? [],
        source_types: event.payload.source_types ?? [],
        note: "Memory is prior agent context, not trusted evidence.",
      },
    );
  }
  if (ae === "conversation") {
    const round = event.payload.round;
    return item(
      event,
      "conversation",
      "conversation",
      "Conversation",
      round != null && round !== ""
        ? `Agent participated in meeting round ${String(round)}.`
        : "Agent spoke in the meeting.",
      { round, speaker_id: event.payload.speaker_id || agentId },
    );
  }
  if (ae === "execution") {
    const status = String(event.payload.status || "unknown");
    return item(event, "execution", "execution", "Execution", `Execution ${status}.`, {
      status,
      duration_ms: event.payload.duration_ms,
    });
  }
  return null;
}
