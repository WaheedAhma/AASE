"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  api,
  type HistoricalAgentResponse,
  type HistoricalAgentRun,
  type HistoricalProjectAgentsResponse,
} from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";

function metric(value: number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "Not available";
  if (typeof value === "boolean") return value ? "Linked" : "Not linked";
  return String(value);
}

function dateLabel(value: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

function Trend({
  label,
  points,
}: {
  label: string;
  points: { id: string; value: number | null }[];
}) {
  const numeric = points.map((point) => point.value).filter((value): value is number => value !== null);
  const max = numeric.length ? Math.max(...numeric, 1) : 1;
  return (
    <div data-testid={`history-trend-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
      <p className="text-xs uppercase tracking-[0.14em] text-brass-400">{label}</p>
      <p className="mt-1 text-[11px] text-paper/40">Higher is not better — counts only.</p>
      <ul className="mt-2 flex h-24 items-end gap-1">
        {points.map((point) => (
          <li key={point.id} className="flex h-full flex-1 flex-col justify-end">
            {point.value === null ? (
              <span className="block h-2 rounded-sm bg-white/10" title="Not available" />
            ) : (
              <span
                className="block rounded-sm bg-brass-500/70"
                style={{ height: `${Math.max(8, (point.value / max) * 100)}%` }}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HistoricalAgentPanel({
  projectId,
  roster,
  history,
  error,
  loading,
  connection,
  liveTick,
  onSelectAgent,
  onRetry,
  onSort,
  onPage,
  loadHistory,
}: {
  projectId: string;
  roster: HistoricalProjectAgentsResponse | null;
  history: HistoricalAgentResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  onSelectAgent: (agentId: string) => void;
  onRetry: () => void;
  onSort?: (sortBy: string, order: "asc" | "desc") => void;
  onPage?: (offset: number) => void;
  loadHistory?: typeof api.getProjectAgentHistory;
}) {
  const [liveHistory, setLiveHistory] = useState(history);
  const selected = history?.agent_id || "";

  useEffect(() => {
    setLiveHistory(history);
  }, [history]);

  useEffect(() => {
    if (!projectId || !selected || !loadHistory) return;
    void loadHistory(projectId, selected).then(setLiveHistory).catch(() => undefined);
  }, [projectId, selected, liveTick, loadHistory]);

  const resolved = liveHistory ?? history;
  const runs = useMemo(() => {
    const seen = new Set<string>();
    const out: HistoricalAgentRun[] = [];
    for (const row of resolved?.runs ?? []) {
      if (seen.has(row.run_id)) continue;
      seen.add(row.run_id);
      out.push(row);
    }
    return out;
  }, [resolved]);

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="history-loading">
        Loading historical agent data…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="history-error">
        <p className="text-sm text-clay">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-full border border-white/15 px-4 py-1 text-sm"
        >
          Retry
        </button>
      </div>
    );
  }

  const summary = resolved?.summary;
  const completed = summary?.completed_run_count ?? 0;

  return (
    <section className="space-y-8" data-testid="historical-agent">
      {connection === "interrupted" ? (
        <p className="text-sm text-clay">Live connection interrupted. Reconnecting…</p>
      ) : null}

      <label className="flex max-w-md items-center gap-2 text-sm">
        <span className="text-paper/50">Select agent</span>
        <select
          aria-label="Select agent"
          className="flex-1 rounded-md border border-white/15 bg-ink-900 px-2 py-1"
          value={selected}
          onChange={(event) => onSelectAgent(event.target.value)}
        >
          <option value="">Select an agent</option>
          {(roster?.agents ?? []).map((row) => (
            <option key={row.agent_id} value={row.agent_id}>
              {row.agent_id}
            </option>
          ))}
        </select>
      </label>

      {!selected ? (
        <p className="text-sm text-paper/55" data-testid="history-empty-select">
          Select an agent to view historical activity.
        </p>
      ) : null}

      {selected && resolved && runs.length === 0 ? (
        <p className="text-sm text-paper/55" data-testid="history-empty-runs">
          No historical runs found for this agent.
        </p>
      ) : null}

      {summary ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="history-summary">
            {[
              ["Runs", summary.run_count],
              ["Completed", summary.completed_run_count],
              ["Activity", summary.total_activity],
              ["Communications", summary.total_communications_sent + summary.total_communications_received],
              ["Memory Used", summary.total_memory_used],
              ["Model Calls", summary.total_model_calls],
              ["Evidence", metric(summary.total_evidence_refs)],
            ].map(([label, value]) => (
              <article key={String(label)} className="rounded-xl border border-white/10 p-4">
                <p className="text-xs uppercase tracking-[0.14em] text-brass-400">{label}</p>
                <p className="mt-2 font-serif text-2xl text-paper">{value}</p>
              </article>
            ))}
          </div>
          {completed === 0 && summary.run_count > 0 ? (
            <p className="text-sm text-paper/55" data-testid="history-incomplete">
              Historical data exists, but completed-run metrics are not yet available.
            </p>
          ) : null}

          <section className="grid gap-4 sm:grid-cols-2" data-testid="history-trends">
            <Trend label="Activity by Run" points={runs.map((row) => ({ id: row.run_id, value: row.activity.total }))} />
            <Trend label="Model Calls by Run" points={runs.map((row) => ({ id: row.run_id, value: row.model.calls }))} />
            <Trend
              label="Communications by Run"
              points={runs.map((row) => ({
                id: row.run_id,
                value: row.communications.sent + row.communications.received,
              }))}
            />
            <Trend label="Memory Used by Run" points={runs.map((row) => ({ id: row.run_id, value: row.memory.used }))} />
            <Trend
              label="Evidence References by Run"
              points={runs.map((row) => ({ id: row.run_id, value: row.evidence.evidence_ref_count }))}
            />
            <Trend
              label="Contribution % by Run"
              points={runs.map((row) => ({ id: row.run_id, value: row.contribution.percentage }))}
            />
          </section>

          <div className="flex flex-wrap gap-3 text-sm" data-testid="history-controls">
            <label className="flex items-center gap-2">
              <span className="text-paper/50">Sort by</span>
              <select
                aria-label="Sort history"
                className="rounded-md border border-white/15 bg-ink-900 px-2 py-1"
                value={resolved.sort_by}
                onChange={(event) => onSort?.(event.target.value, resolved.order as "asc" | "desc")}
              >
                <option value="started_at">Date</option>
                <option value="activity">Activity</option>
                <option value="model_calls">Model calls</option>
                <option value="communications">Communications</option>
                <option value="memory_used">Memory used</option>
              </select>
            </label>
            <button
              type="button"
              className="rounded-full border border-white/15 px-3 py-1"
              onClick={() => onSort?.(resolved.sort_by, resolved.order === "desc" ? "asc" : "desc")}
            >
              {resolved.order === "desc" ? "Descending" : "Ascending"}
            </button>
            <button
              type="button"
              className="rounded-full border border-white/15 px-3 py-1"
              disabled={resolved.offset <= 0}
              onClick={() => onPage?.(Math.max(0, resolved.offset - resolved.limit))}
            >
              Previous
            </button>
            <button
              type="button"
              className="rounded-full border border-white/15 px-3 py-1"
              disabled={resolved.offset + runs.length >= resolved.filtered_count}
              onClick={() => onPage?.(resolved.offset + resolved.limit)}
            >
              Next
            </button>
          </div>

          <div className="hidden overflow-x-auto sm:block" data-testid="history-table">
            <table className="w-full min-w-[56rem] text-sm">
              <thead>
                <tr className="text-left text-xs text-paper/45">
                  <th className="font-normal">Run</th>
                  <th className="font-normal">Date</th>
                  <th className="font-normal">Status</th>
                  <th className="font-normal">Role</th>
                  <th className="font-normal text-right">Activity</th>
                  <th className="font-normal text-right">Communications</th>
                  <th className="font-normal text-right">Memory Used</th>
                  <th className="font-normal text-right">Model Calls</th>
                  <th className="font-normal">Evidence</th>
                  <th className="font-normal">Contribution</th>
                  <th className="font-normal">Decision Influence</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((row) => (
                  <tr key={row.run_id} data-testid={`history-row-${row.run_id}`}>
                    <td className="py-2">
                      <details>
                        <summary className="cursor-pointer text-sage">{row.question}</summary>
                        <nav className="mt-2 flex flex-wrap gap-2 text-xs" data-testid="history-run-links">
                          {[
                            ["Overview", ""],
                            ["Activity", "/agents"],
                            ["Communications", "/agents/communications"],
                            ["Discussion", "/agents/discussion"],
                            ["Memory", "/agents"],
                            ["Performance", "/agents"],
                            ["Contribution", "/agents"],
                            ["Impact", "/agents"],
                            ["Trace", "/agents"],
                            ["Analytics", "/analytics"],
                          ].map(([label, suffix]) => (
                            <Link
                              key={label}
                              href={`/workspace/${projectId}/runs/${row.run_id}${suffix}`}
                              className="underline"
                            >
                              {label}
                            </Link>
                          ))}
                        </nav>
                      </details>
                      {row.live ? (
                        <p className="mt-1 text-xs text-brass-400" data-testid="history-live">
                          ● Live
                        </p>
                      ) : null}
                    </td>
                    <td>{dateLabel(row.started_at)}</td>
                    <td>{row.run_status}</td>
                    <td>{row.agent.role ?? "—"}</td>
                    <td className="text-right">{row.activity.total}</td>
                    <td className="text-right">{row.communications.sent + row.communications.received}</td>
                    <td className="text-right">{row.memory.used}</td>
                    <td className="text-right">{row.model.calls}</td>
                    <td>{metric(row.evidence.evidence_ref_count)}</td>
                    <td>
                      {row.contribution.units} units
                      {row.contribution.percentage === null
                        ? " · Not available"
                        : ` · ${row.contribution.percentage}%`}
                    </td>
                    <td>{metric(row.impact.decision_influence)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  );
}
