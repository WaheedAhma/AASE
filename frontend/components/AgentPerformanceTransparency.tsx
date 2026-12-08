"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type AgentPerformanceTransparencyResponse, type PerformanceComparisonRow } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { buildObservabilityViewUrl, type ObservabilityViewState } from "@/lib/observabilityView";

function metric(value: number | boolean | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Not available for this run";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function connectionCopy(connection?: ConnectionStatus, live?: boolean, terminal?: boolean): string | null {
  if (connection === "interrupted") return "Connection interrupted";
  if (connection === "restored") return "Live updates restored";
  if (live) return "● Live";
  if (terminal) return "Run completed";
  return null;
}

function mapError(message: string | null | undefined): string {
  const raw = (message || "").toLowerCase();
  if (raw.includes("project not found")) return "Project not found.";
  if (raw.includes("run not found")) return "Run not found.";
  if (raw.includes("agent not found")) return "Agent not found.";
  if (raw.includes("event not found")) return "Event not found for this agent.";
  return message || "Unable to load agent performance.";
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function columnAvailable(rows: PerformanceComparisonRow[], key: keyof PerformanceComparisonRow): boolean {
  return rows.some((row) => row[key] !== null && row[key] !== undefined);
}

export function AgentPerformanceTransparency({
  projectId,
  runId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedAgentId,
  selectedEventId,
  viewState,
  origin,
  onSelectAgent,
  onSelectEvent,
  onRetry,
  onResetView,
  onClearSelection,
  loadPerformance,
}: {
  projectId: string;
  runId: string;
  data: AgentPerformanceTransparencyResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedAgentId?: string;
  selectedEventId?: string;
  viewState?: ObservabilityViewState;
  origin?: string;
  onSelectAgent: (agentId: string) => void;
  onSelectEvent: (eventId: string | null, agentId?: string | null) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onClearSelection?: () => void;
  loadPerformance?: typeof api.getAgentPerformanceTransparency;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadPerformance) return;
    void loadPerformance(projectId, runId, {
      agent_id: selectedAgentId || undefined,
      event_id: selectedEventId || undefined,
    })
      .then(setLiveData)
      .catch(() => undefined);
  }, [projectId, runId, selectedAgentId, selectedEventId, liveTick, loadPerformance]);

  const resolved = liveData ?? data;
  const total = resolved?.comparison.length ?? 0;
  useEffect(() => {
    if (seen.current == null) {
      seen.current = total;
      return;
    }
    seen.current = total;
  }, [total, liveTick]);

  const shareHref = useMemo(
    () =>
      buildObservabilityViewUrl(
        projectId,
        {
          ...(viewState || {}),
          view: "performance",
          run: runId,
          agent: selectedAgentId,
          event: selectedEventId,
        },
        origin ?? (typeof window !== "undefined" ? window.location.origin : undefined),
      ),
    [origin, projectId, runId, selectedAgentId, selectedEventId, viewState],
  );

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="performance-loading">
        Loading agent performance…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="performance-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="performance-empty">
        Select an agent to inspect performance.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const overview = asRecord(resolved.overview);
  const contribution = asRecord(resolved.contribution);
  const impact = asRecord(resolved.impact);
  const decision = asRecord(impact.decision);
  const breakdown = asRecord(resolved.breakdown);
  const execution = asRecord(breakdown.execution);
  const research = asRecord(breakdown.research);
  const memory = asRecord(breakdown.memory);
  const communication = asRecord(breakdown.communication);
  const decisionBreak = asRecord(breakdown.decision);
  const configuration = resolved.configuration;
  const comparison = resolved.comparison;
  const showActivity = columnAvailable(comparison, "activity_count");
  const showComm = columnAvailable(comparison, "communications_sent") || columnAvailable(comparison, "communications_received");
  const showMemory = columnAvailable(comparison, "memory_stored") || columnAvailable(comparison, "memory_used");
  const showResearch = columnAvailable(comparison, "exploration_count");
  const showContrib = columnAvailable(comparison, "contribution_units") || columnAvailable(comparison, "contribution_percentage");
  const showImpact = comparison.some((row) => row.decision_influence !== null && row.decision_influence !== undefined);
  const crumbs = [
    { label: "Project", href: `/workspace/${projectId}/observability` },
    { label: "Run", href: `/workspace/${projectId}/runs/${runId}/analytics` },
    {
      label: "Agent",
      href: selectedAgentId
        ? `/workspace/${projectId}/runs/${runId}/agents/profile?agent=${encodeURIComponent(selectedAgentId)}`
        : `/workspace/${projectId}/runs/${runId}/agents`,
    },
    {
      label: "Performance",
      href: buildObservabilityViewUrl(projectId, { view: "performance", run: runId, agent: selectedAgentId }),
    },
  ];

  return (
    <div className="space-y-8" data-testid="performance-workspace">
      <header className="space-y-3">
        <h2 className="font-serif text-3xl text-paper">Agent Performance</h2>
        <p className="text-sm text-paper/70">Run: {run.run_id}</p>
        <p className="text-sm text-paper/70">State: {run.state}</p>
        {liveBanner ? (
          <p className="text-sm text-paper/70" data-testid="performance-live">
            {liveBanner}
          </p>
        ) : null}
        <p className="max-w-3xl text-sm text-paper/70">{resolved.note}</p>
        {resolved.live ? <p className="text-sm text-paper/70">{resolved.live_note}</p> : null}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-full border border-white/15 px-3 py-1 text-sm"
            aria-label="Share View"
            onClick={() => {
              void copyText(shareHref).then((ok) => {
                if (ok) {
                  setShareStatus("View link copied");
                  setManualUrl(null);
                } else {
                  setShareStatus("Unable to copy view link");
                  setManualUrl(shareHref);
                }
              });
            }}
          >
            Share View
          </button>
          <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" aria-label="Reset View" onClick={() => onResetView?.()}>
            Reset View
          </button>
          <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" aria-label="Clear Selection" onClick={() => onClearSelection?.()}>
            Clear Selection
          </button>
        </div>
        {shareStatus ? (
          <p className="text-sm text-paper/70" role="status" data-testid="performance-share-status">
            {shareStatus}
          </p>
        ) : null}
        {manualUrl ? (
          <label className="block text-sm text-paper/70">
            Copy URL manually
            <textarea aria-label="Copy URL manually" className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2 text-xs" readOnly value={manualUrl} data-testid="performance-manual-url" />
          </label>
        ) : null}
      </header>

      <nav className="flex flex-wrap items-center gap-2 text-sm" data-testid="performance-breadcrumbs" aria-label="Performance">
        {crumbs.map((crumb, index) => (
          <span key={crumb.href} className="flex items-center gap-2">
            {index > 0 ? <span className="text-paper/35">→</span> : null}
            <Link href={crumb.href} className="text-brass-400 hover:text-paper">
              {crumb.label}
            </Link>
          </span>
        ))}
      </nav>

      {resolved.agents.length ? (
        <section className="space-y-2" data-testid="performance-agents">
          <h3 className="font-serif text-xl text-paper">Agents</h3>
          <div className="flex flex-wrap gap-2">
            {resolved.agents.map((agent) => (
              <button
                key={agent.agent_id}
                type="button"
                className={`rounded-full border px-3 py-1 text-sm ${selectedAgentId === agent.agent_id ? "border-brass-500 text-paper" : "border-white/15 text-paper/70"}`}
                onClick={() => onSelectAgent(agent.agent_id)}
              >
                {agent.agent_id}
                {agent.role ? ` · ${agent.role}` : ""}
                {agent.activity_count != null ? ` · ${agent.activity_count} activities` : ""}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <p className="text-sm text-paper/55">{resolved.empty_agents}</p>
      )}

      {!selectedAgentId ? (
        <p className="text-sm text-paper/70" data-testid="performance-select">
          {resolved.empty_state || resolved.empty_select}
        </p>
      ) : (
        <>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="performance-summary">
            <article className="rounded-xl border border-white/10 p-4">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Activity</p>
              <p className="mt-2 font-serif text-2xl text-paper">{metric(overview.activity_count as number | null)}</p>
            </article>
            <article className="rounded-xl border border-white/10 p-4">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Contribution units</p>
              <p className="mt-2 font-serif text-2xl text-paper">{metric(overview.contribution_units as number | null)}</p>
            </article>
            <article className="rounded-xl border border-white/10 p-4">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Contribution percentage</p>
              <p className="mt-2 font-serif text-2xl text-paper">{metric(overview.contribution_percentage as number | null)}</p>
            </article>
            <article className="rounded-xl border border-white/10 p-4">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Observable impact</p>
              <p className="mt-2 font-serif text-2xl text-paper">{metric(overview.decision_influence as boolean | null)}</p>
            </article>
          </section>

          <section className="rounded-xl border border-white/10 p-4 space-y-2" data-testid="performance-score">
            <h3 className="font-serif text-xl text-paper">Performance score</h3>
            <p className="text-sm text-paper/70">{resolved.score_unavailable}</p>
            <p className="text-sm text-paper/70">Provider: {metric(configuration?.provider)}</p>
            <p className="text-sm text-paper/70">Temperature: {metric(configuration?.temperature)}</p>
            <p className="text-sm text-paper/70">Model: {metric(configuration?.model_identifier)}</p>
          </section>

          <section className="rounded-xl border border-white/10 p-4 space-y-2" data-testid="performance-contribution">
            <h3 className="font-serif text-xl text-paper">Contribution</h3>
            <p className="text-sm text-paper/70">{resolved.contribution_note}</p>
            {resolved.empty_contribution_state ? <p className="text-sm text-paper/70">{resolved.empty_contribution_state}</p> : null}
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-paper/45">Units</dt>
                <dd>{metric(contribution.contribution_units as number | null)}</dd>
              </div>
              <div>
                <dt className="text-paper/45">Percentage</dt>
                <dd>{metric(contribution.contribution_percentage as number | null)}</dd>
              </div>
            </dl>
            {resolved.percentage_note ? <p className="text-sm text-paper/70">{resolved.percentage_note}</p> : null}
          </section>

          <section className="rounded-xl border border-white/10 p-4 space-y-2" data-testid="performance-impact">
            <h3 className="font-serif text-xl text-paper">Observable impact</h3>
            <p className="text-sm text-paper/70">{resolved.impact_note}</p>
            {resolved.empty_impact_state ? <p className="text-sm text-paper/70">{resolved.empty_impact_state}</p> : null}
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-paper/45">Decision influence</dt>
                <dd>{metric(decision.decision_influence as boolean | null)}</dd>
              </div>
              <div>
                <dt className="text-paper/45">Related observable records</dt>
                <dd>{metric(decision.linked_candidate_count as number | null)}</dd>
              </div>
            </dl>
            <p className="text-sm text-paper/70">{typeof decision.explanation === "string" ? decision.explanation : ""}</p>
          </section>

          <section className="grid gap-4 lg:grid-cols-2" data-testid="performance-breakdown">
            <article className="rounded-xl border border-white/10 p-4 space-y-1">
              <h3 className="font-serif text-xl text-paper">Execution</h3>
              <p className="text-sm text-paper/70">Count: {metric(execution.execution_count as number | null)}</p>
              <p className="text-sm text-paper/70">Model calls: {metric(execution.model_calls as number | null)}</p>
              <p className="text-sm text-paper/70">Run duration: {metric(execution.run_duration as number | null)}</p>
            </article>
            <article className="rounded-xl border border-white/10 p-4 space-y-1">
              <h3 className="font-serif text-xl text-paper">Research</h3>
              <p className="text-sm text-paper/70">Research activity: {metric(research.research_activity as number | null)}</p>
              <p className="text-sm text-paper/70">Evidence references: {metric(research.evidence_references as number | null)}</p>
            </article>
            <article className="rounded-xl border border-white/10 p-4 space-y-1">
              <h3 className="font-serif text-xl text-paper">Memory</h3>
              <p className="text-sm text-paper/70">Stored: {metric(memory.stored as number | null)}</p>
              <p className="text-sm text-paper/70">Retrieved: {metric(memory.retrieved as number | null)}</p>
              <p className="text-sm text-paper/70">Used: {metric(memory.used as number | null)}</p>
            </article>
            <article className="rounded-xl border border-white/10 p-4 space-y-1">
              <h3 className="font-serif text-xl text-paper">Communication</h3>
              <p className="text-sm text-paper/70">Sent: {metric(communication.sent as number | null)}</p>
              <p className="text-sm text-paper/70">Received: {metric(communication.received as number | null)}</p>
              <p className="text-sm text-paper/70">Total: {metric(communication.total as number | null)}</p>
            </article>
            <article className="rounded-xl border border-white/10 p-4 space-y-1 lg:col-span-2">
              <h3 className="font-serif text-xl text-paper">Decision participation</h3>
              <p className="text-sm text-paper/70">Proposals: {metric(decisionBreak.proposals as number | null)}</p>
              <p className="text-sm text-paper/70">Critiques: {metric(decisionBreak.critiques as number | null)}</p>
              <p className="text-sm text-paper/70">Votes: {metric(decisionBreak.votes as number | null)}</p>
            </article>
          </section>

          {resolved.empty_performance_state ? (
            <p className="text-sm text-paper/70" data-testid="performance-empty-agent">
              {resolved.empty_performance_state}
            </p>
          ) : null}

          {resolved.selected_event ? (
            <section className="rounded-xl border border-white/10 p-4 space-y-2" data-testid="performance-event">
              <h3 className="font-serif text-xl text-paper">Selected event</h3>
              <button
                type="button"
                className="text-left text-sm text-brass-400"
                onClick={() => onSelectEvent(resolved.selected_event?.event_id || null, selectedAgentId)}
              >
                Event ID: {resolved.selected_event.event_id}
              </button>
              <p className="text-sm text-paper/70">Type: {metric(resolved.selected_event.event_type)}</p>
              <p className="text-sm text-paper/70">Stage: {metric(resolved.selected_event.stage)}</p>
              <p className="text-sm text-paper/55">{resolved.event_note}</p>
            </section>
          ) : selectedEventId ? (
            <p className="text-sm text-paper/70">Event {selectedEventId}</p>
          ) : null}
        </>
      )}

      <section className="space-y-3" data-testid="performance-comparison">
        <h3 className="font-serif text-xl text-paper">Agent comparison</h3>
        <p className="text-sm text-paper/70">{resolved.comparison_note_text || resolved.comparison_note}</p>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="text-paper/45">
                <th className="py-2 pr-4">Agent</th>
                {showActivity ? <th className="py-2 pr-4">Activity</th> : null}
                {showComm ? <th className="py-2 pr-4">Communication</th> : null}
                {showMemory ? <th className="py-2 pr-4">Memory</th> : null}
                {showResearch ? <th className="py-2 pr-4">Research</th> : null}
                {showContrib ? <th className="py-2 pr-4">Contribution</th> : null}
                {showImpact ? <th className="py-2 pr-4">Impact</th> : null}
              </tr>
            </thead>
            <tbody>
              {comparison.map((row) => {
                const selected = row.agent_id === selectedAgentId;
                const comm =
                  row.communications_sent == null && row.communications_received == null
                    ? null
                    : (row.communications_sent || 0) + (row.communications_received || 0);
                return (
                  <tr
                    key={row.agent_id}
                    className={selected ? "border-l-2 border-brass-500 bg-white/5" : "border-t border-white/10"}
                    data-selected={selected ? "true" : "false"}
                  >
                    <td className="py-2 pr-4">
                      <button type="button" className="text-left text-brass-400" onClick={() => onSelectAgent(row.agent_id)}>
                        {row.agent_id}
                      </button>
                    </td>
                    {showActivity ? <td className="py-2 pr-4">{metric(row.activity_count)}</td> : null}
                    {showComm ? <td className="py-2 pr-4">{metric(comm)}</td> : null}
                    {showMemory ? <td className="py-2 pr-4">{metric(row.memory_stored)}</td> : null}
                    {showResearch ? <td className="py-2 pr-4">{metric(row.exploration_count)}</td> : null}
                    {showContrib ? <td className="py-2 pr-4">{metric(row.contribution_units)}</td> : null}
                    {showImpact ? <td className="py-2 pr-4">{metric(row.decision_influence)}</td> : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-white/10 p-4 space-y-2" data-testid="performance-result">
        <h3 className="font-serif text-xl text-paper">Final run result</h3>
        <p className="text-sm text-paper/70">{resolved.final_result?.status || "Not available yet"}</p>
        <p className="text-sm text-paper/70">{resolved.result_note}</p>
        {resolved.final_result?.href ? (
          <Link href={resolved.final_result.href} className="text-sm text-brass-400">
            Final Run Result
          </Link>
        ) : null}
      </section>

      {(resolved.related_links || []).length ? (
        <nav className="flex flex-wrap gap-3 text-sm" data-testid="performance-links">
          {resolved.related_links.map((link) => (
            <Link key={`${link.label}-${link.href}`} href={link.href} className="text-brass-400">
              {link.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
