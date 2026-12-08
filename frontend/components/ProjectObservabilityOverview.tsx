"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, type ProjectOverviewResponse, type ProjectRunAnalyticsRun } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { SavedObservabilityView } from "@/components/SavedObservabilityView";
import { buildObservabilityViewUrl, type ObservabilityViewState } from "@/lib/observabilityView";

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
    <div data-testid={`project-overview-chart-${slug}`}>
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

export function ProjectObservabilityOverview({
  projectId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedRunId,
  onSelectRun,
  onRetry,
  onState,
  onRange,
  onDates,
  loadOverview,
  viewState,
  onResetView,
  onClearFilters,
}: {
  projectId: string;
  data: ProjectOverviewResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedRunId?: string;
  onSelectRun: (runId: string) => void;
  onRetry: () => void;
  onState?: (state: string) => void;
  onRange?: (limit: number) => void;
  onDates?: (from: string, to: string) => void;
  loadOverview?: typeof api.getProjectObservability;
  viewState?: ObservabilityViewState;
  onResetView?: () => void;
  onClearFilters?: () => void;
}) {
  const [liveData, setLiveData] = useState(data);
  const [fromDate, setFromDate] = useState(viewState?.from ?? "");
  const [toDate, setToDate] = useState(viewState?.to ?? "");

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    setFromDate(viewState?.from ?? "");
    setToDate(viewState?.to ?? "");
  }, [viewState?.from, viewState?.to]);

  useEffect(() => {
    if (!projectId || !loadOverview) return;
    void loadOverview(projectId).then(setLiveData).catch(() => undefined);
  }, [projectId, liveTick, loadOverview]);

  const resolved = liveData ?? data;
  const runs = useMemo(() => resolved?.runs ?? [], [resolved]);
  const agents = useMemo(() => resolved?.agents ?? [], [resolved]);
  const activity = useMemo(() => resolved?.activity ?? [], [resolved]);
  const selected = runs.find((row) => row.run_id === selectedRunId) ?? runs[0] ?? null;
  const hubRunId = selected?.run_id;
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
      <p className="text-sm text-paper/55" data-testid="project-overview-loading">
        Loading project observability…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="project-overview-error">
        <p className="text-sm text-clay">{error}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }

  const summary = resolved?.summary;
  const liveBanner = connectionCopy(connection, resolved?.live, runs.some((row) => row.terminal));
  const activityTrend = resolved?.trends?.activity;
  const states = [
    ["Completed", summary?.completed_runs],
    ["Active", summary?.active_runs],
    ["Failed", summary?.failed_runs],
    ["Cancelled", summary?.cancelled_runs],
    ["Degraded", summary?.degraded_runs],
    ["Synthesizing", summary?.synthesizing_runs],
  ] as const;

  return (
    <div className="space-y-8" data-testid="project-overview-panel">
      <p className="max-w-3xl text-sm text-paper/70">
        Recorded activity and system telemetry across this project.
      </p>
      {onResetView && viewState ? (
        <SavedObservabilityView
          projectId={projectId}
          viewState={viewState}
          inspectHref={buildObservabilityViewUrl(
            projectId,
            selectedRunId ? { run: selectedRunId } : { view: "drilldown" },
          )}
          onReset={onResetView}
          onClearFilters={onClearFilters}
        />
      ) : null}
      {liveBanner ? (
        <p className="text-sm text-paper/55" data-testid="project-overview-live">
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
            value={viewState?.state ?? "all"}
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
            value={String(viewState?.limit ?? 20)}
            onChange={(event) => onRange?.(Number(event.target.value))}
          >
            <option value="10">Last 10</option>
            <option value="20">Last 20</option>
            <option value="50">Last 50</option>
            <option value="100">All loaded</option>
          </select>
        </label>
      </div>

      {summary ? (
        <section data-testid="project-overview-summary" className="grid gap-3 sm:grid-cols-4">
          {[
            ["Runs", summary.total_runs],
            ["Agents", summary.agent_count],
            ["Activity", summary.activity_count],
            ["Communications", summary.communications],
            ["Memory Used", summary.memory_used],
            ["Model Calls", summary.model_calls],
            ["Executions", summary.execution_count],
            ["Candidates", summary.candidate_count],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-xl border border-white/10 p-3">
              <p className="text-xs text-paper/45">{label}</p>
              <p>{metric(value as number | null)}</p>
            </div>
          ))}
        </section>
      ) : null}

      {summary ? (
        <section data-testid="project-overview-secondary" className="grid gap-3 sm:grid-cols-4">
          {[
            ["Explorations", summary.explorations],
            ["Proposals", summary.proposals],
            ["Critiques", summary.critiques],
            ["Evidence References", summary.evidence_refs],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-xl border border-white/10 p-3">
              <p className="text-xs text-paper/45">{label}</p>
              <p>{metric(value as number | null)}</p>
            </div>
          ))}
        </section>
      ) : null}

      {summary ? (
        <section data-testid="project-overview-states">
          <h2 className="font-serif text-2xl text-paper">Run status</h2>
          <dl className="mt-3 grid gap-2 sm:grid-cols-3 text-sm">
            {states
              .filter(([, value]) => (value ?? 0) > 0)
              .map(([label, value]) => (
                <div key={label}>
                  <dt className="text-paper/45">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
        </section>
      ) : null}

      {activityTrend?.comparable && activityTrend.latest_delta != null ? (
        <p className="text-sm text-paper/70" data-testid="project-overview-delta">
          Activity {activityTrend.latest_direction} by {Math.abs(activityTrend.latest_delta)} recorded events.
        </p>
      ) : null}

      {chrono.length ? (
        <section data-testid="project-overview-trends">
          <h2 className="font-serif text-2xl text-paper">Project trends</h2>
          <p className="mt-1 text-xs text-paper/45">Adjacent-run changes. Direction is not scored as good or bad.</p>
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
            <Bars
              label="Memory Used"
              points={chrono.map((row) => ({
                id: row.run_id,
                value: row.memory_used,
                title: `${dateLabel(row.started_at)}: ${row.memory_used}`,
              }))}
            />
            <Bars
              label="Model Calls"
              points={chrono.map((row) => ({
                id: row.run_id,
                value: row.model_calls,
                title: `${dateLabel(row.started_at)}: ${row.model_calls}`,
              }))}
            />
            <Bars
              label="Evidence References"
              points={chrono.map((row) => ({
                id: row.run_id,
                value: row.evidence_refs,
                title: `${dateLabel(row.started_at)}: ${metric(row.evidence_refs)}`,
              }))}
            />
            <Bars
              label="Candidates"
              points={chrono.map((row) => ({
                id: row.run_id,
                value: row.candidate_count,
                title: `${dateLabel(row.started_at)}: ${row.candidate_count}`,
              }))}
            />
          </div>
        </section>
      ) : null}

      <section data-testid="project-overview-hub" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Link
          className="rounded-xl border border-white/10 p-3 text-sm"
          href={`/workspace/${projectId}/observability/drilldown`}
        >
          Drill-down
        </Link>
        <Link
          className="rounded-xl border border-white/10 p-3 text-sm"
          href={`/workspace/${projectId}/observability/investigation`}
        >
          Investigate
        </Link>
        <Link className="rounded-xl border border-white/10 p-3 text-sm" href={`/workspace/${projectId}/runs/analytics`}>
          Run Analytics
        </Link>
        <Link className="rounded-xl border border-white/10 p-3 text-sm" href={`/workspace/${projectId}/runs/history`}>
          Run History
        </Link>
        <Link
          className="rounded-xl border border-white/10 p-3 text-sm"
          href={`/workspace/${projectId}/agents/observatory`}
        >
          Agent Observatory
        </Link>
        <Link className="rounded-xl border border-white/10 p-3 text-sm" href={`/workspace/${projectId}/agents/history`}>
          Agent Historical
        </Link>
        <Link className="rounded-xl border border-white/10 p-3 text-sm" href={`/workspace/${projectId}/agents/trends`}>
          Agent Trends
        </Link>
        {hubRunId ? (
          <>
            <Link
              className="rounded-xl border border-white/10 p-3 text-sm"
              href={`/workspace/${projectId}/runs/${hubRunId}/agents/activity`}
            >
              Agent Activity
            </Link>
            <Link
              className="rounded-xl border border-white/10 p-3 text-sm"
              href={`/workspace/${projectId}/runs/${hubRunId}/agents/transparency`}
            >
              Agent Transparency
            </Link>
            <Link
              className="rounded-xl border border-white/10 p-3 text-sm"
              href={`/workspace/${projectId}/runs/${hubRunId}/agents/profile`}
            >
              Agent Profile
            </Link>
            <Link
              className="rounded-xl border border-white/10 p-3 text-sm"
              href={`/workspace/${projectId}/runs/${hubRunId}/agents/comparison`}
            >
              Agent Comparison
            </Link>
            <Link
              className="rounded-xl border border-white/10 p-3 text-sm"
              href={`/workspace/${projectId}/runs/${hubRunId}/agents/replay`}
            >
              Agent Replay
            </Link>
            <Link
              className="rounded-xl border border-white/10 p-3 text-sm"
              href={`/workspace/${projectId}/runs/${hubRunId}/compare`}
            >
              Run Comparison
            </Link>
            <Link
              className="rounded-xl border border-white/10 p-3 text-sm"
              href={`/workspace/${projectId}/runs/${hubRunId}/agents/discussion`}
            >
              Discussion
            </Link>
            <Link
              className="rounded-xl border border-white/10 p-3 text-sm"
              href={`/workspace/${projectId}/runs/${hubRunId}/agents/communications`}
            >
              Communications
            </Link>
          </>
        ) : null}
      </section>

      {!runs.length ? (
        <p className="text-sm text-paper/55" data-testid="project-overview-empty">
          No runs recorded for this project in the selected range.
        </p>
      ) : (
        <div className="overflow-x-auto" data-testid="project-overview-runs">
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
                  data-testid={`project-overview-run-${row.run_id}`}
                  className={`border-t border-white/10 ${selectedRunId === row.run_id ? "bg-white/5" : ""}`}
                  onClick={() => onSelectRun(row.run_id)}
                >
                  <td className="py-2 pr-3">
                    <div className="space-y-1">
                      <p>{row.question}</p>
                      <div className="flex flex-wrap gap-2 text-xs text-brass-400">
                        <Link href={`/workspace/${projectId}/runs/${row.run_id}/analytics`}>Run Analytics</Link>
                        <Link href={`/workspace/${projectId}/runs/${row.run_id}/compare`}>Run Comparison</Link>
                        <Link href={`/workspace/${projectId}/runs/${row.run_id}/agents`}>Agent Workspace</Link>
                        <Link href={`/workspace/${projectId}/runs/${row.run_id}/agents/replay`}>Agent Replay</Link>
                        <Link
                          href={`/workspace/${projectId}/observability/drilldown?run=${encodeURIComponent(row.run_id)}`}
                        >
                          Inspect
                        </Link>
                        <Link
                          href={buildObservabilityViewUrl(projectId, { view: "investigation", run: row.run_id })}
                        >
                          Investigate
                        </Link>
                      </div>
                    </div>
                  </td>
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
      )}

      {agents.length ? (
        <div className="overflow-x-auto" data-testid="project-overview-agents">
          <h2 className="font-serif text-2xl text-paper">Agents</h2>
          <p className="mt-1 text-xs text-paper/45">Recorded contribution. This is not a ranking or leaderboard.</p>
          <table className="mt-3 w-full min-w-[52rem] text-left text-sm">
            <thead>
              <tr className="text-xs uppercase tracking-[0.12em] text-paper/45">
                <th>Agent</th>
                <th>Runs</th>
                <th>Activity</th>
                <th>Sent</th>
                <th>Received</th>
                <th>Memory</th>
                <th>Models</th>
                <th>Execution</th>
                <th>Evidence</th>
                <th>Contribution</th>
                <th>Decision Links</th>
              </tr>
            </thead>
            <tbody>
              {agents.map((row) => (
                <tr key={row.agent_id} data-testid={`project-overview-agent-${row.agent_id}`} className="border-t border-white/10">
                  <td className="py-2 pr-3">{row.agent_id}</td>
                  <td className="py-2 pr-3">{row.run_count}</td>
                  <td className="py-2 pr-3">{row.activity_count}</td>
                  <td className="py-2 pr-3">{row.communications_sent}</td>
                  <td className="py-2 pr-3">{row.communications_received}</td>
                  <td className="py-2 pr-3">{row.memory_used}</td>
                  <td className="py-2 pr-3">{row.model_calls}</td>
                  <td className="py-2 pr-3">{metric(row.execution_duration)}</td>
                  <td className="py-2 pr-3">{metric(row.evidence_refs)}</td>
                  <td className="py-2 pr-3">{metric(row.contribution_percentage)}</td>
                  <td className="py-2 pr-3">{metric(row.decision_influence_count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {activity.length ? (
        <section data-testid="project-overview-activity">
          <h2 className="font-serif text-2xl text-paper">Recent activity</h2>
          <ol className="mt-3 space-y-2 text-sm">
            {activity.map((item) => (
              <li key={`${item.run_id}-${item.event_id ?? item.timestamp ?? item.title}`}>
                <Link
                  href={`/workspace/${projectId}/observability/drilldown?run=${encodeURIComponent(item.run_id)}${item.agent_id ? `&agent=${encodeURIComponent(item.agent_id)}` : ""}${item.event_id ? `&event=${encodeURIComponent(item.event_id)}` : ""}`}
                  className="block rounded-lg border border-white/10 px-3 py-2 hover:border-brass-500/40"
                >
                  <span className="text-xs text-paper/45">{dateLabel(item.timestamp)}</span>
                  <span className="ml-2 text-brass-400">{item.category}</span>
                  <p>{item.title}</p>
                  <p className="text-xs text-paper/45">
                    {item.agent_id ?? "—"} · {item.stage ?? "—"}
                  </p>
                </Link>
                {item.run_id ? (
                  <Link
                    href={buildObservabilityViewUrl(projectId, {
                      view: "investigation",
                      run: item.run_id,
                      agent: item.agent_id || undefined,
                      event: item.event_id || undefined,
                    })}
                    className="mt-1 inline-block text-xs text-brass-400"
                  >
                    Investigate
                  </Link>
                ) : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}
