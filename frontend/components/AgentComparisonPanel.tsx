"use client";

import { useEffect, useMemo, useState } from "react";
import { api, type AgentComparisonCard, type AgentComparisonResponse } from "@/lib/api";

const SORT_OPTIONS = [
  ["agent_id", "Agent ID"],
  ["activity_count", "Activity"],
  ["communications_sent", "Communications sent"],
  ["communications_received", "Communications received"],
  ["execution_duration", "Execution duration"],
  ["model_calls", "Model calls"],
  ["memory_used", "Memory used"],
  ["contribution_units", "Contribution units"],
  ["evidence_ref_count", "Evidence refs"],
  ["proposal_count", "Proposals"],
  ["critique_count", "Critiques"],
] as const;

function metric(value: number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "Not available for this run.";
  if (typeof value === "boolean") return value ? "Linked" : "Not linked";
  return String(value);
}

function sortValue(row: AgentComparisonCard, field: string): number | string | null {
  switch (field) {
    case "activity_count":
      return row.activity.activity_count;
    case "communications_sent":
      return row.communications.sent;
    case "communications_received":
      return row.communications.received;
    case "execution_duration":
      return row.execution?.duration_ms ?? null;
    case "model_calls":
      return row.model.calls;
    case "memory_used":
      return row.memory.used_in_run;
    case "contribution_units":
      return row.contribution.units;
    case "evidence_ref_count":
      return row.impact.evidence_ref_count;
    case "proposal_count":
      return row.activity.proposal_count;
    case "critique_count":
      return row.activity.critique_count;
    default:
      return row.agent_id;
  }
}

function compareRows(a: AgentComparisonCard, b: AgentComparisonCard, field: string, desc: boolean): number {
  const left = sortValue(a, field);
  const right = sortValue(b, field);
  if (left === null && right === null) return a.agent_id.localeCompare(b.agent_id);
  if (left === null) return 1;
  if (right === null) return -1;
  const cmp = typeof left === "string" || typeof right === "string"
    ? String(left).localeCompare(String(right))
    : Number(left) - Number(right);
  const ordered = desc ? -cmp : cmp;
  return ordered !== 0 ? ordered : a.agent_id.localeCompare(b.agent_id);
}

function executionLabel(row: AgentComparisonCard): string {
  if (!row.execution) return "Not available for this run.";
  if (row.execution.duration_ms === null || row.execution.duration_ms === undefined) {
    return metric(row.execution.count);
  }
  return String(row.execution.duration_ms);
}

function contributionLabel(row: AgentComparisonCard): string {
  const units = `${row.contribution.units} units`;
  if (row.contribution.percentage === null || row.contribution.percentage === undefined) {
    return units;
  }
  return `${units} (${row.contribution.percentage}%)`;
}

export function AgentComparisonPanel({
  pack,
  error,
  loading,
  runId,
  runState,
  liveTick,
  initialAgent = "all",
  loadComparison = api.getAgentComparison,
}: {
  pack: AgentComparisonResponse | null;
  error?: string | null;
  loading?: boolean;
  runId?: string;
  runState?: string;
  liveTick?: number;
  initialAgent?: string;
  loadComparison?: typeof api.getAgentComparison;
}) {
  const [livePack, setLivePack] = useState<AgentComparisonResponse | null>(pack);
  const [liveError, setLiveError] = useState<string | null>(error ?? null);
  const [liveLoading, setLiveLoading] = useState(Boolean(loading));
  const [agentFilter, setAgentFilter] = useState(initialAgent);
  const [sortBy, setSortBy] = useState("agent_id");
  const [order, setOrder] = useState<"asc" | "desc">("asc");

  useEffect(() => {
    setLivePack(pack);
    setLiveError(error ?? null);
    setLiveLoading(Boolean(loading));
  }, [pack, error, loading]);

  useEffect(() => {
    setAgentFilter(initialAgent);
  }, [initialAgent]);

  useEffect(() => {
    if (!runId) return;
    void loadComparison(runId, { sort_by: sortBy, order })
      .then((row) => {
        setLivePack(row);
        setLiveError(null);
        setLiveLoading(false);
      })
      .catch(() => {
        setLiveError((current) => current ?? "Unable to load comparison.");
        setLiveLoading(false);
      });
  }, [runId, runState, liveTick, sortBy, order, loadComparison]);

  const resolved = livePack ?? pack;
  const rows = useMemo(() => {
    const list = [...(resolved?.agents ?? [])];
    list.sort((a, b) => compareRows(a, b, sortBy, order === "desc"));
    if (agentFilter !== "all") {
      return list.filter((row) => row.agent_id === agentFilter);
    }
    return list;
  }, [resolved, agentFilter, sortBy, order]);

  if (liveLoading) {
    return (
      <p className="text-sm text-paper/55" data-testid="comparison-loading">
        Loading comparison…
      </p>
    );
  }
  if (liveError) {
    return (
      <p className="text-sm text-clay" data-testid="comparison-error">
        {liveError}
      </p>
    );
  }
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="comparison-empty">
        No comparison data for this run.
      </p>
    );
  }
  if (resolved.agents.length === 0) {
    return (
      <p className="text-sm text-paper/55" data-testid="comparison-empty">
        No agents found for this run.
      </p>
    );
  }

  const focused = agentFilter !== "all" ? rows[0] : null;
  const summary = resolved.summary;

  return (
    <section className="space-y-6" data-testid="agent-comparison">
      <div>
        <h3 className="font-serif text-xl text-paper">Comparison</h3>
        {resolved.terminal ? (
          <p className="mt-1 text-sm text-sage" data-testid="comparison-complete">
            Run completed
          </p>
        ) : (
          <p className="mt-1 text-sm text-brass-400" data-testid="comparison-live">
            ● Live
          </p>
        )}
      </div>

      <aside
        className="rounded-xl border border-white/10 bg-ink-900/40 p-4 text-sm text-paper/70"
        data-testid="comparison-explanation"
      >
        These metrics describe observable participation and recorded relationships. They do not
        measure intelligence, reasoning quality, or agent value.
      </aside>
      <p className="text-xs text-paper/45">
        Observable metrics from recorded activity. Available data is shown as persisted; missing
        values stay unavailable and are never treated as zero.
      </p>

      <div className="flex flex-wrap gap-3 text-sm" data-testid="comparison-controls">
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
          <span className="text-paper/50">Sort by</span>
          <select
            aria-label="Sort by"
            className="rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value)}
          >
            {SORT_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="text-paper/50">Order</span>
          <select
            aria-label="Sort order"
            className="rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            value={order}
            onChange={(event) => setOrder(event.target.value as "asc" | "desc")}
          >
            <option value="asc">Ascending</option>
            <option value="desc">Descending</option>
          </select>
        </label>
      </div>

      {focused ? (
        <section className="rounded-xl border border-white/10 p-4" data-testid="comparison-focus">
          <h4 className="font-serif text-lg text-paper">{focused.agent_id}</h4>
          <p className="text-xs text-paper/50">{focused.role ?? "role unlisted"}</p>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-paper/50">Activity</dt>
              <dd>
                {focused.activity.activity_count}
                <span className="text-paper/45"> · Run total: {summary.total_activity_events}</span>
              </dd>
            </div>
            <div>
              <dt className="text-paper/50">Communications sent</dt>
              <dd>
                {focused.communications.sent}
                <span className="text-paper/45"> · Run total: {summary.total_communications}</span>
              </dd>
            </div>
            <div>
              <dt className="text-paper/50">Memory used</dt>
              <dd>
                {focused.memory.used_in_run}
                <span className="text-paper/45"> · Run total: {summary.total_memory_used}</span>
              </dd>
            </div>
            <div>
              <dt className="text-paper/50">Contribution</dt>
              <dd>
                {focused.contribution.units} units
                {focused.contribution.percentage === null || focused.contribution.percentage === undefined
                  ? " · Percentage: Not available for this run."
                  : ` · Percentage: ${focused.contribution.percentage}%`}
              </dd>
            </div>
          </dl>
        </section>
      ) : null}

      <div className="hidden overflow-x-auto sm:block" data-testid="comparison-table">
        <table className="mt-1 w-full min-w-[64rem] text-sm">
          <thead>
            <tr className="text-left text-xs text-paper/45">
              <th className="font-normal">Agent</th>
              <th className="font-normal">Role</th>
              <th className="font-normal text-right">Activity</th>
              <th className="font-normal text-right">Sent</th>
              <th className="font-normal text-right">Received</th>
              <th className="font-normal text-right">Execution</th>
              <th className="font-normal text-right">Model Calls</th>
              <th className="font-normal text-right">Memory Used</th>
              <th className="font-normal">Contribution</th>
              <th className="font-normal text-right">Evidence</th>
              <th className="font-normal text-right">Proposals</th>
              <th className="font-normal text-right">Critiques</th>
              <th className="font-normal">Decision Link</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.agent_id} data-testid={`comparison-row-${row.agent_id}`}>
                <td className="py-1">{row.agent_id}</td>
                <td className="py-1">{row.role ?? "—"}</td>
                <td className="py-1 text-right">{row.activity.activity_count}</td>
                <td className="py-1 text-right">{row.communications.sent}</td>
                <td className="py-1 text-right">{row.communications.received}</td>
                <td className="py-1 text-right">{executionLabel(row)}</td>
                <td className="py-1 text-right">{row.model.calls}</td>
                <td className="py-1 text-right">{row.memory.used_in_run}</td>
                <td className="py-1">{contributionLabel(row)}</td>
                <td className="py-1 text-right">{metric(row.impact.evidence_ref_count)}</td>
                <td className="py-1 text-right">{row.activity.proposal_count}</td>
                <td className="py-1 text-right">{row.activity.critique_count}</td>
                <td className="py-1">{metric(row.impact.decision_influence)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-3 sm:hidden" data-testid="comparison-cards">
        {rows.map((row) => (
          <article
            key={row.agent_id}
            className="rounded-xl border border-white/10 p-4 text-sm"
            data-testid={`comparison-card-${row.agent_id}`}
          >
            <p className="font-medium text-paper">{row.agent_id}</p>
            <p className="text-xs text-paper/50">{row.role ?? "—"}</p>
            <dl className="mt-3 grid grid-cols-2 gap-2">
              <div>
                <dt className="text-paper/45">Activity</dt>
                <dd>{row.activity.activity_count}</dd>
              </div>
              <div>
                <dt className="text-paper/45">Sent</dt>
                <dd>{row.communications.sent}</dd>
              </div>
              <div>
                <dt className="text-paper/45">Received</dt>
                <dd>{row.communications.received}</dd>
              </div>
              <div>
                <dt className="text-paper/45">Execution</dt>
                <dd>{executionLabel(row)}</dd>
              </div>
              <div>
                <dt className="text-paper/45">Model Calls</dt>
                <dd>{row.model.calls}</dd>
              </div>
              <div>
                <dt className="text-paper/45">Memory Used</dt>
                <dd>{row.memory.used_in_run}</dd>
              </div>
              <div>
                <dt className="text-paper/45">Contribution</dt>
                <dd>{contributionLabel(row)}</dd>
              </div>
              <div>
                <dt className="text-paper/45">Evidence</dt>
                <dd>{metric(row.impact.evidence_ref_count)}</dd>
              </div>
              <div>
                <dt className="text-paper/45">Proposals</dt>
                <dd>{row.activity.proposal_count}</dd>
              </div>
              <div>
                <dt className="text-paper/45">Critiques</dt>
                <dd>{row.activity.critique_count}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-paper/45">Decision Link</dt>
                <dd>{metric(row.impact.decision_influence)}</dd>
              </div>
            </dl>
          </article>
        ))}
      </div>
    </section>
  );
}
