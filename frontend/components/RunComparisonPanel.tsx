"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type Run, type RunCompareNumeric, type RunCompareResponse } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";

const METRIC_LABEL: Record<string, string> = {
  activity_total: "Activity",
  exploration: "Exploration",
  conversation: "Conversation",
  proposals: "Proposals",
  critiques: "Critiques",
  steer: "Steer",
  communications_sent: "Communications sent",
  communications_received: "Communications received",
  communications_total: "Communications",
  memory_stored: "Memory stored",
  memory_used: "Memory used",
  model_calls: "Model calls",
  model_tokens: "Tokens",
  model_cost: "Cost",
  model_latency: "Latency",
  execution_count: "Execution count",
  execution_duration: "Execution",
  evidence_refs: "Evidence refs",
  unique_evidence_refs: "Unique evidence refs",
  candidate_count: "Candidates",
  linked_candidates: "Linked candidates",
  contribution_units: "Contribution units",
  contribution_percentage: "Contribution %",
  findings: "Findings",
  impact_evidence_refs: "Impact evidence refs",
  impact_proposals: "Impact proposals",
  impact_linked_candidates: "Impact linked candidates",
};

const CARD_KEYS = [
  "activity_total",
  "communications_total",
  "model_calls",
  "memory_used",
  "execution_duration",
  "evidence_refs",
  "contribution_units",
] as const;

const STATUS_LABEL: Record<string, string> = {
  present_in_both: "Both runs",
  only_in_run_a: "Only Run A",
  only_in_run_b: "Only Run B",
};

function metric(value: number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "Not available";
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function direction(item: RunCompareNumeric | undefined): string {
  if (!item || !item.comparable || item.delta === null) return "Not comparable";
  if (item.delta > 0) return "↑ increased";
  if (item.delta < 0) return "↓ decreased";
  return "→ unchanged";
}

function percentCell(item: RunCompareNumeric | undefined): { text: string; title?: string } {
  if (!item || !item.comparable) return { text: "—" };
  if (item.percentage_change === null) {
    return {
      text: "—",
      title: "Percentage change is undefined when the previous value is zero.",
    };
  }
  return { text: String(item.percentage_change) };
}

export function RunComparisonPanel({
  projectId,
  data,
  runs,
  error,
  loading,
  connection,
  liveTick,
  selectedA,
  selectedB,
  onSelectA,
  onSelectB,
  onRetry,
  loadComparison,
}: {
  projectId: string;
  data: RunCompareResponse | null;
  runs: Run[];
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedA: string;
  selectedB: string;
  onSelectA: (runId: string) => void;
  onSelectB: (runId: string) => void;
  onRetry: () => void;
  loadComparison?: typeof api.compareRuns;
}) {
  const [liveData, setLiveData] = useState(data);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!selectedA || !selectedB || !loadComparison) return;
    void loadComparison(selectedA, selectedB).then(setLiveData).catch(() => undefined);
  }, [selectedA, selectedB, liveTick, loadComparison]);

  const resolved = liveData ?? data;

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="compare-loading">
        Loading run comparison…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="compare-error">
        <p className="text-sm text-clay">{error}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }

  const otherRuns = runs.filter((row) => row.id !== selectedA);

  return (
    <div className="space-y-8" data-testid="compare-panel">
      <p className="max-w-3xl text-sm text-paper/70">
        Compare recorded observability metrics between two runs.
      </p>
      <div className="flex flex-wrap gap-4">
        <label className="text-sm text-paper/70">
          Run A
          <select
            aria-label="Run A"
            className="ml-2 rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            value={selectedA}
            onChange={(event) => onSelectA(event.target.value)}
          >
            {runs.map((row) => (
              <option key={row.id} value={row.id}>
                {row.query}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-paper/70">
          Run B
          <select
            aria-label="Run B"
            className="ml-2 rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            value={selectedB}
            onChange={(event) => onSelectB(event.target.value)}
          >
            <option value="">Select a run</option>
            {otherRuns.map((row) => (
              <option key={row.id} value={row.id}>
                {row.query}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!selectedB || otherRuns.length === 0 ? (
        <p className="text-sm text-paper/55" data-testid="compare-empty">
          No second run available to compare in this project.
        </p>
      ) : null}

      {resolved ? (
        <>
          <div className="flex flex-wrap gap-3 text-sm">
            <span data-testid="compare-live-a">
              {resolved.run_a.live ? "● Live" : resolved.run_a.terminal ? "Run completed" : resolved.run_a.state}
            </span>
            <span data-testid="compare-live-b">
              {resolved.run_b.live ? "● Live" : resolved.run_b.terminal ? "Run completed" : resolved.run_b.state}
            </span>
            {connection === "closed" ? <span>Run completed</span> : null}
          </div>
          <section data-testid="compare-summary" className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs text-paper/45">Run A duration</p>
              <p>{metric(resolved.run_a.duration)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs text-paper/45">Run B duration</p>
              <p>{metric(resolved.run_b.duration)}</p>
            </div>
            {CARD_KEYS.map((key) => {
              const item = resolved.metrics[key];
              return (
                <div key={key} className="rounded-xl border border-white/10 p-3" data-testid={`compare-card-${key}`}>
                  <p className="text-xs text-paper/45">{METRIC_LABEL[key] || key}</p>
                  <p>
                    {metric(item?.run_a_value)} → {metric(item?.run_b_value)}
                  </p>
                  <p className="text-xs text-paper/55">{direction(item)}</p>
                </div>
              );
            })}
          </section>

          <div className="overflow-x-auto" data-testid="compare-table">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-[0.12em] text-paper/45">
                  <th>Metric</th>
                  <th>Run A</th>
                  <th>Run B</th>
                  <th>Change</th>
                  <th>% Change</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(resolved.metrics).map(([key, item]) => {
                  const pct = percentCell(item);
                  return (
                    <tr key={key} className="border-t border-white/10" data-testid={`compare-metric-${key}`}>
                      <td className="py-2 pr-3">{METRIC_LABEL[key] || key}</td>
                      <td className="py-2 pr-3">{metric(item.run_a_value)}</td>
                      <td className="py-2 pr-3">{metric(item.run_b_value)}</td>
                      <td className="py-2 pr-3">
                        {item.comparable && item.delta !== null ? signed(item.delta) : "Not comparable"}
                      </td>
                      <td className="py-2 pr-3" title={pct.title}>
                        {pct.text}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <section data-testid="compare-agents">
            <h2 className="font-serif text-2xl text-paper">Agent comparison</h2>
            <table className="mt-3 w-full min-w-[48rem] text-left text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-[0.12em] text-paper/45">
                  <th>Agent</th>
                  <th>Status</th>
                  <th>Activity</th>
                  <th>Communications</th>
                  <th>Memory Used</th>
                  <th>Model Calls</th>
                  <th>Evidence</th>
                  <th>Contribution Units</th>
                </tr>
              </thead>
              <tbody>
                {resolved.agents.map((row) => (
                  <tr key={row.agent_id} className="border-t border-white/10" data-testid={`compare-agent-${row.agent_id}`}>
                    <td className="py-2 pr-3">{row.agent_id}</td>
                    <td className="py-2 pr-3">{STATUS_LABEL[row.status] || row.status}</td>
                    <td className="py-2 pr-3">
                      {metric(row.metrics.activity?.run_a_value)} → {metric(row.metrics.activity?.run_b_value)}
                    </td>
                    <td className="py-2 pr-3">
                      {metric(row.metrics.communications?.run_a_value)} → {metric(row.metrics.communications?.run_b_value)}
                    </td>
                    <td className="py-2 pr-3">
                      {metric(row.metrics.memory_used?.run_a_value)} → {metric(row.metrics.memory_used?.run_b_value)}
                    </td>
                    <td className="py-2 pr-3">
                      {metric(row.metrics.model_calls?.run_a_value)} → {metric(row.metrics.model_calls?.run_b_value)}
                    </td>
                    <td className="py-2 pr-3">
                      {metric(row.metrics.evidence_refs?.run_a_value)} → {metric(row.metrics.evidence_refs?.run_b_value)}
                    </td>
                    <td className="py-2 pr-3">
                      {metric(row.metrics.contribution_units?.run_a_value)} → {metric(row.metrics.contribution_units?.run_b_value)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section data-testid="compare-changes" className="space-y-4">
            <h2 className="font-serif text-2xl text-paper">What changed</h2>
            {resolved.summary.metrics_increased.length ? (
              <div data-testid="compare-increased">
                <h3 className="text-sm uppercase tracking-[0.14em] text-brass-400">Increased</h3>
                <ul className="mt-2 list-disc pl-5 text-sm">
                  {resolved.summary.metrics_increased.map((key) => {
                    const item = resolved.metrics[key];
                    if (!item) return null;
                    return (
                      <li key={key}>
                        {METRIC_LABEL[key] || key}: {metric(item.run_a_value)} → {metric(item.run_b_value)} (
                        {item.delta !== null ? signed(item.delta) : "Not comparable"})
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            {resolved.summary.metrics_decreased.length ? (
              <div data-testid="compare-decreased">
                <h3 className="text-sm uppercase tracking-[0.14em] text-brass-400">Decreased</h3>
                <ul className="mt-2 list-disc pl-5 text-sm">
                  {resolved.summary.metrics_decreased.map((key) => {
                    const item = resolved.metrics[key];
                    if (!item) return null;
                    return (
                      <li key={key}>
                        {METRIC_LABEL[key] || key}: {metric(item.run_a_value)} → {metric(item.run_b_value)} (
                        {item.delta !== null ? signed(item.delta) : "Not comparable"})
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            {resolved.summary.metrics_unchanged.length ? (
              <div data-testid="compare-unchanged">
                <h3 className="text-sm uppercase tracking-[0.14em] text-brass-400">Unchanged</h3>
                <ul className="mt-2 list-disc pl-5 text-sm">
                  {resolved.summary.metrics_unchanged.map((key) => {
                    const item = resolved.metrics[key];
                    if (!item) return null;
                    return (
                      <li key={key}>
                        {METRIC_LABEL[key] || key}: {metric(item.run_a_value)} → {metric(item.run_b_value)}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            {resolved.summary.metrics_not_comparable.length ? (
              <div data-testid="compare-not-comparable">
                <h3 className="text-sm uppercase tracking-[0.14em] text-brass-400">Not comparable</h3>
                <ul className="mt-2 list-disc pl-5 text-sm">
                  {resolved.summary.metrics_not_comparable.map((key) => {
                    const item = resolved.metrics[key];
                    if (!item) return null;
                    const side =
                      item.run_a_value === null
                        ? "unavailable in Run A"
                        : item.run_b_value === null
                          ? "unavailable in Run B"
                          : "not comparable";
                    return (
                      <li key={key}>
                        {METRIC_LABEL[key] || key}: {side}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </section>

          <div data-testid="compare-links" className="flex flex-wrap gap-4 text-sm">
            <div>
              <p className="text-xs text-paper/45">Run A</p>
              <Link href={`/workspace/${projectId}/runs/${resolved.run_a.run_id}/analytics`}>Analytics</Link>
              {" · "}
              <Link href={`/workspace/${projectId}/runs/${resolved.run_a.run_id}/agents`}>Agents</Link>
              {" · "}
              <Link href={`/workspace/${projectId}/runs/${resolved.run_a.run_id}/agents/replay`}>Replay</Link>
              {" · "}
              <Link href={`/workspace/${projectId}/runs/${resolved.run_a.run_id}/agents/discussion`}>Discussion</Link>
              {" · "}
              <Link href={`/workspace/${projectId}/runs/${resolved.run_a.run_id}/agents/comparison`}>Comparison</Link>
            </div>
            <div>
              <p className="text-xs text-paper/45">Run B</p>
              <Link href={`/workspace/${projectId}/runs/${resolved.run_b.run_id}/analytics`}>Analytics</Link>
              {" · "}
              <Link href={`/workspace/${projectId}/runs/${resolved.run_b.run_id}/agents`}>Agents</Link>
              {" · "}
              <Link href={`/workspace/${projectId}/runs/${resolved.run_b.run_id}/agents/replay`}>Replay</Link>
              {" · "}
              <Link href={`/workspace/${projectId}/runs/${resolved.run_b.run_id}/agents/discussion`}>Discussion</Link>
              {" · "}
              <Link href={`/workspace/${projectId}/runs/${resolved.run_b.run_id}/agents/comparison`}>Comparison</Link>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
