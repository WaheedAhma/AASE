"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, type AgentObservabilityDetailResponse } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { buildObservabilityViewUrl, type ObservabilityViewState } from "@/lib/observabilityView";

function metric(value: number | boolean | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Not available for this run.";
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
  return message || "Unable to load agent observability detail.";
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

function Card({
  label,
  value,
  href,
}: {
  label: string;
  value: number | boolean | string | null | undefined;
  href?: string | null;
}) {
  return (
    <div className="rounded-xl border border-white/10 p-3">
      <p className="text-xs uppercase tracking-[0.14em] text-brass-400">{label}</p>
      <p className="text-lg">{metric(value)}</p>
      {href ? (
        <Link href={href} className="mt-2 inline-flex text-sm text-brass-400">
          {label}
        </Link>
      ) : null}
    </div>
  );
}

export function AgentDetailTransparency({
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
  loadDetail,
}: {
  projectId: string;
  runId: string;
  data: AgentObservabilityDetailResponse | null;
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
  loadDetail?: typeof api.getAgentObservabilityDetail;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadDetail || !selectedAgentId) return;
    void loadDetail(projectId, runId, {
      agent_id: selectedAgentId,
      event_id: selectedEventId || undefined,
      from: viewState?.from,
      to: viewState?.to,
      limit: viewState?.limit,
      offset: viewState?.offset,
    })
      .then(setLiveData)
      .catch(() => undefined);
  }, [
    projectId,
    runId,
    selectedAgentId,
    selectedEventId,
    liveTick,
    loadDetail,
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
          view: "detail",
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
      <p className="text-sm text-paper/55" data-testid="agent-detail-loading">
        Loading agent observability detail…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="agent-detail-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  if (!selectedAgentId) {
    return (
      <div className="space-y-3" data-testid="agent-detail-select-agent">
        <p className="text-sm text-paper/55">Select an agent to inspect agent observability detail.</p>
        {selectedEventId ? (
          <p className="text-sm text-paper/55" data-testid="agent-detail-event-requires-agent">
            Event selection requires an agent.
          </p>
        ) : null}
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
        {shareStatus ? (
          <p className="text-sm text-paper/70" role="status" data-testid="agent-detail-share-status">
            {shareStatus}
          </p>
        ) : null}
      </div>
    );
  }

  const resolved = liveData ?? data;
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="agent-detail-empty">
        Agent observability detail is not available for this run.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run?.terminal);
  const header = resolved.agent;
  const result = resolved.final_result;
  const inspected =
    resolved.selected_event ||
    resolved.timeline.find((row) => String(row.event_id || row.id) === String(selectedEventId)) ||
    null;

  return (
    <div className="space-y-8" data-testid="agent-detail-workspace">
      <header className="space-y-3">
        <h2 className="font-serif text-3xl text-paper">Agent Detail</h2>
        <div data-testid="agent-detail-header">
          <p className="text-sm text-paper/70">Agent: {header.id || header.agent_id}</p>
          <p className="text-sm text-paper/70">Role: {metric(header.role)}</p>
          <p className="text-sm text-paper/70">Viewpoint: {metric(header.viewpoint)}</p>
          <p className="text-sm text-paper/70">Status: {metric(header.status)}</p>
        </div>
        {liveBanner ? (
          <p className="text-sm text-paper/70" data-testid="agent-detail-live">
            {liveBanner}
          </p>
        ) : null}
        {resolved.live ? <p className="text-sm text-paper/70">{resolved.live_note}</p> : null}
        <p className="text-sm text-paper/70" data-testid="agent-detail-privacy">
          {resolved.privacy_note}
        </p>
        <p className="text-sm text-paper/70">{resolved.privacy_secondary}</p>
        <p className="max-w-3xl text-sm text-paper/70">{resolved.note}</p>
        <p className="text-sm text-paper/70">{resolved.causal_note}</p>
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
          <button
            type="button"
            className="rounded-full border border-white/15 px-3 py-1 text-sm"
            aria-label="Clear Selection"
            onClick={() => onClearSelection?.()}
          >
            Clear Selection
          </button>
        </div>
        {shareStatus ? (
          <p className="text-sm text-paper/70" role="status" data-testid="agent-detail-share-status">
            {shareStatus}
          </p>
        ) : null}
        {manualUrl ? (
          <label className="block text-sm text-paper/70">
            Copy URL manually
            <textarea aria-label="Copy URL manually" className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2 text-xs" readOnly value={manualUrl} />
          </label>
        ) : null}
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="agent-detail-cards">
        <Card label="Activity" value={resolved.activity.event_count as number | null} href={(resolved.activity.href as string | undefined) || undefined} />
        <Card label="Execution" value={resolved.execution.execution_count as number | null} href={(resolved.execution.href as string | undefined) || undefined} />
        <Card label="Research" value={resolved.research.research_activity_count as number | null} href={(resolved.research.href as string | undefined) || undefined} />
        <Card label="Evidence" value={resolved.evidence.evidence_reference_count as number | null} href={(resolved.evidence.href as string | undefined) || undefined} />
        <Card label="Memory" value={resolved.memory.stored_count as number | null} href={(resolved.memory.href as string | undefined) || undefined} />
        <Card label="Performance" value={resolved.performance.performance_score as number | null} href={(resolved.performance.href as string | undefined) || undefined} />
        <Card label="Trust" value={resolved.trust.trust_score as number | null} href={(resolved.trust.href as string | undefined) || undefined} />
        <Card label="Contribution" value={resolved.contribution.contribution_units as number | null} href={(resolved.contribution.href as string | undefined) || undefined} />
        <Card label="Decision" value={resolved.decision.proposal_count as number | null} href={(resolved.decision.href as string | undefined) || undefined} />
        <Card label="Impact" value={resolved.impact.findings_count as number | null} href={(resolved.impact.href as string | undefined) || undefined} />
        <Card label="Collaboration" value={resolved.collaboration.communication_count as number | null} href={(resolved.collaboration.href as string | undefined) || undefined} />
        <Card label="Health" value={resolved.health.domains_available} href={resolved.health.href} />
        <Card label="Alerts" value={resolved.alerts.warning_count} href={resolved.alerts.href} />
      </section>

      <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="agent-detail-sections">
        <h3 className="font-serif text-xl text-paper">Recorded metadata</h3>
        <p>Meaningful events: {metric(resolved.activity.meaningful_event_count as number | null)}</p>
        <p>Execution duration: {metric(resolved.execution.duration_ms as number | null)}</p>
        <p>Model calls: {metric(resolved.execution.model_call_count as number | null)}</p>
        <p>Memory used: {metric(resolved.memory.memory_used_count as number | null)}</p>
        <p>Contribution percentage: {metric(resolved.contribution.contribution_percentage as number | null)}</p>
        <p>Verification: {resolved.contribution.verification == null ? "Not available for this run." : "Recorded"}</p>
        <p>Trust gate: {metric(resolved.trust.trust_gate_available as boolean | null)}</p>
        <p>Decision influence: {metric(resolved.decision.decision_influence as boolean | null)}</p>
        <p>Health coverage: {metric(resolved.health.domains_available)} / {metric(resolved.health.domains_partial)} / {metric(resolved.health.domains_unavailable)}</p>
        <p>Alerts info: {metric(resolved.alerts.info_count)}</p>
        <p>{resolved.evidence.note}</p>
        <p>{resolved.memory.note}</p>
      </section>

      <section className="space-y-3" data-testid="agent-detail-timeline">
        <h3 className="font-serif text-xl text-paper">Recent unified timeline</h3>
        {!resolved.timeline.length ? (
          <p className="text-sm text-paper/55">{resolved.empty_detail || "Not available for this run."}</p>
        ) : (
          <ul className="space-y-2">
            {resolved.timeline.map((row) => {
              const id = String(row.event_id || row.id || "");
              return (
                <li key={id}>
                  <button
                    type="button"
                    className={`w-full rounded-xl border px-3 py-2 text-left text-sm ${
                      selectedEventId === id ? "border-brass-500/50 bg-white/5" : "border-white/10"
                    }`}
                    onClick={() => onSelectEvent(id, String(row.agent_id || selectedAgentId))}
                  >
                    <p>{row.title || row.category || "Recorded activity"}</p>
                    <p className="text-xs text-paper/45">{timeLabel(row.timestamp)}</p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {inspected ? (
        <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="agent-detail-event">
          <h3 className="font-serif text-xl text-paper">Selected event</h3>
          <p>{String(inspected.event_id || inspected.id || "")}</p>
          <p className="text-sm text-paper/70">Agent: {String(inspected.agent_id || selectedAgentId)}</p>
        </section>
      ) : selectedEventId && !selectedAgentId ? (
        <p data-testid="agent-detail-event-requires-agent">Event selection requires an agent.</p>
      ) : null}

      <section data-testid="agent-detail-result">
        <h3 className="font-serif text-xl text-paper">Final result</h3>
        <p>{result?.status || "Final result is not available yet."}</p>
        {result?.href ? (
          <Link href={result.href} className="text-sm text-brass-400">
            Run result
          </Link>
        ) : null}
      </section>

      <section data-testid="agent-detail-navigation">
        {resolved.navigation.map((item) => (
          <Link key={item.href} href={item.href} className="mr-3 text-sm text-brass-400">
            {item.label}
          </Link>
        ))}
      </section>
      <button type="button" className="hidden" onClick={() => onSelectAgent(selectedAgentId)}>
        focus agent
      </button>
    </div>
  );
}
