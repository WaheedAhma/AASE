"use client";

import { useEffect, useMemo, useState } from "react";
import { api, type AgentAlertRow, type AgentAlertsResponse } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { buildObservabilityViewUrl, type ObservabilityViewState } from "@/lib/observabilityView";

const DOMAIN_LABELS: Record<string, string> = {
  activity: "Activity",
  research: "Research",
  evidence: "Evidence",
  memory: "Memory",
  execution: "Execution",
  performance: "Performance",
  trust: "Trust",
  contribution: "Contribution",
  decision: "Decision",
  impact: "Impact",
  collaboration: "Collaboration",
  result: "Result",
};

function metric(value: number | boolean | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Not available";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function timeLabel(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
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
  return message || "Unable to load agent alerts.";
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

export function AgentAlertsTransparency({
  projectId,
  runId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedAgentId,
  selectedEventId,
  selectedSeverity,
  selectedDomain,
  viewState,
  origin,
  onSelectAgent,
  onSelectEvent,
  onSelectSeverity,
  onSelectDomain,
  onFromChange,
  onToChange,
  onRetry,
  onResetView,
  onClearFilters,
  loadAlerts,
}: {
  projectId: string;
  runId: string;
  data: AgentAlertsResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedAgentId?: string;
  selectedEventId?: string;
  selectedSeverity?: string;
  selectedDomain?: string;
  viewState?: ObservabilityViewState;
  origin?: string;
  onSelectAgent: (agentId: string) => void;
  onSelectEvent: (eventId: string | null, agentId?: string | null) => void;
  onSelectSeverity?: (severity: string | null) => void;
  onSelectDomain?: (domain: string | null) => void;
  onFromChange?: (value: string) => void;
  onToChange?: (value: string) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onClearFilters?: () => void;
  loadAlerts?: typeof api.getAgentAlerts;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadAlerts) return;
    void loadAlerts(projectId, runId, {
      agent_id: selectedAgentId || undefined,
      event_id: selectedEventId || undefined,
      from: viewState?.from,
      to: viewState?.to,
      severity: selectedSeverity,
      domain: selectedDomain,
      limit: viewState?.limit,
      offset: viewState?.offset,
    })
      .then((row) => {
        setLiveData(row);
      })
      .catch(() => undefined);
  }, [
    projectId,
    runId,
    selectedAgentId,
    selectedEventId,
    selectedSeverity,
    selectedDomain,
    liveTick,
    loadAlerts,
    viewState?.from,
    viewState?.to,
    viewState?.limit,
    viewState?.offset,
  ]);

  const shareHref = useMemo(
    () =>
      buildObservabilityViewUrl(
        projectId,
        {
          ...(viewState || {}),
          view: "alerts",
          run: runId,
          agent: selectedAgentId,
          event: selectedEventId,
          severity: selectedSeverity,
          domain: selectedDomain,
        },
        origin ?? (typeof window !== "undefined" ? window.location.origin : undefined),
      ),
    [origin, projectId, runId, selectedAgentId, selectedDomain, selectedEventId, selectedSeverity, viewState],
  );

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="agent-alerts-loading">
        Loading agent alerts…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="agent-alerts-error">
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
      <p className="text-sm text-paper/55" data-testid="agent-alerts-empty">
        Alert information is not available for this run.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const selected = Boolean(selectedAgentId);
  const selectedAlert =
    resolved.selected ||
    resolved.alerts.find((row) => selectedEventId && row.event_id === selectedEventId) ||
    null;

  return (
    <div className="space-y-8" data-testid="agent-alerts-workspace">
      <div>
        <h2 className="font-serif text-3xl text-paper">Agent Alerts</h2>
        <p className="text-sm text-paper/70">Observable conditions that may require attention</p>
      </div>
      <p className="text-xs text-paper/45" data-testid="agent-alerts-privacy">
        {resolved.privacy_note || "Only observable alert metadata is shown. Private reasoning and content are excluded."}
      </p>
      <div className="flex flex-wrap gap-4 text-sm text-paper/70" data-testid="agent-alerts-counts">
        <p data-testid="agent-alerts-count">Alerts: {resolved.total}</p>
        <p>Warning: {resolved.warning_count}</p>
        <p>Info: {resolved.info_count}</p>
        {liveBanner ? <p data-testid="agent-alerts-live">{liveBanner}</p> : <p data-testid="agent-alerts-live">{resolved.live ? "● Live" : "Run completed"}</p>}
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
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onClearFilters}>
          Clear Filters
        </button>
      </div>
      {shareStatus ? (
        <p className="text-sm text-paper/70" role="status" data-testid="agent-alerts-share-status">
          {shareStatus}
        </p>
      ) : null}
      {manualUrl ? (
        <textarea
          aria-label="Copy URL manually"
          className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2 text-xs"
          readOnly
          value={manualUrl}
          data-testid="agent-alerts-manual-url"
        />
      ) : null}
      <section className="space-y-3" data-testid="agent-alerts-agents">
        <h3 className="font-serif text-xl text-paper">Agents</h3>
        <div className="flex flex-wrap gap-2">
          {resolved.agents.map((agent) => (
            <button
              key={agent.agent_id}
              type="button"
              className={`rounded-full border px-3 py-1 text-sm ${
                agent.agent_id === selectedAgentId ? "border-brass-500 text-paper" : "border-white/15 text-paper/70"
              }`}
              onClick={() => onSelectAgent(agent.agent_id)}
            >
              {agent.agent_id}
            </button>
          ))}
        </div>
      </section>
      <section className="space-y-3" data-testid="agent-alerts-severities">
        <h3 className="font-serif text-xl text-paper">Severity</h3>
        <div className="flex flex-wrap gap-2">
          {(resolved.available_severities || ["warning", "info"]).map((item) => (
            <button
              key={item}
              type="button"
              className={`rounded-full border px-3 py-1 text-sm ${
                item === selectedSeverity ? "border-brass-500 text-paper" : "border-white/15 text-paper/70"
              }`}
              onClick={() => onSelectSeverity?.(item === selectedSeverity ? null : item)}
            >
              {item === "warning" ? "Warning" : "Info"}
            </button>
          ))}
        </div>
      </section>
      <section className="space-y-3" data-testid="agent-alerts-domains">
        <h3 className="font-serif text-xl text-paper">Domain</h3>
        <div className="flex flex-wrap gap-2">
          {(resolved.available_domains || []).map((item) => (
            <button
              key={item}
              type="button"
              className={`rounded-full border px-3 py-1 text-sm ${
                item === selectedDomain ? "border-brass-500 text-paper" : "border-white/15 text-paper/70"
              }`}
              onClick={() => onSelectDomain?.(item === selectedDomain ? null : item)}
            >
              {DOMAIN_LABELS[item] || item}
            </button>
          ))}
        </div>
      </section>
      <section className="grid gap-3 sm:grid-cols-2" data-testid="agent-alerts-time">
        <label className="text-sm text-paper/70">
          From
          <input
            className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2"
            type="datetime-local"
            value={viewState?.from?.slice(0, 16) || ""}
            onChange={(event) => onFromChange?.(event.target.value)}
          />
        </label>
        <label className="text-sm text-paper/70">
          To
          <input
            className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2"
            type="datetime-local"
            value={viewState?.to?.slice(0, 16) || ""}
            onChange={(event) => onToChange?.(event.target.value)}
          />
        </label>
      </section>
      <section className="space-y-3" data-testid="agent-alerts-rows">
        {!selected && resolved.total === 0 ? (
          <p>{resolved.select_agent || "Select an agent to inspect observable alerts."}</p>
        ) : resolved.alerts.length === 0 ? (
          <div className="space-y-2">
            <p>{resolved.empty_state || "No observable alerts for this run."}</p>
            <p className="text-sm text-paper/55">{resolved.empty_secondary}</p>
          </div>
        ) : (
          resolved.alerts.map((row: AgentAlertRow) => (
            <article
              key={row.id}
              className="space-y-2 rounded-2xl border border-white/10 p-4"
              data-testid={`agent-alert-${row.id}`}
              data-severity={row.severity}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-serif text-lg text-paper">{row.title}</h4>
                <span className="rounded-full border border-white/15 px-2 py-0.5 text-xs">
                  {row.severity === "warning" ? "Warning" : "Info"}
                </span>
              </div>
              <p className="text-sm text-paper/70">{row.message}</p>
              <p className="text-xs text-paper/45">
                {DOMAIN_LABELS[row.category] || row.category} · {timeLabel(row.timestamp)}
              </p>
              {row.contribution_percentage === null ? (
                <p className="text-xs text-paper/45">Percentage: Not available</p>
              ) : null}
              {row.memory_used_count === null ? <p className="text-xs text-paper/45">Used count: {metric(null)}</p> : null}
              {row.peer_count === null ? <p className="text-xs text-paper/45">Peer count: Not available</p> : null}
              {row.href ? (
                <a href={row.href} className="text-sm text-brass-400">
                  Open related view
                </a>
              ) : null}
              {row.event_id ? (
                <button type="button" className="text-sm text-brass-400" onClick={() => onSelectEvent(row.event_id, row.agent_id)}>
                  Inspect event
                </button>
              ) : null}
            </article>
          ))
        )}
      </section>
      {selectedAlert ? (
        <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="agent-alerts-selected">
          <h3 className="font-serif text-xl text-paper">Selected alert</h3>
          <p>{selectedAlert.title}</p>
          <p className="text-sm text-paper/70">{selectedAlert.message}</p>
        </section>
      ) : null}
      <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="agent-alerts-result">
        <h3 className="font-serif text-xl text-paper">Final result</h3>
        <p>{resolved.final_result?.status}</p>
        {resolved.live ? <p>{resolved.live_note}</p> : null}
      </section>
      {resolved.navigation?.length ? (
        <nav className="flex flex-wrap gap-3 text-sm" aria-label="Related observability views" data-testid="agent-alerts-nav">
          {resolved.navigation.map((item) => (
            <a key={item.href} href={item.href} className="text-brass-400">
              {item.label}
            </a>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
