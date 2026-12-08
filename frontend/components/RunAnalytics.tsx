"use client";

import { useEffect, useMemo, useState } from "react";
import { api, type RunAnalyticsResponse, type RunAnalyticsTimelineItem } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";

const STAGE_LABEL: Record<string, string> = {
  explore: "Explore",
  meeting: "Meeting",
  decision: "Decision",
  synthesis: "Synthesis",
};

const TYPE_OPTIONS = [
  ["all", "All"],
  ["agent", "Agent"],
  ["memory", "Memory"],
  ["communication", "Communication"],
  ["conversation", "Conversation"],
  ["proposal", "Proposal"],
  ["critique", "Critique"],
  ["execution", "Execution"],
  ["model", "Model"],
  ["system", "System"],
] as const;

function metric(value: number | null | undefined): string {
  if (value === null || value === undefined) return "Not available for this run.";
  return String(value);
}

function clock(value: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString();
}

function searchable(item: RunAnalyticsTimelineItem): string {
  return [
    item.title,
    item.type,
    item.stage,
    item.agent_id,
    item.role,
    item.status,
    item.receiver_agent_id,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function stageStatus(
  occurred: boolean,
  terminal: boolean,
  isCurrent: boolean,
): "Completed" | "Active" | "Not recorded" {
  if (!occurred) return "Not recorded";
  if (!terminal && isCurrent) return "Active";
  return "Completed";
}

export function RunAnalytics({
  data,
  error,
  loading,
  runId,
  runState,
  liveTick,
  connection,
  loadAnalytics = api.getRunAnalytics,
}: {
  data: RunAnalyticsResponse | null;
  error?: string | null;
  loading?: boolean;
  runId?: string;
  runState?: string;
  liveTick?: number;
  connection?: ConnectionStatus;
  loadAnalytics?: typeof api.getRunAnalytics;
}) {
  const [live, setLive] = useState<RunAnalyticsResponse | null>(data);
  const [liveError, setLiveError] = useState<string | null>(error ?? null);
  const [liveLoading, setLiveLoading] = useState(Boolean(loading));
  const [stageFilter, setStageFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [agentFilter, setAgentFilter] = useState("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    setLive(data);
    setLiveError(error ?? null);
    setLiveLoading(Boolean(loading));
  }, [data, error, loading]);

  useEffect(() => {
    if (!runId) return;
    void loadAnalytics(runId)
      .then((row) => {
        setLive(row);
        setLiveError(null);
        setLiveLoading(false);
      })
      .catch(() => {
        setLiveError((current) => current ?? "Unable to load analytics.");
        setLiveLoading(false);
      });
  }, [runId, runState, liveTick, loadAnalytics]);

  const resolved = live ?? data;
  const terminal = resolved?.terminal ?? false;
  const latestOccurred = [...(resolved?.stages ?? [])].reverse().find((row) => row.occurred)?.stage;

  const timeline = useMemo(() => {
    const seen = new Set<string>();
    const rows: RunAnalyticsTimelineItem[] = [];
    for (const item of resolved?.timeline ?? []) {
      if (seen.has(item.event_id)) continue;
      seen.add(item.event_id);
      rows.push(item);
    }
    rows.sort((a, b) => {
      const left = `${a.timestamp ?? ""}\0${a.type}\0${a.event_id}`;
      const right = `${b.timestamp ?? ""}\0${b.type}\0${b.event_id}`;
      return left.localeCompare(right);
    });
    const needle = query.trim().toLowerCase();
    return rows.filter((item) => {
      if (stageFilter !== "all" && item.stage !== stageFilter) return false;
      if (typeFilter !== "all" && item.filter_type !== typeFilter) return false;
      if (agentFilter !== "all" && item.agent_id !== agentFilter) return false;
      if (needle && !searchable(item).includes(needle)) return false;
      return true;
    });
  }, [resolved, stageFilter, typeFilter, agentFilter, query]);

  if (liveLoading) {
    return (
      <p className="text-sm text-paper/55" data-testid="analytics-loading">
        Loading analytics…
      </p>
    );
  }
  if (liveError) {
    return (
      <p className="text-sm text-clay" data-testid="analytics-error">
        {liveError}
      </p>
    );
  }
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="analytics-empty">
        No analytics data for this run.
      </p>
    );
  }

  const overview = resolved.overview;

  return (
    <section className="space-y-8" data-testid="run-analytics">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl text-paper">Observable metrics</h2>
          <p className="mt-1 text-sm text-paper/60">
            Recorded activity and persisted relationships. These figures do not measure intelligence
            or reasoning quality.
          </p>
        </div>
        {terminal ? (
          <p className="text-sm text-sage" data-testid="analytics-complete">
            Run completed
          </p>
        ) : (
          <p className="text-sm text-brass-400" data-testid="analytics-live">
            ● Live
          </p>
        )}
      </div>

      {connection === "interrupted" ? (
        <p className="text-sm text-clay" data-testid="analytics-connection">
          Live connection interrupted. Reconnecting…
        </p>
      ) : null}
      {connection === "restored" && !terminal ? (
        <p className="text-sm text-sage" data-testid="analytics-connection">
          Live connection restored.
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="analytics-overview">
        {[
          ["Agents", overview.agent_count],
          ["Activity", `${overview.activity_events} events`],
          ["Communications", overview.communications],
          ["Memory Used", overview.memory_used],
          ["Model Calls", overview.model_calls],
          ["Execution", metric(overview.execution_count)],
          ["Evidence", `${overview.evidence_ref_count} refs`],
          ["Candidates", overview.candidate_count],
        ].map(([label, value]) => (
          <article key={String(label)} className="rounded-xl border border-white/10 bg-ink-900/40 p-4">
            <p className="text-xs uppercase tracking-[0.14em] text-brass-400">{label}</p>
            <p className="mt-2 font-serif text-2xl text-paper">{value}</p>
          </article>
        ))}
      </div>

      <section data-testid="analytics-stages">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Stages</h3>
        <ol className="mt-3 flex flex-wrap gap-2">
          {resolved.stages.map((row, index) => {
            const status = stageStatus(row.occurred, terminal, row.stage === latestOccurred);
            return (
              <li
                key={row.stage}
                className="rounded-full border border-white/15 px-3 py-1 text-sm"
                data-testid={`analytics-stage-${row.stage}`}
              >
                {STAGE_LABEL[row.stage] ?? row.stage}
                {index < resolved.stages.length - 1 ? " →" : ""}
                <span className="ml-2 text-xs text-paper/50">{status}</span>
              </li>
            );
          })}
        </ol>
      </section>

      <section data-testid="analytics-decision">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Decision</h3>
        {resolved.decision.unavailable || !resolved.decision.recommendation ? (
          <p className="mt-2 text-sm text-paper/55">Decision outcome not available for this run.</p>
        ) : (
          <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-paper/50">Recommendation</dt>
              <dd>{resolved.decision.recommendation}</dd>
            </div>
            <div>
              <dt className="text-paper/50">Candidates</dt>
              <dd>{resolved.decision.candidate_count}</dd>
            </div>
            <div>
              <dt className="text-paper/50">Selected</dt>
              <dd>{metric(resolved.decision.selected_candidate_count)}</dd>
            </div>
          </dl>
        )}
      </section>

      <div className="flex flex-wrap gap-3 text-sm" data-testid="analytics-filters">
        <label className="flex items-center gap-2">
          <span className="text-paper/50">Stage</span>
          <select
            aria-label="Filter stage"
            className="rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            value={stageFilter}
            onChange={(event) => setStageFilter(event.target.value)}
          >
            <option value="all">All</option>
            {Object.entries(STAGE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="text-paper/50">Type</span>
          <select
            aria-label="Filter type"
            className="rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
          >
            {TYPE_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="text-paper/50">Agent</span>
          <select
            aria-label="Filter agent"
            className="rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            value={agentFilter}
            onChange={(event) => setAgentFilter(event.target.value)}
          >
            <option value="all">All agents</option>
            {resolved.agents.map((row) => (
              <option key={row.agent_id} value={row.agent_id}>
                {row.agent_id}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="text-paper/50">Search</span>
          <input
            aria-label="Search timeline"
            className="rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>

      <section data-testid="analytics-timeline">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Unified timeline</h3>
        {timeline.length === 0 ? (
          <p className="mt-2 text-sm text-paper/55" data-testid="analytics-timeline-empty">
            No recorded timeline events for this run.
          </p>
        ) : (
          <ol className="mt-3 space-y-2">
            {timeline.map((item) => (
              <li
                key={item.event_id}
                className="rounded-xl border border-white/10 p-3 text-sm"
                data-testid="analytics-timeline-item"
              >
                <p>
                  <span className="text-paper/45">{clock(item.timestamp)}</span>{" "}
                  <span className="text-xs uppercase tracking-[0.12em] text-brass-400">
                    {item.stage ?? "unscoped"}
                  </span>{" "}
                  {item.title}
                  {item.agent_id ? ` · ${item.agent_id}` : ""}
                  {item.receiver_agent_id ? ` → ${item.receiver_agent_id}` : ""}
                </p>
                {item.status ? <p className="mt-1 text-xs text-paper/45">Status: {item.status}</p> : null}
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs text-sage">View event details</summary>
                  <dl className="mt-2 grid gap-1 text-xs text-paper/60">
                    <div>
                      <dt className="text-brass-400">Type</dt>
                      <dd>{item.type}</dd>
                    </div>
                    <div>
                      <dt className="text-brass-400">Source</dt>
                      <dd>{item.source}</dd>
                    </div>
                    <div>
                      <dt className="text-brass-400">Event ID</dt>
                      <dd>{item.event_id}</dd>
                    </div>
                  </dl>
                </details>
              </li>
            ))}
          </ol>
        )}
      </section>
    </section>
  );
}
