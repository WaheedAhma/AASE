"use client";

import { useEffect, useMemo, useState } from "react";
import { api, type AgentHealthDomain, type AgentHealthResponse } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { buildObservabilityViewUrl, type ObservabilityViewState } from "@/lib/observabilityView";

const DOMAIN_LABELS: Record<string, string> = {
  activity: "Activity",
  research: "Research",
  evidence: "Evidence",
  memory: "Memory",
  execution: "Execution",
  model_calls: "Model Calls",
  performance: "Performance",
  trust: "Trust",
  contribution: "Contribution",
  decision: "Decision",
  impact: "Impact",
  collaboration: "Collaboration",
  timeline: "Timeline",
  audit: "Audit",
  final_result: "Final Result",
};

function statusLabel(status: string): string {
  if (status === "available") return "Available";
  if (status === "partial") return "Partial";
  return "Unavailable";
}

function metric(value: number | boolean | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Not available";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function timeLabel(value: string | null | undefined): string | null {
  if (!value) return null;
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
  return message || "Unable to load observability health.";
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

function recordCountLabel(count: number | null | undefined): string {
  if (count === null || count === undefined) return "Record count: not available";
  return `Record count: ${count}`;
}

export function AgentHealthTransparency({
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
  onRetry,
  onResetView,
  onClearSelection,
  loadHealth,
}: {
  projectId: string;
  runId: string;
  data: AgentHealthResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedAgentId?: string;
  selectedEventId?: string;
  viewState?: ObservabilityViewState;
  origin?: string;
  onSelectAgent: (agentId: string) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onClearSelection?: () => void;
  loadHealth?: typeof api.getAgentHealth;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadHealth) return;
    void loadHealth(projectId, runId, {
      agent_id: selectedAgentId || undefined,
      event_id: selectedEventId || undefined,
      from: viewState?.from,
      to: viewState?.to,
      limit: viewState?.limit,
      offset: viewState?.offset,
    })
      .then((row) => {
        setLiveData(row);
      })
      .catch(() => undefined);
  }, [projectId, runId, selectedAgentId, selectedEventId, liveTick, loadHealth, viewState?.from, viewState?.to, viewState?.limit, viewState?.offset]);

  const shareHref = useMemo(
    () =>
      buildObservabilityViewUrl(
        projectId,
        {
          ...(viewState || {}),
          view: "health",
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
      <p className="text-sm text-paper/55" data-testid="agent-health-loading">
        Loading observability health…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="agent-health-error">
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
      <p className="text-sm text-paper/55" data-testid="agent-health-empty">
        Observability health is not available for this run.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const selected = Boolean(selectedAgentId);
  const emptyCopy = selected
    ? resolved.empty_state || resolved.empty_telemetry
    : resolved.empty_state || resolved.select_agent;
  const dumped = JSON.stringify(resolved).toLowerCase();

  return (
    <div className="space-y-8" data-testid="agent-health-workspace">
      <div>
        <h2 className="font-serif text-3xl text-paper">Observability Health</h2>
        <p className="text-sm text-paper/70">Read-only telemetry availability for this agent and run.</p>
      </div>
      <p className="text-sm text-paper/70" data-testid="agent-health-disclaimer">
        {resolved.disclaimer ||
          "Telemetry availability describes what was persisted for this run. It does not measure agent quality or success."}
      </p>
      <p className="text-xs text-paper/45" data-testid="agent-health-privacy">
        {resolved.privacy_note || "Only observable metadata is shown. Private reasoning and content are excluded."}
      </p>
      <p className="text-xs text-paper/45" data-testid="agent-health-unavailable-meaning">
        {resolved.unavailable_meaning || "Unavailable means telemetry was not persisted; it does not mean the agent failed."}
      </p>
      <div className="flex flex-wrap gap-4 text-sm text-paper/70" data-testid="agent-health-meta">
        <p>Selected agent: {selectedAgentId || "None"}</p>
        <p>Run status: {resolved.run_status || run.state}</p>
        {liveBanner ? (
          <p data-testid="agent-health-live">{liveBanner}</p>
        ) : (
          <p data-testid="agent-health-live">{resolved.live ? "● Live" : run.terminal ? "Run completed" : "Completed"}</p>
        )}
      </div>
      <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="agent-health-summary">
        <h3 className="font-serif text-xl text-paper">Telemetry availability</h3>
        <p>Available: {resolved.coverage.available}</p>
        <p>Partial: {resolved.coverage.partial}</p>
        <p>Unavailable: {resolved.coverage.unavailable}</p>
      </section>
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
        <p className="text-sm text-paper/70" role="status" data-testid="agent-health-share-status">
          {shareStatus}
        </p>
      ) : null}
      {manualUrl ? (
        <textarea
          aria-label="Copy URL manually"
          className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2 text-xs"
          readOnly
          value={manualUrl}
          data-testid="agent-health-manual-url"
        />
      ) : null}
      <section className="space-y-3" data-testid="agent-health-agents">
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
      <section className="space-y-3" data-testid="agent-health-domains">
        {!selected ? (
          <p>{emptyCopy || "Select an agent to inspect telemetry availability."}</p>
        ) : (
          <>
            {selected && resolved.empty_state ? (
              <div className="space-y-2" data-testid="agent-health-empty-telemetry">
                <p>{resolved.empty_state}</p>
                <p>Unavailable telemetry does not indicate agent failure.</p>
              </div>
            ) : null}
            <div className="grid gap-3 md:grid-cols-2">
              {resolved.domains.map((domain: AgentHealthDomain) => {
                const first = timeLabel(domain.first_timestamp);
                const last = timeLabel(domain.last_timestamp);
                return (
                  <article
                    key={domain.name}
                    className="space-y-2 rounded-2xl border border-white/10 p-4"
                    data-testid={`agent-health-domain-${domain.name}`}
                    data-status={domain.status}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-serif text-lg text-paper">{DOMAIN_LABELS[domain.name] || domain.name}</h4>
                      <span className="rounded-full border border-white/15 px-2 py-0.5 text-xs">{statusLabel(String(domain.status))}</span>
                    </div>
                    <p className="text-sm text-paper/70">{recordCountLabel(domain.record_count)}</p>
                    <p className="text-sm text-paper/70">{domain.message}</p>
                    {first ? <p className="text-xs text-paper/45">First: {first}</p> : null}
                    {last ? <p className="text-xs text-paper/45">Last: {last}</p> : null}
                    {domain.name === "memory" ? (
                      <p className="text-xs text-paper/45">Used count: {metric(domain.memory_used_count as number | null | undefined)}</p>
                    ) : null}
                    {domain.name === "contribution" && domain.contribution_percentage == null ? (
                      <p className="text-xs text-paper/45">
                        {(domain.percentage_note as string | undefined) ||
                          "Contribution percentage is not available until the run has a terminal denominator."}
                      </p>
                    ) : null}
                    {domain.name === "performance" ? (
                      <p className="text-xs text-paper/45">
                        {(domain.score_note as string | undefined) || "Performance score is not available for this run."}
                      </p>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>
      <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="agent-health-result">
        <h3 className="font-serif text-xl text-paper">Final result</h3>
        <p>{resolved.final_result?.status}</p>
        {resolved.live ? <p>{resolved.live_note || "The run is still in progress. Observability coverage may change."}</p> : null}
      </section>
      {resolved.navigation?.length ? (
        <nav className="flex flex-wrap gap-3 text-sm" aria-label="Related observability views" data-testid="agent-health-nav">
          {resolved.navigation.map((item) => (
            <a key={item.href} href={item.href} className="text-brass-400">
              {item.label}
            </a>
          ))}
        </nav>
      ) : null}
      <p className="sr-only" data-testid="agent-health-no-score">
        {dumped.includes("health score") || dumped.includes("health percentage") || dumped.includes("best agent") ? "score-present" : "no health score"}
      </p>
    </div>
  );
}
