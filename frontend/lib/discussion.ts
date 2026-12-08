import type { ObservatoryEvent } from "@/lib/observatory";
import type { DiscussionItem } from "@/lib/api";

export function discussionSourceKey(item: DiscussionItem): string {
  return item.event_id;
}

export function discussionSemanticKey(item: DiscussionItem): string {
  return `${item.type}|${item.sender_agent_id ?? ""}|${item.timestamp ?? ""}|${item.stage ?? ""}`;
}

export function sortDiscussion(items: DiscussionItem[]): DiscussionItem[] {
  return [...items].sort((a, b) => {
    const left = a.timestamp || a.event_id;
    const right = b.timestamp || b.event_id;
    if (left !== right) return left.localeCompare(right);
    return a.event_id.localeCompare(b.event_id);
  });
}

export function mergeDiscussionItems(
  persisted: DiscussionItem[],
  live: DiscussionItem[],
): DiscussionItem[] {
  const byId = new Set(persisted.map(discussionSourceKey));
  const bySem = new Set(persisted.map(discussionSemanticKey));
  const extra: DiscussionItem[] = [];
  const seenLive = new Set<string>();
  for (const item of live) {
    if (byId.has(item.event_id) || seenLive.has(item.event_id)) continue;
    if (bySem.has(discussionSemanticKey(item))) continue;
    seenLive.add(item.event_id);
    extra.push(item);
  }
  return sortDiscussion([...persisted, ...extra]);
}

export function observatoryToDiscussionItem(event: ObservatoryEvent): DiscussionItem | null {
  if (event.agentEvent === "communication") {
    const receiver = typeof event.payload.receiver === "string" ? event.payload.receiver : null;
    return {
      event_id: event.id,
      run_id: "",
      timestamp: event.timestamp,
      type: "communication",
      stage: "explore",
      sender_agent_id: event.agentId,
      sender_role: event.role,
      receiver_agent_id: receiver,
      receiver_role: null,
      message: null,
      round: null,
      related_event_id: null,
      addressed_to: null,
      message_type: typeof event.payload.message_type === "string" ? event.payload.message_type : null,
    };
  }
  if (event.agentEvent === "conversation") {
    const kind = event.payload.kind === "consensus" ? "consensus" : "conversation";
    return {
      event_id: event.id,
      run_id: "",
      timestamp: event.timestamp,
      type: kind,
      stage: "meeting",
      sender_agent_id: event.agentId,
      sender_role: event.role,
      receiver_agent_id: null,
      receiver_role: null,
      message: null,
      round: typeof event.payload.round === "number" || typeof event.payload.round === "string" ? event.payload.round : null,
      related_event_id: null,
      addressed_to: "all_agents",
      message_type: null,
    };
  }
  return null;
}

export function matchesDiscussionFilters(
  item: DiscussionItem,
  filters: { agent: string; type: string; stage: string; query: string },
): boolean {
  if (filters.agent !== "all") {
    if (item.sender_agent_id !== filters.agent && item.receiver_agent_id !== filters.agent) {
      return false;
    }
  }
  if (filters.type !== "all" && item.type !== filters.type) return false;
  if (filters.stage !== "all" && item.stage !== filters.stage) return false;
  const q = filters.query.trim().toLowerCase();
  if (q) {
    const hay = `${item.message ?? ""} ${item.sender_agent_id ?? ""} ${item.receiver_agent_id ?? ""}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}
