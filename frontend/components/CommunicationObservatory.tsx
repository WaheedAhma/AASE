"use client";

import { useMemo, useState } from "react";
import type { CommunicationItem, CommunicationsResponse } from "@/lib/api";

const TYPE_FILTERS = ["all", "proposal", "critique", "vote"] as const;

function formatTimestamp(value: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

function CommunicationCard({ item }: { item: CommunicationItem }) {
  const when = formatTimestamp(item.timestamp);
  return (
    <article className="rounded-xl border border-white/10 bg-ink-900/50 p-4" data-testid="comm-card">
      <p className="text-sm text-paper">
        {item.sender_agent_id ?? "—"} → {item.receiver ?? "—"}
      </p>
      {item.message_type ? (
        <p className="mt-1 text-xs uppercase tracking-[0.14em] text-brass-400">{item.message_type}</p>
      ) : null}
      {item.message ? <p className="mt-2 text-sm text-paper/85">{item.message}</p> : null}
      {when ? <p className="mt-2 text-xs text-paper/45">{when}</p> : null}
      <details className="mt-3">
        <summary className="cursor-pointer text-xs text-sage">View details</summary>
        <dl className="mt-3 space-y-2 text-xs text-paper/70">
          <div>
            <dt className="uppercase tracking-[0.12em] text-brass-400">Sender</dt>
            <dd>{item.sender_agent_id ?? "—"}</dd>
          </div>
          <div>
            <dt className="uppercase tracking-[0.12em] text-brass-400">Receiver</dt>
            <dd>{item.receiver ?? "—"}</dd>
          </div>
          <div>
            <dt className="uppercase tracking-[0.12em] text-brass-400">Type</dt>
            <dd>{item.message_type ?? "—"}</dd>
          </div>
          {when ? (
            <div>
              <dt className="uppercase tracking-[0.12em] text-brass-400">Timestamp</dt>
              <dd>{when}</dd>
            </div>
          ) : null}
          {item.trace_id ? (
            <div>
              <dt className="uppercase tracking-[0.12em] text-brass-400">Trace ID</dt>
              <dd>{item.trace_id}</dd>
            </div>
          ) : null}
        </dl>
        <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-md bg-black/40 p-3 text-[11px] text-paper/70">
          {JSON.stringify(item.payload, null, 2)}
        </pre>
      </details>
    </article>
  );
}

export function CommunicationObservatory({
  data,
  liveItems = [],
}: {
  data: CommunicationsResponse;
  liveItems?: CommunicationItem[];
}) {
  const [typeFilter, setTypeFilter] = useState<(typeof TYPE_FILTERS)[number]>("all");
  const [agentFilter, setAgentFilter] = useState<string>("all");

  const communications = useMemo(() => {
    const seen = new Set<string>();
    const out: CommunicationItem[] = [];
    for (const row of [...data.communications, ...liveItems]) {
      const key = row.event_id || `${row.sender_agent_id}:${row.receiver}:${row.message_id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(row);
    }
    return out;
  }, [data.communications, liveItems]);

  const agentIds = useMemo(() => {
    const ids = new Set<string>();
    for (const row of communications) {
      if (row.sender_agent_id) ids.add(row.sender_agent_id);
      if (row.receiver) ids.add(row.receiver);
    }
    return [...ids].sort();
  }, [communications]);

  const edges = useMemo(() => {
    const seen = new Set<string>();
    const out: { from: string; to: string }[] = [];
    for (const row of communications) {
      if (!row.sender_agent_id || !row.receiver) continue;
      const key = `${row.sender_agent_id}->${row.receiver}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ from: row.sender_agent_id, to: row.receiver });
    }
    return out;
  }, [communications]);

  const visible = communications.filter((row) => {
    if (typeFilter !== "all" && row.message_type !== typeFilter) return false;
    if (agentFilter === "all") return true;
    return row.sender_agent_id === agentFilter || row.receiver === agentFilter;
  });

  if (!communications.length) {
    return (
      <p className="text-sm text-paper/55" data-testid="comm-empty">
        No agent-to-agent communication recorded for this run.
      </p>
    );
  }

  return (
    <div className="space-y-8" data-testid="comm-observatory">
      <section>
        <h2 className="font-serif text-xl text-paper">Communication graph</h2>
        <p className="mt-1 text-xs text-paper/50">
          Edges are unique sender → receiver pairs from persisted MessageBus records only.
        </p>
        <ul className="mt-3 space-y-2" data-testid="comm-graph">
          {edges.map((edge) => (
            <li key={`${edge.from}-${edge.to}`}>
              <button
                type="button"
                className="text-left text-sm text-paper/80 hover:text-paper"
                onClick={() => setAgentFilter(edge.from)}
              >
                {edge.from} → {edge.to}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {TYPE_FILTERS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setTypeFilter(item)}
            className={`rounded-full border px-3 py-1 ${
              typeFilter === item ? "border-brass-500/50 text-paper" : "border-white/15 text-paper/60"
            }`}
          >
            {item === "all" ? "All" : item}
          </button>
        ))}
        <label className="flex items-center gap-2 text-paper/70">
          Agent
          <select
            value={agentFilter}
            onChange={(event) => setAgentFilter(event.target.value)}
            className="rounded-md border border-white/15 bg-ink-900 px-2 py-1 text-paper"
            data-testid="comm-agent-filter"
          >
            <option value="all">All agents</option>
            {agentIds.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
        {agentFilter !== "all" ? (
          <button
            type="button"
            onClick={() => setAgentFilter("all")}
            className="text-xs text-sage"
          >
            Show all
          </button>
        ) : null}
      </div>
      <section className="space-y-3" data-testid="comm-timeline">
        {visible.map((item) => (
          <CommunicationCard key={item.event_id} item={item} />
        ))}
      </section>
    </div>
  );
}
