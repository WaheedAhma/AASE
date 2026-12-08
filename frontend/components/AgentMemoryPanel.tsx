"use client";

import { useEffect, useMemo, useState } from "react";
import { api, type AgentActivityEvent, type AgentMemoryItem, type AgentMemoryResponse } from "@/lib/api";

const TYPE_LABEL: Record<string, string> = {
  finding: "Finding",
  fact: "Fact",
  insight: "Insight",
  decision: "Decision",
  context: "Context",
  observation: "Observation",
  exploration: "Exploration event",
  conversation: "Conversation",
  evidence: "Evidence",
  user_input: "User input",
};

function formatWhen(value: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

function sourceLabel(item: AgentMemoryItem): string {
  const kind = item.source_type ? TYPE_LABEL[item.source_type] || item.source_type : "Unknown";
  return item.source_id ? `${kind}` : kind;
}

export function AgentMemoryPanel({
  runId,
  agentId,
  usedInRun = [],
  loadMemory = api.getAgentMemory,
}: {
  runId: string;
  agentId: string;
  usedInRun?: AgentActivityEvent[];
  loadMemory?: typeof api.getAgentMemory;
}) {
  const [data, setData] = useState<AgentMemoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [projectWide, setProjectWide] = useState(false);

  const load = () => {
    setLoading(true);
    setError(null);
    void loadMemory(runId, agentId, {
      project_wide: projectWide || undefined,
    })
      .then((row) => {
        setData(row);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Unable to load memory.");
        setData(null);
        setLoading(false);
      });
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, agentId, projectWide, loadMemory]);

  const presentTypes = useMemo(() => {
    const types = new Set((data?.memories ?? []).map((row) => row.memory_type));
    return ["all", ...["finding", "insight", "decision", "fact", "observation", "context"].filter((t) => types.has(t))];
  }, [data]);

  const visible = useMemo(() => {
    const rows = data?.memories ?? [];
    if (typeFilter === "all") return rows;
    return rows.filter((row) => row.memory_type === typeFilter);
  }, [data, typeFilter]);

  return (
    <section className="space-y-4" data-testid="agent-memory">
      <h3 className="font-serif text-xl text-paper">Memory</h3>
      <dl className="grid gap-3 text-sm sm:grid-cols-2" data-testid="memory-usage">
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Stored memories</dt>
          <dd className="mt-1 text-paper" data-testid="memory-stored-count">
            {data ? data.memory_count : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Used in this run</dt>
          <dd className="mt-1 text-paper" data-testid="memory-used-count">
            {usedInRun.reduce((sum, event) => {
              const raw = event.payload.memory_count;
              return sum + (typeof raw === "number" ? raw : 0);
            }, 0)}
          </dd>
        </div>
      </dl>
      {usedInRun.length === 0 ? (
        <p className="text-sm text-paper/55" data-testid="memory-used-empty">
          No memories were retrieved for this run.
        </p>
      ) : (
        <ul className="text-sm text-paper/70" data-testid="memory-used-list">
          {usedInRun.map((event) => (
            <li key={event.event_id}>
              {event.message ?? "Memory retrieval"}
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-paper/60">
        Persistent memory is not activity history and not MessageBus communication.
      </p>
      <div className="flex flex-wrap gap-2">
        {presentTypes.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setTypeFilter(item)}
            className={`rounded-full border px-3 py-1 text-xs ${
              typeFilter === item
                ? "border-brass-500/50 bg-ink-800 text-paper"
                : "border-white/15 text-paper/70"
            }`}
          >
            {item === "all" ? "All" : TYPE_LABEL[item] || item}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setProjectWide(false)}
          className={`rounded-full border px-3 py-1 text-xs ${
            !projectWide ? "border-brass-500/50 bg-ink-800 text-paper" : "border-white/15 text-paper/70"
          }`}
        >
          Current run
        </button>
        <button
          type="button"
          onClick={() => setProjectWide(true)}
          className={`rounded-full border px-3 py-1 text-xs ${
            projectWide ? "border-brass-500/50 bg-ink-800 text-paper" : "border-white/15 text-paper/70"
          }`}
        >
          All project memory
        </button>
      </div>
      {loading ? (
        <p className="text-sm text-paper/55" data-testid="memory-loading">
          Loading memory...
        </p>
      ) : null}
      {error ? (
        <div className="space-y-2" data-testid="memory-error">
          <p className="text-sm text-clay">Unable to load memory.</p>
          <button
            type="button"
            onClick={() => load()}
            className="rounded-full border border-white/15 px-3 py-1 text-xs text-paper/80"
          >
            Retry
          </button>
        </div>
      ) : null}
      {!loading && !error && data && data.memory_count === 0 ? (
        <p className="text-sm text-paper/55" data-testid="memory-empty">
          No persistent memory yet. This agent has not stored any durable memory for this project.
        </p>
      ) : null}
      {!loading && !error && data ? (
        <div className="space-y-3">
          {visible.map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-white/10 bg-ink-900/50 p-4"
              data-testid="memory-card"
            >
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">
                {TYPE_LABEL[item.memory_type] || item.memory_type}
              </p>
              <p className="mt-2 text-sm text-paper/85">{item.content}</p>
              <dl className="mt-3 grid gap-1 text-xs text-paper/55 sm:grid-cols-2">
                <div>
                  <dt className="uppercase tracking-[0.12em] text-brass-400">Source</dt>
                  <dd>{sourceLabel(item)}</dd>
                </div>
                <div>
                  <dt className="uppercase tracking-[0.12em] text-brass-400">Scope</dt>
                  <dd className="capitalize">{item.memory_scope}</dd>
                </div>
                <div>
                  <dt className="uppercase tracking-[0.12em] text-brass-400">Run</dt>
                  <dd className="truncate">{item.run_id ?? "—"}</dd>
                </div>
                <div>
                  <dt className="uppercase tracking-[0.12em] text-brass-400">Created</dt>
                  <dd>{formatWhen(item.created_at)}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      ) : null}
      <aside className="rounded-xl border border-white/10 bg-ink-900/40 p-4 text-sm text-paper/70">
        <p className="text-xs uppercase tracking-[0.14em] text-brass-400">How agent memory works</p>
        <p className="mt-3">
          Persistent memory contains selected information explicitly stored from real agent activity.
          It survives beyond the current process/run and is traceable to its source when available.
        </p>
        <p className="mt-2 text-paper/55">Memory is not the same as activity history.</p>
      </aside>
    </section>
  );
}
