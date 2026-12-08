"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, type AgentTrendChange, type AgentTrendRun, type AgentTrendsResponse } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";

function metric(value: number | boolean | string | null | undefined): string {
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

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function formatDelta(change: AgentTrendChange | undefined, current: number | null): string {
  if (current === null || current === undefined) return "Not available";
  if (!change || !change.available) return "No comparable previous value";
  if (change.delta === null) return "Not available";
  return signed(change.delta);
}

function contributionLabel(row: AgentTrendRun): string {
  if (row.live || row.contribution_percentage === null) return "—";
  return `${row.contribution_percentage}%`;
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
    <div data-testid={`trends-chart-${slug}`}>
      <p className="text-xs uppercase tracking-[0.14em] text-brass-400">{label}</p>
      <p className="mt-1 text-[11px] text-paper/40">Recorded counts only — not a quality measure.</p>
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

export function AgentTrendsPanel({
  projectId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedRunId,
  onSelectAgent,
  onSelectRun,
  onRetry,
  onSort,
  onRange,
  onDates,
  loadTrends,
}: {
  projectId: string;
  data: AgentTrendsResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedRunId?: string;
  onSelectAgent: (agentId: string) => void;
  onSelectRun: (runId: string) => void;
  onRetry: () => void;
  onSort?: (sortBy: string, order: "asc" | "desc") => void;
  onRange?: (runLimit: number) => void;
  onDates?: (from: string, to: string) => void;
  loadTrends?: typeof api.getProjectAgentTrends;
}) {
  const [liveData, setLiveData] = useState(data);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const selectedAgent = data?.agent?.agent_id || "";

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !selectedAgent || !loadTrends) return;
    void loadTrends(projectId, { agent_id: selectedAgent }).then(setLiveData).catch(() => undefined);
  }, [projectId, selectedAgent, liveTick, loadTrends]);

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
      <p className="text-sm text-paper/55" data-testid="trends-loading">
        Loading agent trends…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="trends-error">
        <p className="text-sm text-clay">{error}</p>
        <button
          type="button"
          className="rounded-full border border-white/15 px-3 py-1 text-sm"
          onClick={onRetry}
        >
          Retry
        </button>
      </div>
    );
  }

  const liveRun = runs.find((row) => row.live);
  const summary = resolved?.summary;

  return (
    <div className="space-y-8" data-testid="trends-panel">
      <p className="max-w-3xl text-sm text-paper/70">
        Run-to-run trends show recorded observability metrics for this agent across the selected
        project runs.
      </p>
      <p className="max-w-3xl text-sm text-paper/55">
        These metrics describe observable participation and telemetry. They do not measure
        intelligence, reasoning quality, or agent value.
      </p>
      <p className="max-w-3xl text-sm text-paper/55">
        Changes compare available recorded values between adjacent runs. Missing values are not
        treated as zero.
      </p>
      <div className="flex flex-wrap gap-4">
        <label className="text-sm text-paper/70">
          Select Agent
          <select
            aria-label="Select Agent"
            className="ml-2 rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            value={selectedAgent}
            onChange={(event) => onSelectAgent(event.target.value)}
          >
            <option value="">Select an agent</option>
            {(resolved?.agents ?? []).map((agent) => (
              <option key={agent.agent_id} value={agent.agent_id}>
                {agent.agent_id}
              </option>
            ))}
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
            <option value="5">Last 5 runs</option>
            <option value="10">Last 10 runs</option>
            <option value="20">Last 20 runs</option>
            <option value="100">All loaded</option>
          </select>
        </label>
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
          Sort
          <select
            aria-label="Sort"
            className="ml-2 rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            value={resolved?.sort_by || "started_at"}
            onChange={(event) => onSort?.(event.target.value, (resolved?.order as "asc" | "desc") || "desc")}
          >
            <option value="started_at">Started</option>
            <option value="activity_count">Activity</option>
            <option value="communications">Communications</option>
            <option value="memory_used">Memory used</option>
            <option value="model_calls">Model calls</option>
            <option value="execution_duration">Execution duration</option>
            <option value="contribution_units">Contribution units</option>
          </select>
        </label>
      </div>

      {!selectedAgent ? (
        <p className="text-sm text-paper/55" data-testid="trends-empty">
          Select an agent to view recorded run-to-run trends.
        </p>
      ) : null}

      {selectedAgent && summary ? (
        <section data-testid="trends-summary">
          <p className="text-xs uppercase tracking-[0.14em] text-brass-400">
            Recorded totals across the selected runs.
          </p>
          <dl className="mt-3 grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-white/10 p-3">
              <dt className="text-xs text-paper/45">Runs Observed</dt>
              <dd>{summary.run_count}</dd>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <dt className="text-xs text-paper/45">Activity</dt>
              <dd>{summary.total_activity}</dd>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <dt className="text-xs text-paper/45">Communications</dt>
              <dd>{summary.total_communications}</dd>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <dt className="text-xs text-paper/45">Memory Used</dt>
              <dd>{summary.total_memory_used}</dd>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <dt className="text-xs text-paper/45">Model Calls</dt>
              <dd>{summary.total_model_calls}</dd>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <dt className="text-xs text-paper/45">Execution Time</dt>
              <dd>{metric(summary.total_execution_duration)}</dd>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <dt className="text-xs text-paper/45">Contribution Units</dt>
              <dd>{summary.total_contribution_units}</dd>
            </div>
          </dl>
          <p className="mt-2 text-xs text-paper/45">
            Memory metrics describe stored and retrieved records, not reasoning quality.
          </p>
        </section>
      ) : null}

      {selectedAgent && chrono.length ? (
        <section className="grid gap-4 md:grid-cols-2" data-testid="trends-charts">
          <TrendChart
            label="Activity over time"
            points={chrono.map((row) => ({
              id: row.run_id,
              value: row.activity_count,
              title: `${dateLabel(row.started_at)}: ${row.activity_count}`,
            }))}
          />
          <TrendChart
            label="Model calls over time"
            points={chrono.map((row) => ({
              id: row.run_id,
              value: row.model_calls,
              title: `${dateLabel(row.started_at)}: ${row.model_calls}`,
            }))}
          />
          <TrendChart
            label="Memory usage over time"
            points={chrono.map((row) => ({
              id: row.run_id,
              value: row.memory_used,
              title: `${dateLabel(row.started_at)}: ${row.memory_used}`,
            }))}
          />
          <TrendChart
            label="Contribution units over time"
            points={chrono.map((row) => ({
              id: row.run_id,
              value: row.contribution_units,
              title: `${dateLabel(row.started_at)}: ${row.contribution_units}`,
            }))}
          />
        </section>
      ) : null}

      {selectedAgent ? (
        <div className="overflow-x-auto" data-testid="trends-table">
          <table className="w-full min-w-[48rem] text-left text-sm">
            <thead>
              <tr className="text-xs uppercase tracking-[0.12em] text-paper/45">
                <th>Run</th>
                <th>Date</th>
                <th>State</th>
                <th>Activity</th>
                <th>Communications</th>
                <th>Memory Used</th>
                <th>Model Calls</th>
                <th>Evidence Refs</th>
                <th>Contribution %</th>
                <th>Decision Influence</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((row) => (
                <tr
                  key={row.run_id}
                  data-testid={`trends-row-${row.run_id}`}
                  className={`cursor-pointer border-t border-white/10 ${selectedRunId === row.run_id ? "bg-white/5" : ""}`}
                  onClick={() => onSelectRun(row.run_id)}
                >
                  <td className="py-2 pr-3">{row.question}</td>
                  <td className="py-2 pr-3">{dateLabel(row.started_at)}</td>
                  <td className="py-2 pr-3">
                    {row.live ? (
                      <span data-testid={`trends-live-${row.run_id}`}>● Live</span>
                    ) : (
                      <span>{row.run_state}</span>
                    )}
                  </td>
                  <td className="py-2 pr-3">{row.activity_count}</td>
                  <td className="py-2 pr-3">
                    {row.communications_sent + row.communications_received}
                  </td>
                  <td className="py-2 pr-3">{row.memory_used}</td>
                  <td className="py-2 pr-3">{row.model_calls}</td>
                  <td className="py-2 pr-3">{metric(row.evidence_ref_count)}</td>
                  <td className="py-2 pr-3">{contributionLabel(row)}</td>
                  <td className="py-2 pr-3">
                    {row.decision_influence === null ? "Not available" : row.decision_influence ? "Yes" : "No"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {liveRun ? (
        <p className="text-sm text-paper/55" data-testid="trends-live-banner">
          {connection === "closed" || liveRun.terminal ? "Run completed" : "● Live"}
        </p>
      ) : runs.some((row) => row.terminal) ? (
        <p className="text-sm text-paper/45">Run completed</p>
      ) : null}

      {selected ? (
        <section className="space-y-4 rounded-2xl border border-white/10 p-5" data-testid="trends-run-detail">
          <h2 className="font-serif text-2xl text-paper">Run Details</h2>
          <dl className="grid gap-2 sm:grid-cols-2 text-sm">
            <div>
              <dt className="text-paper/45">Question</dt>
              <dd>{selected.question}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Run state</dt>
              <dd>{selected.run_state}</dd>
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
              <dt className="text-paper/45">Activity</dt>
              <dd>{selected.activity_count}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Communications</dt>
              <dd>{selected.communications_sent + selected.communications_received}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Memory used</dt>
              <dd>{selected.memory_used}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Memory stored</dt>
              <dd>{selected.memory_stored}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Calls</dt>
              <dd>{selected.model_calls}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Tokens</dt>
              <dd>
                {selected.model_calls === 0 ? "Not available" : metric(selected.model_tokens)}
              </dd>
            </div>
            <div>
              <dt className="text-paper/45">Cost</dt>
              <dd>{selected.model_calls === 0 ? "Not available" : metric(selected.model_cost)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Latency</dt>
              <dd>{selected.model_calls === 0 ? "Not available" : metric(selected.model_latency)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Evidence refs</dt>
              <dd>{metric(selected.evidence_ref_count)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Contribution %</dt>
              <dd>
                {selected.live || selected.contribution_percentage === null
                  ? "—"
                  : `${selected.contribution_percentage}%`}
              </dd>
            </div>
            <div>
              <dt className="text-paper/45">Decision influence</dt>
              <dd>
                {selected.decision_influence === null
                  ? "Not available"
                  : selected.decision_influence
                    ? "Yes"
                    : "No"}
              </dd>
            </div>
          </dl>
          {(selected.live || selected.contribution_percentage === null) && (
            <p className="text-xs text-paper/45">
              Contribution percentage is available after the run reaches a terminal state.
            </p>
          )}
          <p className="text-xs text-paper/45">
            A proposal from this agent is linked to the selected candidate.
          </p>
          {selected.changes.activity_count?.available &&
          selected.changes.activity_count.delta !== null ? (
            <p className="text-sm text-paper/70" data-testid="trends-activity-change-copy">
              Activity changed by {signed(selected.changes.activity_count.delta)} compared with the
              previous available run.
            </p>
          ) : null}
          <div data-testid="trends-run-links" className="flex flex-wrap gap-3 text-sm">
            <Link href={`/workspace/${projectId}/runs/${selected.run_id}/analytics`}>Analytics</Link>
            <Link href={`/workspace/${projectId}/runs/${selected.run_id}/agents`}>Agent Workspace</Link>
            <Link
              href={`/workspace/${projectId}/runs/${selected.run_id}/agents/replay?agent=${encodeURIComponent(selectedAgent)}`}
            >
              Replay
            </Link>
          </div>
          <section data-testid="trends-changes">
            <h3 className="text-sm uppercase tracking-[0.14em] text-brass-400">
              Changes from previous run
            </h3>
            <dl className="mt-2 grid gap-2 sm:grid-cols-2 text-sm">
              <div>
                <dt className="text-paper/45">Activity</dt>
                <dd>{formatDelta(selected.changes.activity_count, selected.activity_count)}</dd>
              </div>
              <div>
                <dt className="text-paper/45">Communications</dt>
                <dd>
                  {formatDelta(
                    selected.changes.communications,
                    selected.communications_sent + selected.communications_received,
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-paper/45">Memory used</dt>
                <dd>{formatDelta(selected.changes.memory_used, selected.memory_used)}</dd>
              </div>
              <div>
                <dt className="text-paper/45">Model calls</dt>
                <dd>{formatDelta(selected.changes.model_calls, selected.model_calls)}</dd>
              </div>
            </dl>
          </section>
        </section>
      ) : null}
    </div>
  );
}
