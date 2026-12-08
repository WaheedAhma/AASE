"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, type ProjectRunHistoryResponse, type ProjectRunHistoryRun } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";

function metric(value: number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "Not available";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function dateLabel(value: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

function statusLabel(row: ProjectRunHistoryRun): string {
  if (row.live) return "● Live";
  if (row.state === "SYNTHESIZING") return "Completed";
  if (row.state === "FAILED") return "Failed";
  if (row.state === "CANCELLED") return "Cancelled";
  if (row.state === "DEGRADED_COMPLETE") return "Degraded";
  return row.state;
}

function TrendChart({
  label,
  points,
}: {
  label: string;
  points: { id: string; value: number | null; title: string }[];
}) {
  const numeric = points.map((point) => point.value).filter((value): value is number => value !== null);
  const max = numeric.length ? Math.max(...numeric, 1) : 1;
  const slug = label.toLowerCase().replace(/[^a-z]+/g, "-");
  return (
    <div data-testid={`run-history-chart-${slug}`}>
      <p className="text-xs uppercase tracking-[0.14em] text-brass-400">{label}</p>
      <ul className="mt-2 flex h-24 items-end gap-1" aria-label={label}>
        {points.map((point) => (
          <li key={point.id} className="flex h-full flex-1 flex-col justify-end">
            {point.value === null ? (
              <span className="block h-2 rounded-sm bg-white/10" title="Not available" />
            ) : (
              <span
                className="block rounded-sm bg-brass-500/70"
                style={{ height: `${Math.max(8, (point.value / max) * 100)}%` }}
                title={point.title}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProjectRunHistory({
  projectId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedRunId,
  compareRunId,
  onSelectRun,
  onRetry,
  onSort,
  onState,
  onRange,
  onDates,
  onPage,
  loadHistory,
}: {
  projectId: string;
  data: ProjectRunHistoryResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedRunId?: string;
  compareRunId?: string;
  onSelectRun: (runId: string) => void;
  onRetry: () => void;
  onSort?: (sortBy: string, order: "asc" | "desc") => void;
  onState?: (state: string) => void;
  onRange?: (limit: number) => void;
  onDates?: (from: string, to: string) => void;
  onPage?: (offset: number) => void;
  loadHistory?: typeof api.getProjectRunHistory;
}) {
  const [liveData, setLiveData] = useState(data);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !loadHistory) return;
    void loadHistory(projectId).then(setLiveData).catch(() => undefined);
  }, [projectId, liveTick, loadHistory]);

  const resolved = liveData ?? data;
  const runs = useMemo(() => resolved?.runs ?? [], [resolved]);
  const selected = runs.find((row) => row.run_id === selectedRunId) ?? null;
  const chrono = useMemo(
    () =>
      [...runs].sort((a, b) => {
        const left = a.started_at || "";
        const right = b.started_at || "";
        if (left === right) return a.run_id.localeCompare(b.run_id);
        return left.localeCompare(right);
      }),
    [runs],
  );

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="run-history-loading">
        Loading run history…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="run-history-error">
        <p className="text-sm text-clay">{error}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }

  const summary = resolved?.summary;
  const offset = resolved?.offset ?? 0;
  const limit = resolved?.limit ?? 20;
  const filtered = resolved?.filtered_count ?? 0;

  return (
    <div className="space-y-8" data-testid="run-history-panel">
      <p className="max-w-3xl text-sm text-paper/70">
        Review recorded run activity and changes across this project.
      </p>
      <p className="text-xs text-paper/45" data-testid="run-history-project">
        Project {projectId}
        {summary ? ` · ${summary.total_runs} runs` : ""}
      </p>
      <div className="flex flex-wrap gap-4">
        <label className="text-sm text-paper/70">
          From
          <input
            type="date"
            aria-label="From"
            className="ml-2 rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            value={fromDate}
            onChange={(event) => {
              setFromDate(event.target.value);
              onDates?.(event.target.value, toDate);
            }}
          />
        </label>
        <label className="text-sm text-paper/70">
          To
          <input
            type="date"
            aria-label="To"
            className="ml-2 rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            value={toDate}
            onChange={(event) => {
              setToDate(event.target.value);
              onDates?.(fromDate, event.target.value);
            }}
          />
        </label>
        <label className="text-sm text-paper/70">
          State
          <select
            aria-label="State"
            className="ml-2 rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            onChange={(event) => onState?.(event.target.value)}
          >
            <option value="all">All</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
            <option value="cancelled">Cancelled</option>
            <option value="degraded">Degraded</option>
            <option value="active">Active</option>
            <option value="synthesizing">Synthesizing</option>
          </select>
        </label>
        <label className="text-sm text-paper/70">
          Run range
          <select
            aria-label="Run range"
            className="ml-2 rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            defaultValue="20"
            onChange={(event) => onRange?.(Number(event.target.value))}
          >
            <option value="10">Last 10</option>
            <option value="20">Last 20</option>
            <option value="50">Last 50</option>
            <option value="100">All loaded</option>
          </select>
        </label>
        <label className="text-sm text-paper/70">
          Sort
          <select
            aria-label="Sort"
            className="ml-2 rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            value={resolved?.sort_by || "started_at"}
            onChange={(event) => onSort?.(event.target.value, (resolved?.order as "asc" | "desc") || "desc")}
          >
            <option value="started_at">Started</option>
            <option value="duration">Duration</option>
            <option value="activity_count">Activity</option>
            <option value="communications">Communications</option>
            <option value="memory_used">Memory used</option>
            <option value="model_calls">Model calls</option>
            <option value="execution_duration">Execution duration</option>
          </select>
        </label>
      </div>

      {summary ? (
        <section data-testid="run-history-summary" className="grid gap-3 sm:grid-cols-3">
          {[
            ["Total Runs", summary.total_runs],
            ["Completed", summary.completed_runs],
            ["Failed", summary.failed_runs],
            ["Active", summary.active_runs],
            ["Activity", summary.total_activity],
            ["Communications", summary.total_communications],
            ["Model Calls", summary.total_model_calls],
            ["Memory Used", summary.total_memory_used],
            ["Execution Time", summary.total_execution_duration],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-xl border border-white/10 p-3">
              <p className="text-xs text-paper/45">{label}</p>
              <p>{metric(value as number | null)}</p>
            </div>
          ))}
        </section>
      ) : null}

      {!runs.length ? (
        <p className="text-sm text-paper/55" data-testid="run-history-empty">
          No runs recorded for this project in the selected range.
        </p>
      ) : (
        <>
          <p className="text-xs text-paper/45">
            Charts show recorded activity, not agent quality or intelligence.
          </p>
          <section className="grid gap-4 md:grid-cols-2" data-testid="run-history-charts">
            <TrendChart
              label="Activity over runs"
              points={chrono.map((row) => ({
                id: row.run_id,
                value: row.activity_count,
                title: `${dateLabel(row.started_at)}: ${row.activity_count}`,
              }))}
            />
            <TrendChart
              label="Communications over runs"
              points={chrono.map((row) => ({
                id: row.run_id,
                value: row.communication_count,
                title: `${dateLabel(row.started_at)}: ${row.communication_count}`,
              }))}
            />
            <TrendChart
              label="Model calls over runs"
              points={chrono.map((row) => ({
                id: row.run_id,
                value: row.model_calls,
                title: `${dateLabel(row.started_at)}: ${row.model_calls}`,
              }))}
            />
            <TrendChart
              label="Memory used over runs"
              points={chrono.map((row) => ({
                id: row.run_id,
                value: row.memory_used,
                title: `${dateLabel(row.started_at)}: ${row.memory_used}`,
              }))}
            />
            <TrendChart
              label="Execution duration over runs"
              points={chrono.map((row) => ({
                id: row.run_id,
                value: row.execution_duration,
                title: `${dateLabel(row.started_at)}: ${row.execution_duration ?? "Not available"}`,
              }))}
            />
          </section>
          <div className="overflow-x-auto" data-testid="run-history-table">
            <table className="w-full min-w-[52rem] text-left text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-[0.12em] text-paper/45">
                  <th>Run</th>
                  <th>State</th>
                  <th>Started</th>
                  <th>Duration</th>
                  <th>Agents</th>
                  <th>Activity</th>
                  <th>Communications</th>
                  <th>Memory Used</th>
                  <th>Model Calls</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((row) => (
                  <tr
                    key={row.run_id}
                    data-testid={`run-history-row-${row.run_id}`}
                    className={`cursor-pointer border-t border-white/10 ${selectedRunId === row.run_id ? "bg-white/5" : ""}`}
                    onClick={() => onSelectRun(row.run_id)}
                  >
                    <td className="py-2 pr-3">{row.question}</td>
                    <td className="py-2 pr-3">{statusLabel(row)}</td>
                    <td className="py-2 pr-3">{dateLabel(row.started_at)}</td>
                    <td className="py-2 pr-3">{metric(row.duration)}</td>
                    <td className="py-2 pr-3">{row.agent_count}</td>
                    <td className="py-2 pr-3">{row.activity_count}</td>
                    <td className="py-2 pr-3">{row.communication_count}</td>
                    <td className="py-2 pr-3">{row.memory_used}</td>
                    <td className="py-2 pr-3">{row.model_calls}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm" data-testid="run-history-pagination">
            <button
              type="button"
              disabled={offset <= 0}
              onClick={() => onPage?.(Math.max(0, offset - limit))}
            >
              Previous
            </button>
            <span>
              {offset + 1}–{Math.min(offset + limit, filtered)} of {filtered}
            </span>
            <button
              type="button"
              disabled={offset + limit >= filtered}
              onClick={() => onPage?.(offset + limit)}
            >
              Next
            </button>
          </div>
        </>
      )}

      {runs.some((row) => row.live) ? (
        <p className="text-sm text-paper/55" data-testid="run-history-live">
          {connection === "closed" ? "Run completed" : "● Live"}
        </p>
      ) : runs.some((row) => row.terminal) ? (
        <p className="text-sm text-paper/45">Run completed</p>
      ) : null}

      {selected ? (
        <section className="space-y-3 rounded-2xl border border-white/10 p-5" data-testid="run-history-detail">
          <h2 className="font-serif text-2xl text-paper">Run details</h2>
          <dl className="grid gap-2 sm:grid-cols-2 text-sm">
            <div>
              <dt className="text-paper/45">Question</dt>
              <dd>{selected.question}</dd>
            </div>
            <div>
              <dt className="text-paper/45">State</dt>
              <dd>{statusLabel(selected)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Started</dt>
              <dd>{dateLabel(selected.started_at)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Completed</dt>
              <dd>{dateLabel(selected.completed_at)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Duration</dt>
              <dd>{metric(selected.duration)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Agents</dt>
              <dd>{selected.agent_count}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Activity</dt>
              <dd>{selected.activity_count}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Evidence refs</dt>
              <dd>{metric(selected.evidence_refs)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Contribution units</dt>
              <dd>{selected.contribution_units}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Decision influence</dt>
              <dd>{metric(selected.decision_influence)}</dd>
            </div>
          </dl>
          <div data-testid="run-history-links" className="flex flex-wrap gap-3 text-sm">
            <Link href={`/workspace/${projectId}/runs/${selected.run_id}/analytics`}>Analytics</Link>
            <Link href={`/workspace/${projectId}/runs/${selected.run_id}/agents`}>Agents</Link>
            <Link href={`/workspace/${projectId}/agents/observatory`}>Agent Observatory</Link>
            <Link
              href={
                compareRunId && compareRunId !== selected.run_id
                  ? `/workspace/${projectId}/runs/${selected.run_id}/compare?other=${encodeURIComponent(compareRunId)}`
                  : `/workspace/${projectId}/runs/${selected.run_id}/compare`
              }
            >
              Comparison
            </Link>
          </div>
        </section>
      ) : null}
    </div>
  );
}
