"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  api,
  type ProjectAgentObservatoryResponse,
  type ProjectObservatoryRunRow,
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

function runEvidence(row: ProjectObservatoryRunRow): number | null {
  const values = row.agent_metrics
    .map((cell) => cell.evidence_refs)
    .filter((value): value is number => value !== null);
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0);
}

function statusNote(row: ProjectObservatoryRunRow): string | null {
  if (row.live) return null;
  if (row.status === "FAILED") return "Run failed";
  if (row.status === "SYNTHESIZING" || row.status === "DEGRADED_COMPLETE") return "Run completed";
  return null;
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
    <div data-testid={`observatory-trend-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
      <p className="text-xs uppercase tracking-[0.14em] text-brass-400">{label}</p>
      <p className="mt-1 text-[11px] text-paper/40">Counts only — not a quality score.</p>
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

export function ProjectAgentObservatory({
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
  onRunPage,
  onAgentPage,
  loadObservatory,
}: {
  projectId: string;
  data: ProjectAgentObservatoryResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedRunId?: string;
  onSelectRun?: (runId: string) => void;
  onRetry: () => void;
  onSort?: (sortBy: string, order: "asc" | "desc") => void;
  onRunPage?: (offset: number) => void;
  onAgentPage?: (offset: number) => void;
  loadObservatory?: typeof api.getProjectAgentObservatory;
}) {
  const [liveData, setLiveData] = useState(data);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !loadObservatory) return;
    void loadObservatory(projectId).then(setLiveData).catch(() => undefined);
  }, [projectId, liveTick, loadObservatory]);

  const resolved = liveData ?? data;
  const runs = useMemo(() => {
    const seen = new Set<string>();
    const out: ProjectObservatoryRunRow[] = [];
    for (const row of resolved?.runs.items ?? []) {
      if (seen.has(row.run_id)) continue;
      seen.add(row.run_id);
      out.push(row);
    }
    return out;
  }, [resolved]);

  const selected = runs.find((row) => row.run_id === selectedRunId) ?? runs[0] ?? null;
  const agentColumns = useMemo(() => {
    const ids: string[] = [];
    for (const run of runs) {
      for (const cell of run.agent_metrics) {
        if (!ids.includes(cell.agent_id)) ids.push(cell.agent_id);
      }
    }
    return ids;
  }, [runs]);

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="observatory-loading">
        Loading project observatory…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="observatory-error">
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
  const empty = (summary?.run_count ?? 0) === 0 && (summary?.agent_count ?? 0) === 0;

  return (
    <section className="space-y-8" data-testid="project-agent-observatory">
      {connection === "interrupted" ? (
        <p className="text-sm text-clay">Live connection interrupted. Reconnecting…</p>
      ) : null}

      <aside
        className="rounded-xl border border-white/10 bg-ink-800/60 p-4 text-sm text-paper/70"
        data-testid="observatory-banner"
      >
        These metrics describe observable participation and recorded relationships. They do not
        measure intelligence, reasoning quality, or agent value.
      </aside>

      {empty ? (
        <p className="text-sm text-paper/55" data-testid="observatory-empty">
          No runs or agents recorded for this project yet.
        </p>
      ) : null}

      {summary ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="observatory-summary">
          {[
            ["Runs", summary.run_count],
            ["Agents", summary.agent_count],
            ["Completed Runs", summary.completed_run_count],
            ["Activity Events", summary.total_activity_events],
            ["Communications", summary.total_communications],
            ["Memory Used", summary.total_memory_used],
            ["Model Calls", summary.total_model_calls],
            ["Evidence References", metric(summary.total_evidence_refs)],
          ].map(([label, value]) => (
            <article key={String(label)} className="rounded-xl border border-white/10 p-4">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">{label}</p>
              <p className="mt-2 font-serif text-2xl text-paper">{value}</p>
            </article>
          ))}
        </div>
      ) : null}

      {resolved && !empty ? (
        <>
          <section className="grid gap-4 sm:grid-cols-2" data-testid="observatory-trends">
            <Trend
              label="Activity across runs"
              points={runs.map((row) => ({
                id: row.run_id,
                value: row.agent_metrics.reduce((sum, cell) => sum + cell.activity, 0),
              }))}
            />
            <Trend
              label="Communications across runs"
              points={runs.map((row) => ({
                id: row.run_id,
                value: row.agent_metrics.reduce((sum, cell) => sum + cell.communications, 0),
              }))}
            />
            <Trend
              label="Memory usage across runs"
              points={runs.map((row) => ({
                id: row.run_id,
                value: row.agent_metrics.reduce((sum, cell) => sum + cell.memory_used, 0),
              }))}
            />
            <Trend
              label="Model calls across runs"
              points={runs.map((row) => ({
                id: row.run_id,
                value: row.agent_metrics.reduce((sum, cell) => sum + cell.model_calls, 0),
              }))}
            />
            <Trend
              label="Evidence references across runs"
              points={runs.map((row) => ({ id: row.run_id, value: runEvidence(row) }))}
            />
          </section>

          <div className="flex flex-wrap gap-3 text-sm" data-testid="observatory-controls">
            <label className="flex items-center gap-2">
              <span className="text-paper/50">Sort by</span>
              <select
                aria-label="Sort observatory"
                className="rounded-md border border-white/15 bg-ink-900 px-2 py-1"
                value={resolved.sort_by}
                onChange={(event) => onSort?.(event.target.value, resolved.order as "asc" | "desc")}
              >
                <option value="started_at">Date</option>
                <option value="activity">Activity</option>
                <option value="communications">Communications</option>
                <option value="memory_used">Memory used</option>
                <option value="model_calls">Model calls</option>
                <option value="evidence_refs">Evidence</option>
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
              disabled={resolved.runs.offset <= 0}
              onClick={() => onRunPage?.(Math.max(0, resolved.runs.offset - resolved.runs.limit))}
            >
              Previous
            </button>
            <button
              type="button"
              className="rounded-full border border-white/15 px-3 py-1"
              disabled={resolved.runs.offset + runs.length >= resolved.runs.total}
              onClick={() => onRunPage?.(resolved.runs.offset + resolved.runs.limit)}
            >
              Next
            </button>
            <button
              type="button"
              className="rounded-full border border-white/15 px-3 py-1"
              disabled={resolved.agents.offset <= 0}
              onClick={() =>
                onAgentPage?.(Math.max(0, resolved.agents.offset - resolved.agents.limit))
              }
            >
              Previous agents
            </button>
            <button
              type="button"
              className="rounded-full border border-white/15 px-3 py-1"
              disabled={
                resolved.agents.offset + resolved.agents.items.length >= resolved.agents.total
              }
              onClick={() => onAgentPage?.(resolved.agents.offset + resolved.agents.limit)}
            >
              Next agents
            </button>
          </div>

          <div className="overflow-x-auto" data-testid="observatory-agent-table">
            <table className="w-full min-w-[52rem] text-sm">
              <thead>
                <tr className="text-left text-xs text-paper/45">
                  <th className="font-normal">Agent</th>
                  <th className="font-normal text-right">Runs</th>
                  <th className="font-normal text-right">Activity</th>
                  <th className="font-normal text-right">Communications</th>
                  <th className="font-normal text-right">Memory Used</th>
                  <th className="font-normal text-right">Model Calls</th>
                  <th className="font-normal">Evidence</th>
                  <th className="font-normal">Contribution %</th>
                  <th className="font-normal">Decision Influence</th>
                </tr>
              </thead>
              <tbody>
                {resolved.agents.items.map((row) => {
                  const selectedRole =
                    selected?.agent_metrics.find((cell) => cell.agent_id === row.agent_id)?.role ??
                    null;
                  return (
                    <tr key={row.agent_id} data-testid={`observatory-agent-${row.agent_id}`}>
                      <td className="py-2">
                        <Link
                          href={`/workspace/${projectId}/agents/history?agent=${encodeURIComponent(row.agent_id)}`}
                          className="text-sage underline"
                        >
                          {row.agent_id}
                        </Link>
                        {selectedRole ? (
                          <p className="text-[11px] text-paper/45">Role in selected run: {selectedRole}</p>
                        ) : null}
                      </td>
                      <td className="text-right">{row.run_count}</td>
                      <td className="text-right">{row.activity.total}</td>
                      <td className="text-right">
                        {row.communications.sent + row.communications.received}
                      </td>
                      <td className="text-right">{row.memory.used}</td>
                      <td className="text-right">{row.model.calls}</td>
                      <td>{metric(row.evidence.unique_refs)}</td>
                      <td>
                        {row.contribution.average_percentage === null
                          ? "Not available"
                          : `${row.contribution.average_percentage}%`}
                      </td>
                      <td>{metric(row.impact.decision_influence_count)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="overflow-x-auto" data-testid="observatory-matrix">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="text-left text-xs text-paper/45">
                  <th className="font-normal">Run</th>
                  {agentColumns.map((agentId) => (
                    <th key={agentId} className="font-normal">
                      {agentId}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {runs.map((row) => (
                  <tr key={row.run_id} data-testid={`observatory-matrix-${row.run_id}`}>
                    <td className="py-2 align-top">
                      <p>{row.question}</p>
                      <p className="text-[11px] text-paper/45">{row.status}</p>
                    </td>
                    {agentColumns.map((agentId) => {
                      const cell = row.agent_metrics.find((item) => item.agent_id === agentId);
                      return (
                        <td
                          key={`${row.run_id}-${agentId}`}
                          className="align-top text-xs text-paper/80"
                        >
                          {cell ? (
                            <div>
                              <p>Activity: {cell.activity}</p>
                              <p>Comms: {cell.communications}</p>
                              <p>Memory: {cell.memory_used}</p>
                            </div>
                          ) : (
                            <span className="text-paper/30">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <section className="space-y-3 rounded-xl border border-white/10 p-4" data-testid="observatory-run-filter">
            <label className="flex max-w-xl items-center gap-2 text-sm">
              <span className="text-paper/50">Select run</span>
              <select
                aria-label="Select run"
                className="flex-1 rounded-md border border-white/15 bg-ink-900 px-2 py-1"
                value={selected?.run_id ?? ""}
                onChange={(event) => onSelectRun?.(event.target.value)}
              >
                {runs.map((row) => (
                  <option key={row.run_id} value={row.run_id}>
                    {row.question}
                  </option>
                ))}
              </select>
            </label>
            {selected ? (
              <div data-testid={`observatory-run-${selected.run_id}`}>
                {selected.live ? (
                  <p className="text-xs text-brass-400" data-testid="observatory-live">
                    ● Live
                  </p>
                ) : null}
                {statusNote(selected) ? (
                  <p className="text-xs text-paper/55" data-testid="observatory-run-state">
                    {statusNote(selected)}
                  </p>
                ) : (
                  <p className="text-xs text-paper/55" data-testid="observatory-run-state">
                    {selected.status}
                  </p>
                )}
                <p className="mt-2 text-paper">{selected.question}</p>
                <p className="text-sm text-paper/55">Status: {selected.status}</p>
                <p className="text-sm text-paper/55">Date: {dateLabel(selected.started_at)}</p>
                <ul className="mt-3 space-y-2 text-sm">
                  {selected.agent_metrics.map((cell) => (
                    <li key={cell.agent_id}>
                      {cell.agent_id}
                      {cell.role ? ` · ${cell.role}` : ""} — Activity {cell.activity}, Comms{" "}
                      {cell.communications}, Memory {cell.memory_used}, Model {cell.model_calls},
                      Evidence {metric(cell.evidence_refs)}, Contribution{" "}
                      {metric(cell.contribution_percentage)}
                      {cell.contribution_percentage !== null ? "%" : ""}, Impact{" "}
                      {metric(cell.decision_influence)}
                    </li>
                  ))}
                </ul>
                <nav className="mt-4 flex flex-wrap gap-3 text-sm" data-testid="observatory-run-links">
                  {[
                    ["Overview", ""],
                    ["Agents", "/agents"],
                    ["Communications", "/agents/communications"],
                    ["Discussion", "/agents/discussion"],
                    ["Analytics", "/analytics"],
                  ].map(([label, suffix]) => (
                    <Link
                      key={label}
                      href={`/workspace/${projectId}/runs/${selected.run_id}${suffix}`}
                      className="underline"
                    >
                      {label}
                    </Link>
                  ))}
                </nav>
              </div>
            ) : null}
          </section>
        </>
      ) : null}
    </section>
  );
}
