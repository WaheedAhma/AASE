import type { AgentReplayItem, AgentReplaySummary, AgentTraceItem } from "@/lib/api";
import type { ObservatoryEvent } from "@/lib/observatory";
import { observatoryToTraceItem } from "@/lib/trace";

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

export function replayStatusFromTrace(item: AgentTraceItem): string | null {
  if (item.type === "agent_started") return "active";
  if (item.type === "agent_completed") return "completed";
  if (item.type === "agent_failed") return "failed";
  const status = item.metadata.status;
  return typeof status === "string" && status ? status : null;
}

export function traceItemToReplay(item: AgentTraceItem): AgentReplayItem {
  const metadata = { ...item.metadata };
  delete metadata.text;
  delete metadata.formatted;
  delete metadata.findings;
  delete metadata.chunks;
  delete metadata.content;
  return {
    event_id: item.source_event_id,
    timestamp: item.timestamp,
    type: item.type,
    stage: item.stage,
    title: item.title,
    message: item.description,
    status: replayStatusFromTrace(item),
    source: item.source_kind,
    category: item.category,
    metadata,
  };
}

export function observatoryToReplayItem(
  event: ObservatoryEvent,
  agentId: string,
): AgentReplayItem | null {
  const item = observatoryToTraceItem(event, agentId);
  return item ? traceItemToReplay(item) : null;
}

export function replayKey(item: AgentReplayItem): string {
  return `${item.source}:${item.event_id}:${item.type}`;
}

export function replaySemanticKey(item: AgentReplayItem): string {
  return `${item.type}|${item.timestamp ?? ""}|${item.stage ?? ""}`;
}

export function sortReplayItems(items: AgentReplayItem[], reverse = false): AgentReplayItem[] {
  const sorted = [...items].sort((a, b) => {
    const left = a.timestamp || "";
    const right = b.timestamp || "";
    if (left !== right) return left.localeCompare(right);
    const rank = (TYPE_RANK[a.type] ?? 99) - (TYPE_RANK[b.type] ?? 99);
    if (rank !== 0) return rank;
    return a.event_id.localeCompare(b.event_id);
  });
  return reverse ? sorted.reverse() : sorted;
}

export function mergeReplayTimeline(
  persisted: AgentReplayItem[],
  live: AgentReplayItem[],
): AgentReplayItem[] {
  const bySource = new Set(persisted.map(replayKey));
  const bySem = new Set(persisted.map(replaySemanticKey));
  const extra: AgentReplayItem[] = [];
  const liveSeen = new Set<string>();
  for (const item of live) {
    const key = replayKey(item);
    if (bySource.has(key) || liveSeen.has(key)) continue;
    if (bySem.has(replaySemanticKey(item))) continue;
    liveSeen.add(key);
    extra.push(item);
  }
  return sortReplayItems([...persisted, ...extra]);
}

export function summarizeReplay(items: AgentReplayItem[]): AgentReplaySummary {
  const stamps = items.map((item) => item.timestamp).filter((value): value is string => Boolean(value));
  return {
    total_events: items.length,
    first_event_at: stamps.length ? stamps.reduce((a, b) => (a < b ? a : b)) : null,
    last_event_at: stamps.length ? stamps.reduce((a, b) => (a > b ? a : b)) : null,
    exploration_events: items.filter((item) => item.type === "exploration").length,
    conversation_events: items.filter((item) => item.type === "conversation").length,
    communication_events: items.filter(
      (item) => item.type === "communication_sent" || item.type === "communication_received",
    ).length,
    memory_retrieval_events: items.filter((item) => item.type === "memory_retrieval").length,
    execution_events: items.filter((item) => item.type === "execution").length,
    model_calls: items.filter((item) => item.type === "model_call").length,
    proposal_events: items.filter((item) => item.type === "proposal").length,
    critique_events: items.filter((item) => item.type === "critique").length,
  };
}

export const REPLAY_CATEGORIES = [
  "all",
  "lifecycle",
  "memory",
  "communication",
  "conversation",
  "research",
  "decision",
  "execution",
  "model",
] as const;

export type ReplayCategory = (typeof REPLAY_CATEGORIES)[number];

export const CATEGORY_TYPES: Record<Exclude<ReplayCategory, "all">, readonly string[]> = {
  lifecycle: ["agent_started", "agent_completed", "agent_failed"],
  memory: ["memory_retrieval", "context_pack"],
  communication: ["communication_sent", "communication_received"],
  conversation: ["conversation"],
  research: ["exploration"],
  decision: ["proposal", "critique"],
  execution: ["execution"],
  model: ["model_call"],
};

const SAFE_DETAIL_KEYS = [
  "finding_count",
  "evidence_ref_count",
  "evidence_refs",
  "context_chunk_count",
  "context_source_count",
  "source_ids",
  "memory_count",
  "memory_ids",
  "memory_types",
  "memory_scopes",
  "source_types",
  "sender_agent_id",
  "receiver",
  "message_id",
  "message_type",
  "trace_id",
  "direction",
  "candidate_id",
  "candidate_ids",
  "family",
  "decision_influence_proven",
  "defect_count",
  "critic_id",
  "duration_ms",
  "kind",
  "tier",
  "model_alias",
  "input_tokens",
  "output_tokens",
  "latency_ms",
  "cost_usd",
  "fallback_from",
  "round",
  "speaker_id",
  "addressed_to",
  "this_agent_id",
] as const;

const BLOCKED_INSPECT = new Set([
  "prompt",
  "system_prompt",
  "chain_of_thought",
  "reasoning",
  "cot",
  "formatted",
  "findings",
  "chunks",
  "content",
  "text",
  "api_key",
  "authorization",
  "secret",
  "password",
  "hidden",
]);

export function categoryForReplayType(type: string): ReplayCategory | "other" {
  for (const [category, types] of Object.entries(CATEGORY_TYPES) as [
    Exclude<ReplayCategory, "all">,
    readonly string[],
  ][]) {
    if (types.includes(type)) return category;
  }
  return "other";
}

export function filterReplayItems(
  items: AgentReplayItem[],
  {
    eventType,
    stage,
    search,
    category,
  }: { eventType?: string; stage?: string; search?: string; category?: string },
): AgentReplayItem[] {
  const query = search?.trim().toLowerCase() ?? "";
  return items.filter((item) => {
    if (category && category !== "all") {
      const types = CATEGORY_TYPES[category as Exclude<ReplayCategory, "all">];
      if (!types || !types.includes(item.type)) return false;
    }
    if (eventType && eventType !== "all") {
      if (eventType === "communication") {
        if (item.type !== "communication_sent" && item.type !== "communication_received") return false;
      } else if (item.type !== eventType) {
        return false;
      }
    }
    if (stage && stage !== "all" && item.stage !== stage) return false;
    if (!query) return true;
    const hay = [item.title, item.message, item.type, item.stage, item.status, item.event_id]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(query);
  });
}

export function firstEventForStage(items: AgentReplayItem[], stage: string): AgentReplayItem | null {
  const chrono = sortReplayItems(items, false);
  for (const item of chrono) {
    if (item.stage === stage) return item;
    if (stage === "explore" && (item.type === "exploration" || item.type === "context_pack" || item.type === "memory_retrieval")) {
      return item;
    }
    if (stage === "meeting" && item.type === "conversation") return item;
    if (stage === "decision" && (item.type === "proposal" || item.type === "critique")) return item;
  }
  return null;
}

export function replayActivityCounts(items: AgentReplayItem[]) {
  return {
    total: items.length,
    explore: items.filter(
      (item) =>
        item.stage === "explore" ||
        item.type === "exploration" ||
        ((item.type === "agent_started" || item.type === "agent_completed") && item.stage === "explore"),
    ).length,
    meeting: items.filter((item) => item.stage === "meeting" || item.type === "conversation").length,
    decision: items.filter(
      (item) => item.stage === "decision" || item.type === "proposal" || item.type === "critique",
    ).length,
    memory: items.filter((item) => item.type === "memory_retrieval" || item.type === "context_pack").length,
    communication: items.filter(
      (item) => item.type === "communication_sent" || item.type === "communication_received",
    ).length,
    model: items.filter((item) => item.type === "model_call").length,
  };
}

export type SafeReplayDetail = { label: string; value: string };

export function safeReplayDetails(item: AgentReplayItem): SafeReplayDetail[] {
  const rows: SafeReplayDetail[] = [
    { label: "Stage", value: item.stage ?? "Not available" },
    { label: "Event", value: item.type },
  ];
  const meta = item.metadata;
  const add = (label: string, key: (typeof SAFE_DETAIL_KEYS)[number]) => {
    if (BLOCKED_INSPECT.has(key)) return;
    const value = meta[key];
    if (value === undefined || value === null || value === "") return;
    if (Array.isArray(value)) {
      if (!value.length) return;
      rows.push({ label, value: value.map(String).join(", ") });
      return;
    }
    rows.push({ label, value: String(value) });
  };
  add("Findings", "finding_count");
  add("Evidence references", "evidence_ref_count");
  add("Context sources", "context_source_count");
  add("Context chunks", "context_chunk_count");
  add("Memory retrieved", "memory_count");
  add("Memory IDs", "memory_ids");
  add("Memory types", "memory_types");
  add("Memory scopes", "memory_scopes");
  add("Source types", "source_types");
  add("Source IDs", "source_ids");
  add("Sender", "sender_agent_id");
  add("Receiver", "receiver");
  add("Message ID", "message_id");
  add("Message type", "message_type");
  add("Candidate ID", "candidate_id");
  add("Candidate IDs", "candidate_ids");
  add("Family", "family");
  add("Duration ms", "duration_ms");
  add("Execution kind", "kind");
  add("Model", "model_alias");
  add("Input tokens", "input_tokens");
  add("Output tokens", "output_tokens");
  add("Latency ms", "latency_ms");
  add("Cost", "cost_usd");
  add("Round", "round");
  add("Speaker", "speaker_id");
  return rows;
}

export function inspectableMetadata(meta: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of SAFE_DETAIL_KEYS) {
    if (BLOCKED_INSPECT.has(key)) continue;
    if (meta[key] === undefined) continue;
    out[key] = meta[key];
  }
  return out;
}
