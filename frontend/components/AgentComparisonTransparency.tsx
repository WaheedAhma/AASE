"use client";

import { useEffect, useMemo, useState } from "react";
import { api, type AgentObservabilityComparisonResponse, type AgentObservabilityComparisonRow } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { buildObservabilityViewUrl, type ObservabilityViewState } from "@/lib/observabilityView";

function metric(value: number | boolean | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Not available";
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
  if (raw.includes("project not found") || raw.includes("run not found") || raw.includes("agent not found") || raw.includes("event not found")) {
    return "The requested observability view was not found.";
  }
  return message || "Unable to load agent comparison.";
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

export function AgentComparisonTransparency({
  projectId,
  runId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedAgentIds,
  selectedEventId,
  viewState,
  origin,
  onToggleAgent,
  onSelectEvent,
  onRetry,
  onResetView,
  onClearSelection,
  loadComparison,
}: {
  projectId: string;
  runId: string;
  data: AgentObservabilityComparisonResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedAgentIds?: string[];
  selectedEventId?: string;
  viewState?: ObservabilityViewState;
  origin?: string;
  onToggleAgent: (agentId: string) => void;
  onSelectEvent: (eventId: string | null, agentId?: string | null) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onClearSelection?: () => void;
  loadComparison?: typeof api.getAgentObservabilityComparison;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(selectedAgentIds?.[0] || null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadComparison) return;
    void loadComparison(projectId, runId, {
      agent_ids: selectedAgentIds?.length ? selectedAgentIds : undefined,
      event_id: selectedEventId || undefined,
      from: viewState?.from,
      to: viewState?.to,
      limit: viewState?.limit,
      offset: viewState?.offset,
    })
      .then((row) => setLiveData(row))
      .catch(() => undefined);
  }, [projectId, runId, selectedAgentIds, selectedEventId, liveTick, loadComparison, viewState?.from, viewState?.to, viewState?.limit, viewState?.offset]);

  const shareHref = useMemo(
    () =>
      buildObservabilityViewUrl(
        projectId,
        {
          ...(viewState || {}),
          view: "comparison",
          run: runId,
          agent: selectedAgentIds?.[0],
          agents: selectedAgentIds,
          event: selectedEventId,
        },
        origin ?? (typeof window !== "undefined" ? window.location.origin : undefined),
      ),
    [origin, projectId, runId, selectedAgentIds, selectedEventId, viewState],
  );

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="agent-comparison-loading">
        Loading agent comparison…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="agent-comparison-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }

  const resolved = liveData ?? data;
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="agent-comparison-empty">
        Comparison information is not available for this run.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const focusedRow = resolved.rows.find((row) => row.agent_id === focused) || resolved.rows[0] || null;

  return (
    <div className="space-y-8" data-testid="agent-comparison-workspace">
      <div>
        <h2 className="font-serif text-3xl text-paper">Agent Comparison</h2>
        <p className="text-sm text-paper/70">Compare recorded observability metadata across agents</p>
      </div>
      <p className="text-sm text-paper/70" data-testid="agent-comparison-disclaimer">
        {resolved.disclaimer || "These values describe recorded telemetry. They are not quality scores or rankings."}
      </p>
      <p className="text-xs text-paper/45" data-testid="agent-comparison-privacy">
        {resolved.privacy_note || "Only observable comparison metadata is shown. Private reasoning and content are excluded."}
      </p>
      <div className="flex flex-wrap gap-4 text-sm text-paper/70" data-testid="agent-comparison-meta">
        <p>Agents in run: {resolved.agent_count}</p>
        <p>Selected: {resolved.selected_agent_count}</p>
        {liveBanner ? <p data-testid="agent-comparison-live">{liveBanner}</p> : <p data-testid="agent-comparison-live">{resolved.live ? "● Live" : "Run completed"}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded-full border border-white/15 px-3 py-1 text-sm"
          onClick={async () => {
            const ok = await copyText(shareHref);
            setShareStatus(ok ? "View link copied" : "Copy this URL");
            if (!ok) setManualUrl(shareHref);
          }}
        >
          Share View
        </button>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onResetView}>
          Reset View
        </button>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onClearSelection}>
          Clear Selection
        </button>
      </div>
      {shareStatus ? (
        <p className="text-sm text-paper/70" role="status" data-testid="agent-comparison-share-status">
          {shareStatus}
        </p>
      ) : null}
      {manualUrl ? (
        <textarea
          aria-label="Copy URL manually"
          className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2 text-xs"
          readOnly
          value={manualUrl}
          data-testid="agent-comparison-manual-url"
        />
      ) : null}
      <section className="space-y-3" data-testid="agent-comparison-agents">
        <h3 className="font-serif text-xl text-paper">Agents</h3>
        {resolved.agents.length === 0 ? (
          <div>
            <p>{resolved.empty_state || "No agents are available for comparison."}</p>
            <p className="text-sm text-paper/55">{resolved.empty_secondary}</p>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {resolved.agents.map((agent) => (
              <button
                key={agent.agent_id}
                type="button"
                className={`rounded-full border px-3 py-1 text-sm ${
                  selectedAgentIds?.includes(agent.agent_id) ? "border-brass-500 text-paper" : "border-white/15 text-paper/70"
                }`}
                onClick={() => onToggleAgent(agent.agent_id)}
              >
                {agent.agent_id}
              </button>
            ))}
          </div>
        )}
      </section>
      {resolved.selected_agent_count === 1 ? (
        <p data-testid="agent-comparison-one">{resolved.select_two || "Select at least two agents to compare."}</p>
      ) : null}
      <section className="overflow-x-auto" data-testid="agent-comparison-table">
        {resolved.rows.length === 0 && resolved.agents.length > 0 ? (
          <p>No agents are available for comparison.</p>
        ) : (
          <table className="min-w-full text-left text-sm text-paper/80">
            <thead>
              <tr className="border-b border-white/10">
                {["Agent", "Role", "Activity", "Research", "Evidence", "Memory", "Execution", "Model Calls", "Performance", "Trust", "Contribution", "Decision", "Impact", "Collaboration", "Health", "Alerts"].map((label) => (
                  <th key={label} className="px-3 py-2 font-normal text-paper/55">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {resolved.rows.map((row: AgentObservabilityComparisonRow) => (
                <tr
                  key={row.agent_id}
                  className="border-b border-white/10"
                  data-testid={`agent-comparison-row-${row.agent_id}`}
                  onClick={() => setFocused(row.agent_id)}
                >
                  <td className="px-3 py-2">{row.agent_id}</td>
                  <td className="px-3 py-2">{row.role || "Not available"}</td>
                  <td className="px-3 py-2">{metric(row.activity.event_count)}</td>
                  <td className="px-3 py-2">{metric(row.research.research_count)}</td>
                  <td className="px-3 py-2">{metric(row.evidence.evidence_reference_count)}</td>
                  <td className="px-3 py-2">{metric(row.memory.stored_count)}</td>
                  <td className="px-3 py-2">{metric(row.execution.execution_count)}</td>
                  <td className="px-3 py-2">{metric(row.execution.model_call_count)}</td>
                  <td className="px-3 py-2">{row.performance.performance_score == null ? "Not available for this run" : metric(row.performance.performance_score)}</td>
                  <td className="px-3 py-2">{row.trust.trust_score == null ? "Not available for this run" : metric(row.trust.trust_score as number | null)}</td>
                  <td className="px-3 py-2">{metric(row.contribution.contribution_units)}</td>
                  <td className="px-3 py-2">{metric(row.decision.proposal_count)}</td>
                  <td className="px-3 py-2">{metric(row.impact.findings_count)}</td>
                  <td className="px-3 py-2">{metric(row.collaboration.communication_count)}</td>
                  <td className="px-3 py-2">
                    {metric(row.health.available_domains)}/{metric(row.health.partial_domains)}/{metric(row.health.unavailable_domains)}
                  </td>
                  <td className="px-3 py-2">
                    W {metric(row.alerts.warning_count)} / I {metric(row.alerts.info_count)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {focusedRow ? (
        <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="agent-comparison-detail">
          <h3 className="font-serif text-xl text-paper">Selected agent</h3>
          <p>{focusedRow.agent_id}</p>
          <p className="text-sm text-paper/70">Performance score: {focusedRow.performance.score_note || "Not available for this run"}</p>
          <p className="text-sm text-paper/70">Trust score: {focusedRow.trust.score_note || "Not available for this run"}</p>
          {focusedRow.contribution.contribution_percentage == null ? (
            <p className="text-sm text-paper/70">{focusedRow.contribution.percentage_note}</p>
          ) : (
            <p className="text-sm text-paper/70">Contribution percentage: {focusedRow.contribution.contribution_percentage}</p>
          )}
          <p className="text-sm text-paper/70">
            Health domains — available {metric(focusedRow.health.available_domains)}, partial {metric(focusedRow.health.partial_domains)},
            unavailable {metric(focusedRow.health.unavailable_domains)}
          </p>
          <p className="text-sm text-paper/70">
            Alerts — info {metric(focusedRow.alerts.info_count)}, warning {metric(focusedRow.alerts.warning_count)}
          </p>
          <div className="flex flex-wrap gap-3 text-sm">
            {Object.entries(focusedRow.hrefs).map(([name, href]) => (
              <a key={name} href={href} className="text-brass-400">
                {name}
              </a>
            ))}
          </div>
        </section>
      ) : null}
      {resolved.selected_event ? (
        <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="agent-comparison-event">
          <h3 className="font-serif text-xl text-paper">Selected event</h3>
          <p>{resolved.selected_event.event_id}</p>
          <p className="text-sm text-paper/70">{resolved.selected_event.event_type}</p>
          <button type="button" className="text-sm text-brass-400" onClick={() => onSelectEvent(null)}>
            Clear event
          </button>
        </section>
      ) : null}
      <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="agent-comparison-result">
        <h3 className="font-serif text-xl text-paper">Final result</h3>
        <p>{resolved.final_result?.status}</p>
        {resolved.live ? <p>{resolved.live_note}</p> : null}
      </section>
    </div>
  );
}
