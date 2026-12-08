"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type AgentTrustTransparencyResponse } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { buildObservabilityViewUrl, type ObservabilityViewState } from "@/lib/observabilityView";

function metric(value: number | boolean | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Not available for this run";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function dateLabel(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

function timeLabel(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString();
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
  return message || "Unable to load agent trust.";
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

export function AgentTrustTransparency({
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
  loadTrust,
}: {
  projectId: string;
  runId: string;
  data: AgentTrustTransparencyResponse | null;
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
  loadTrust?: typeof api.getAgentTrustTransparency;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadTrust) return;
    void loadTrust(projectId, runId, {
      agent_id: selectedAgentId || undefined,
      event_id: selectedEventId || undefined,
      from: viewState?.from,
      to: viewState?.to,
      limit: viewState?.limit,
    })
      .then(setLiveData)
      .catch(() => undefined);
  }, [projectId, runId, selectedAgentId, selectedEventId, liveTick, loadTrust, viewState?.from, viewState?.to, viewState?.limit]);

  const resolved = liveData ?? data;
  const total = resolved?.total ?? (resolved?.timeline || []).length;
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
          view: "trust",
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
      <p className="text-sm text-paper/55" data-testid="trust-loading">
        Loading agent trust…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="trust-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="trust-empty">
        Select an agent to inspect trust and reliability activity.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const selected = resolved.selected_agent || resolved.agents.find((row) => row.agent_id === selectedAgentId) || null;
  const summary = resolved.summary;
  const inspected =
    resolved.selected_event || resolved.timeline.find((row) => row.event_id === selectedEventId) || null;
  const result = resolved.final_result;
  const gate = resolved.run_trust_gate;
  const verification = resolved.verification;

  return (
    <div className="space-y-8" data-testid="trust-workspace">
      <header className="space-y-3">
        <h2 className="font-serif text-3xl text-paper">Agent Trust & Reliability</h2>
        <p className="text-sm text-paper/70">Run: {run.run_id}</p>
        <p className="text-sm text-paper/70">State: {run.state}</p>
        {selected ? <p className="text-sm text-paper/70">Agent: {selected.agent_id}</p> : null}
        {liveBanner ? (
          <p className="text-sm text-paper/70" data-testid="trust-live">
            {liveBanner}
          </p>
        ) : null}
        {resolved.live ? <p className="text-sm text-paper/70">{resolved.live_note}</p> : null}
        <p className="max-w-3xl text-sm text-paper/70">{resolved.note}</p>
        <p className="text-sm text-paper/70">{resolved.event_note}</p>
        <p className="text-sm text-paper/70">{resolved.privacy_note}</p>
        <p className="text-sm text-paper/70">{resolved.evidence_note}</p>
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
          <p className="text-sm text-paper/70" role="status" data-testid="trust-share-status">
            {shareStatus}
          </p>
        ) : null}
        {manualUrl ? (
          <label className="block text-sm text-paper/70">
            Copy URL manually
            <textarea
              aria-label="Copy URL manually"
              className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2 text-xs"
              readOnly
              value={manualUrl}
              data-testid="trust-manual-url"
            />
          </label>
        ) : null}
      </header>

      <section className="space-y-3" data-testid="trust-agents">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Agents</h3>
        {!resolved.agents.length ? (
          <p className="text-sm text-paper/55">{resolved.empty_agents}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {resolved.agents.map((agent) => (
              <button
                key={agent.agent_id}
                type="button"
                className={`rounded-xl border px-3 py-3 text-left text-sm ${
                  selectedAgentId === agent.agent_id ? "border-brass-500/50 bg-white/5" : "border-white/10"
                }`}
                onClick={() => onSelectAgent(agent.agent_id)}
              >
                <p>{agent.agent_id}</p>
                <p className="text-xs text-paper/45">{metric(agent.role)}</p>
                <p className="text-xs text-paper/45">Trust score: {metric(agent.trust_score)}</p>
                <p className="text-xs text-paper/45">Ledger matched: {metric(agent.ledger_matched)}</p>
              </button>
            ))}
          </div>
        )}
      </section>

      {!selectedAgentId ? (
        <p className="text-sm text-paper/55" data-testid="trust-select-agent">
          {resolved.empty_select || "Select an agent to inspect trust and reliability activity."}
        </p>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="trust-summary">
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Trust status</p>
              <p className="text-lg">{metric(summary?.trust_status)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Trust score</p>
              <p className="text-lg">{metric(summary?.trust_score)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Reliability status</p>
              <p className="text-lg">{metric(summary?.reliability_status)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Verification count</p>
              <p className="text-lg">{metric(summary?.verification_count)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Validation count</p>
              <p className="text-lg">{metric(summary?.validation_count)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Supported</p>
              <p className="text-lg">{metric(summary?.supported)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Referenced sources</p>
              <p className="text-lg">{metric(summary?.referenced_source_count)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Contradicted</p>
              <p className="text-lg">{metric(summary?.contradicted)}</p>
            </div>
          </section>

          <section className="space-y-3" data-testid="trust-reliability">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Reliability Signals</h3>
            {verification && verification.ledger_matched != null ? (
              <ul className="space-y-2 text-sm">
                <li className="rounded-xl border border-white/10 px-3 py-2">
                  <p>Finding count: {metric(verification.finding_count)}</p>
                  <p className="text-xs text-paper/45">Ledger matched: {metric(verification.ledger_matched)}</p>
                  <p className="text-xs text-paper/45">Supported: {metric(verification.supported)}</p>
                  <p className="text-xs text-paper/45">Unsupported: {metric(verification.unsupported)}</p>
                  <p className="text-xs text-paper/45">Contradicted: {metric(verification.contradicted)}</p>
                </li>
              </ul>
            ) : (
              <p className="text-sm text-paper/55">{resolved.empty_trust}</p>
            )}
          </section>

          <section className="space-y-3" data-testid="trust-validation">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Validation / Verification Activity</h3>
            {!resolved.validations.length ? (
              <p className="text-sm text-paper/55">{resolved.empty_validation}</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {resolved.validations.map((item, index) => (
                  <li key={index} className="rounded-xl border border-white/10 px-3 py-2">
                    Related observable record
                  </li>
                ))}
              </ul>
            )}
            {verification?.ledger_matched == null ? (
              <p className="text-sm text-paper/55" data-testid="trust-verification-empty">
                {resolved.empty_verification}
              </p>
            ) : null}
          </section>

          <section className="space-y-3" data-testid="trust-gate">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Trust-gate activity</h3>
            <p className="text-sm text-paper/70">{gate?.note}</p>
            {gate?.available ? (
              <ul className="space-y-2 text-sm">
                <li className="rounded-xl border border-white/10 px-3 py-2">
                  <p>Scope: {metric(gate.scope)}</p>
                  <p className="text-xs text-paper/45">Trusted: {metric(gate.trusted)}</p>
                  <p className="text-xs text-paper/45">Quarantined: {metric(gate.quarantined)}</p>
                  <p className="text-xs text-paper/45">Rejected: {metric(gate.rejected)}</p>
                  <p className="text-xs text-paper/45">Deduplicated: {metric(gate.deduplicated)}</p>
                </li>
              </ul>
            ) : (
              <p className="text-sm text-paper/55">Not available for this run</p>
            )}
          </section>

          <section className="space-y-3" data-testid="trust-sources">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Referenced sources</h3>
            {!resolved.referenced_sources.length ? (
              <p className="text-sm text-paper/55">{resolved.empty_trust}</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {resolved.referenced_sources.map((item) => (
                  <li key={item.source_id} className="rounded-xl border border-white/10 px-3 py-2">
                    <p>{item.source_id}</p>
                    <p className="text-xs text-paper/45">Trust status: {metric(item.trust_status)}</p>
                    <p className="text-xs text-paper/45">Class: {metric(item.source_class)}</p>
                    <p className="text-xs text-paper/45">{item.note}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3" data-testid="trust-timeline">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Trust Timeline</h3>
            {!resolved.timeline.length ? (
              <p className="text-sm text-paper/55">{resolved.empty_trust}</p>
            ) : (
              <ol className="relative space-y-3 border-l border-white/10 pl-6">
                {resolved.timeline.map((item) => (
                  <li key={`${item.category}-${item.event_id}`}>
                    <button
                      type="button"
                      className={`w-full rounded-xl border px-3 py-2 text-left text-sm ${
                        selectedEventId === item.event_id ? "border-brass-500/50 bg-white/5" : "border-white/10"
                      }`}
                      onClick={() => onSelectEvent(item.event_id, item.agent_id)}
                    >
                      <p className="text-xs text-paper/45">{timeLabel(item.timestamp)}</p>
                      <p className="text-xs uppercase tracking-[0.12em] text-brass-400">{item.category}</p>
                      <p>{item.title}</p>
                      <p className="text-xs text-paper/45">Event: {metric(item.event_id)}</p>
                      <p className="text-xs text-paper/45">{item.note}</p>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="space-y-3" data-testid="trust-decisions">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Related Decision Records</h3>
            {!resolved.decision_relationships.length ? (
              <p className="text-sm text-paper/55">No related decision records for this agent.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {resolved.decision_relationships.map((item) => (
                  <li key={item.event_id || `${item.timestamp}`} className="rounded-xl border border-white/10 px-3 py-2">
                    <p>{resolved.related_note || "Related observable record"}</p>
                    <p className="text-xs text-paper/45">{metric(item.event_type)}</p>
                    <p className="text-xs text-paper/45">Event: {metric(item.event_id)}</p>
                    <p className="text-xs text-paper/45">{dateLabel(item.timestamp)}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3" data-testid="trust-result">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Final Result</h3>
            <p className="text-sm text-paper/70">{result?.status || resolved.empty_result}</p>
            {result?.available && result.href ? (
              <Link href={result.href} className="inline-flex rounded-full border border-white/15 px-3 py-1 text-sm text-brass-400">
                View Final Result
              </Link>
            ) : (
              <p className="text-sm text-paper/55">{resolved.empty_result}</p>
            )}
          </section>
        </>
      )}

      <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="trust-inspector">
        <h3 className="font-serif text-xl text-paper">Event inspector</h3>
        {inspected ? (
          <p className="text-sm text-paper/70">
            {inspected.title} · {metric(inspected.event_id)}
          </p>
        ) : (
          <p className="text-sm text-paper/55">Select a recorded event to inspect observable metadata.</p>
        )}
      </section>

      <section className="space-y-2" data-testid="trust-related">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Related activity</h3>
        <ul className="flex flex-wrap gap-2 text-sm">
          {(resolved.related_links || []).map((link) => (
            <li key={`${link.label}-${link.href}`}>
              <Link href={link.href} className="rounded-full border border-white/15 px-3 py-1 text-brass-400">
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
