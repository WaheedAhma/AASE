"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, type ProjectRunAnalyticsResponse, type ProjectRunAnalyticsRun } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";

const STATE_NAME: Record<string, string> = {
  SYNTHESIZING: "Completed",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
  DEGRADED_COMPLETE: "Degraded",
};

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

function statusLabel(row: ProjectRunAnalyticsRun): string {
  if (row.live) return "● Live";
  return STATE_NAME[row.state] || row.state;
}

function Bars({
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
    <div data-testid={`project-analytics-chart-${slug}`}>
      <p className="text-xs uppercase tracking-[0.14em] text-brass-400">{label}</p>
      <ul className="mt-2 flex h-20 items-end gap-1" aria-label={label}>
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

function connectionCopy(connection?: ConnectionStatus, live?: boolean, terminal?: boolean): string | null {
  if (connection === "interrupted") return "Connection interrupted";
  if (connection === "restored") return "Live updates restored";
  if (live) return "● Live";
  if (terminal) return "Run completed";
  return null;
}

export function ProjectRunAnalytics({
  projectId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedRunId,
  onSelectRun,
  onRetry,
  onSort,
  onState,
  onRange,
  onDates,
  onPage,
  loadAnalytics,
}: {
  projectId: string;
  data: ProjectRunAnalyticsResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedRunId?: string;
  onSelectRun: (runId: string) => void;
  onRetry: () => void;
  onSort?: (sortBy: string, order: "asc" | "desc") => void;
  onState?: (state: string) => void;
  onRange?: (limit: number) => void;
  onDates?: (from: string, to: string) => void;
  onPage?: (offset: number) => void;
  loadAnalytics?: typeof api.getProjectRunAnalytics;
}) {
  const [liveData, setLiveData] = useState(data);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !loadAnalytics) return;
    void loadAnalytics(projectId).then(setLiveData).catch(() => undefined);
  }, [projectId, liveTick, loadAnalytics]);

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
      <p className="text-sm text-paper/55" data-testid="project-analytics-loading">
        Loading project run analytics…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="project-analytics-error">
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
  const liveBanner = connectionCopy(connection, resolved?.live, runs.some((row) => row.terminal));
  const activityChange = selected?.changes?.activity;

  return (
    <div className="space-y-8" data-testid="project-analytics-panel">
      <p className="max-w-3xl text-sm text-paper/70">Recorded observability across this project’s runs.</p>
      {liveBanner ? (
        <p className="text-sm text-paper/55" data-testid="project-analytics-live">
          {liveBanner}
        </p>
      ) : null}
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
        <section data-testid="project-analytics-summary" className="grid gap-3 sm:grid-cols-4">
          {[
            ["Total Runs", summary.total_runs],
            ["Completed", summary.completed_runs],
            ["Failed", summary.failed_runs],
            ["Active", summary.active_runs],
            ["Recorded Activity", summary.activity_count],
            ["Communications", summary.communication_count],
            ["Memory Used", summary.memory_used],
            ["Model Calls", summary.model_calls],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-xl border border-white/10 p-3">
              <p className="text-xs text-paper/45">{label}</p>
              <p>{metric(value as number)}</p>
            </div>
          ))}
        </section>
      ) : null}

      {resolved?.state_distribution ? (
        <section data-testid="project-analytics-states">
          <h2 className="font-serif text-2xl text-paper">Run States</h2>
          <dl className="mt-3 grid gap-2 sm:grid-cols-2 text-sm">
            <div>
              <dt className="text-paper/45">Completed</dt>
              <dd>{summary?.completed_runs ?? 0}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Failed</dt>
              <dd>{summary?.failed_runs ?? 0}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Cancelled</dt>
              <dd>{summary?.cancelled_runs ?? 0}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Active</dt>
              <dd>{summary?.active_runs ?? 0}</dd>
            </div>
          </dl>
        </section>
      ) : null}

      {summary ? (
        <section data-testid="project-analytics-activity">
          <h2 className="font-serif text-2xl text-paper">Activity</h2>
          <p className="mt-1 text-xs text-paper/45">Charts show recorded activity, not agent quality or intelligence.</p>
          <dl className="mt-3 grid gap-2 sm:grid-cols-4 text-sm">
            {[
              ["Activity", summary.activity_count],
              ["Communications", summary.communication_count],
              ["Conversations", summary.conversation_count],
              ["Explorations", summary.exploration_count],
              ["Proposals", summary.proposal_count],
              ["Critiques", summary.critique_count],
              ["Steer", summary.steer_count],
            ].map(([label, value]) => (
              <div key={String(label)}>
                <dt className="text-paper/45">{label}</dt>
                <dd>{metric(value as number)}</dd>
              </div>
            ))}
          </dl>
          {chrono.length ? (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <Bars
                label="Activity"
                points={chrono.map((row) => ({
                  id: row.run_id,
                  value: row.activity_count,
                  title: `${dateLabel(row.started_at)}: ${row.activity_count}`,
                }))}
              />
              <Bars
                label="Communications"
                points={chrono.map((row) => ({
                  id: row.run_id,
                  value: row.communications,
                  title: `${dateLabel(row.started_at)}: ${row.communications}`,
                }))}
              />
            </div>
          ) : null}
        </section>
      ) : null}

      {summary ? (
        <section data-testid="project-analytics-telemetry">
          <h2 className="font-serif text-2xl text-paper">Telemetry</h2>
          <dl className="mt-3 grid gap-2 sm:grid-cols-4 text-sm">
            {[
              ["Memory Stored", summary.memory_stored],
              ["Memory Used", summary.memory_used],
              ["Model Calls", summary.model_calls],
              ["Model Tokens", summary.model_tokens],
              ["Execution Count", summary.execution_count],
              ["Execution Duration", summary.execution_duration],
              ["Evidence References", summary.evidence_refs],
              ["Candidates", summary.candidate_count],
            ].map(([label, value]) => (
              <div key={String(label)}>
                <dt className="text-paper/45">{label}</dt>
                <dd>{value === null || value === undefined ? "Not available for this run" : String(value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {!runs.length ? (
        <p className="text-sm text-paper/55" data-testid="project-analytics-empty">
          No runs recorded for this project in the selected range.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto" data-testid="project-analytics-table">
            <table className="w-full min-w-[56rem] text-left text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-[0.12em] text-paper/45">
                  <th>Run</th>
                  <th>State</th>
                  <th>Started</th>
                  <th>Duration</th>
                  <th>Agents</th>
                  <th>Activity</th>
                  <th>Communication</th>
                  <th>Memory</th>
                  <th>Models</th>
                  <th>Execution</th>
                  <th>Evidence</th>
                  <th>Candidates</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((row) => (
                  <tr
                    key={row.run_id}
                    data-testid={`project-analytics-row-${row.run_id}`}
                    className={`cursor-pointer border-t border-white/10 ${selectedRunId === row.run_id ? "bg-white/5" : ""}`}
                    onClick={() => onSelectRun(row.run_id)}
                  >
                    <td className="py-2 pr-3">{row.question}</td>
                    <td className="py-2 pr-3">{statusLabel(row)}</td>
                    <td className="py-2 pr-3">{dateLabel(row.started_at)}</td>
                    <td className="py-2 pr-3">{metric(row.duration)}</td>
                    <td className="py-2 pr-3">{row.agent_count}</td>
                    <td className="py-2 pr-3">{row.activity_count}</td>
                    <td className="py-2 pr-3">{row.communications}</td>
                    <td className="py-2 pr-3">{row.memory_used}</td>
                    <td className="py-2 pr-3">{row.model_calls}</td>
                    <td className="py-2 pr-3">{metric(row.execution_duration)}</td>
                    <td className="py-2 pr-3">{metric(row.evidence_refs)}</td>
                    <td className="py-2 pr-3">{row.candidate_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm" data-testid="project-analytics-pagination">
            <button type="button" disabled={offset <= 0} onClick={() => onPage?.(Math.max(0, offset - limit))}>
              Previous
            </button>
            <span>
              {offset + 1}–{Math.min(offset + limit, filtered)} of {filtered}
            </span>
            <button type="button" disabled={offset + limit >= filtered} onClick={() => onPage?.(offset + limit)}>
              Next
            </button>
          </div>
        </>
      )}

      {selected ? (
        <section className="space-y-3 rounded-2xl border border-white/10 p-5" data-testid="project-analytics-detail">
          <h2 className="font-serif text-2xl text-paper">Run details</h2>
          <dl className="grid gap-2 sm:grid-cols-2 text-sm">
            <div>
              <dt className="text-paper/45">Question</dt>
              <dd>{selected.question}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Run state</dt>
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
              <dt className="text-paper/45">Agent count</dt>
              <dd>{selected.agent_count}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Activity</dt>
              <dd>{selected.activity_count}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Communications</dt>
              <dd>{selected.communications}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Memory</dt>
              <dd>{selected.memory_used}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Models</dt>
              <dd>{selected.model_calls}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Execution</dt>
              <dd>{metric(selected.execution_duration)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Evidence</dt>
              <dd>{metric(selected.evidence_refs)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Candidates</dt>
              <dd>{selected.candidate_count}</dd>
            </div>
          </dl>
          {activityChange?.comparable && activityChange.delta !== null ? (
            <p className="text-sm text-paper/70" data-testid="project-analytics-delta">
              Activity {activityChange.previous} → {activityChange.current}
              <br />
              Activity {activityChange.direction} by {Math.abs(activityChange.delta)} recorded events.
            </p>
          ) : null}
          <div data-testid="project-analytics-links" className="flex flex-wrap gap-3 text-sm">
            <Link href={`/workspace/${projectId}/runs/${selected.run_id}/analytics`}>Analytics</Link>
            <Link href={`/workspace/${projectId}/runs/${selected.run_id}/compare`}>Comparison</Link>
            <Link href={`/workspace/${projectId}/runs/${selected.run_id}/agents`}>Agents</Link>
            <Link href={`/workspace/${projectId}/runs/${selected.run_id}/agents/replay`}>Replay</Link>
          </div>
        </section>
      ) : null}
    </div>
  );
}
