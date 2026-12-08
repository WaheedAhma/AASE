"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type AgentObservabilityOverviewResponse } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { buildObservabilityViewUrl, type ObservabilityViewState } from "@/lib/observabilityView";

function metric(value: number | boolean | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Not available for this run";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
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
  return message || "Unable to load agent observability overview.";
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

function DetailLink({ href, label }: { href?: string | null; label: string }) {
  if (!href) return null;
  return (
    <Link href={href} className="inline-flex rounded-full border border-white/15 px-3 py-1 text-sm text-brass-400">
      {label}
    </Link>
  );
}

export function AgentObservabilityOverview({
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
  loadOverview,
}: {
  projectId: string;
  runId: string;
  data: AgentObservabilityOverviewResponse | null;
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
  loadOverview?: typeof api.getAgentObservabilityOverview;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadOverview) return;
    void loadOverview(projectId, runId, {
      agent_id: selectedAgentId || undefined,
      event_id: selectedEventId || undefined,
      from: viewState?.from,
      to: viewState?.to,
      limit: viewState?.limit,
    })
      .then(setLiveData)
      .catch(() => undefined);
  }, [projectId, runId, selectedAgentId, selectedEventId, liveTick, loadOverview, viewState?.from, viewState?.to, viewState?.limit]);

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
          view: "agent_overview",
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
      <p className="text-sm text-paper/55" data-testid="overview-transparency-loading">
        Loading agent observability overview…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="overview-transparency-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="overview-transparency-empty">
        Select an agent to inspect the observability overview.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const header = resolved.agent;
  const result = resolved.final_result;
  const inspected = resolved.selected_event || resolved.timeline.find((row) => row.event_id === selectedEventId) || null;

  return (
    <div className="space-y-8" data-testid="overview-workspace">
      <header className="space-y-3">
        <h2 className="font-serif text-3xl text-paper">Agent Observability Overview</h2>
        <p className="text-sm text-paper/70">Run: {run.run_id}</p>
        <p className="text-sm text-paper/70" data-testid="overview-status">
          State: {run.state}
        </p>
        {header ? (
          <div data-testid="overview-header">
            <p className="text-sm text-paper/70">Agent: {header.agent_id}</p>
            <p className="text-sm text-paper/70">Role: {metric(header.role)}</p>
            <p className="text-sm text-paper/70">Viewpoint: {metric(header.viewpoint)}</p>
            <p className="text-sm text-paper/70">Responsibilities: {metric(header.responsibilities)}</p>
          </div>
        ) : null}
        {liveBanner ? (
          <p className="text-sm text-paper/70" data-testid="overview-live">
            {liveBanner}
          </p>
        ) : null}
        {resolved.live ? <p className="text-sm text-paper/70">{resolved.live_note}</p> : null}
        <p className="max-w-3xl text-sm text-paper/70">{resolved.note}</p>
        <p className="text-sm text-paper/70">{resolved.privacy_note}</p>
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
          <p className="text-sm text-paper/70" role="status" data-testid="overview-share-status">
            {shareStatus}
          </p>
        ) : null}
        {manualUrl ? (
          <label className="block text-sm text-paper/70">
            Copy URL manually
            <textarea aria-label="Copy URL manually" className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2 text-xs" readOnly value={manualUrl} data-testid="overview-manual-url" />
          </label>
        ) : null}
      </header>

      <section className="space-y-3" data-testid="overview-agents">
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
                <p className="text-xs text-paper/45">Activity: {metric(agent.activity_count)}</p>
              </button>
            ))}
          </div>
        )}
      </section>

      {!selectedAgentId ? (
        <p className="text-sm text-paper/55" data-testid="overview-select-agent">
          {resolved.empty_select || "Select an agent to inspect the observability overview."}
        </p>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="overview-metrics">
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Activity</p>
              <p className="text-lg">{metric(resolved.activity?.activity_count as number | null)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Contribution</p>
              <p className="text-lg">{metric(resolved.contribution?.contribution_units as number | null)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Findings</p>
              <p className="text-lg">{metric(resolved.impact?.findings_count as number | null)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Communications</p>
              <p className="text-lg">{metric(resolved.collaboration?.communication_count as number | null)}</p>
            </div>
          </section>

          <section className="space-y-2" data-testid="overview-activity">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Activity</h3>
            <p className="text-sm text-paper/70">Events: {metric(resolved.activity?.activity_count as number | null)}</p>
            <p className="text-sm text-paper/70">Meaningful: {metric(resolved.activity?.meaningful_event_count as number | null)}</p>
            <DetailLink href={String(resolved.activity?.href || "")} label="View Activity →" />
          </section>

          <section className="space-y-2" data-testid="overview-research">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Research & Evidence</h3>
            <p className="text-sm text-paper/70">Research activity: {metric(resolved.research?.research_activity_count as number | null)}</p>
            <p className="text-sm text-paper/70">Sources: {metric(resolved.research?.source_count as number | null)}</p>
            <p className="text-sm text-paper/70">Evidence references: {metric(resolved.evidence?.evidence_reference_count as number | null)}</p>
            <p className="text-sm text-paper/70">{resolved.evidence?.note}</p>
            <DetailLink href={String(resolved.research?.href || "")} label="View Research Transparency →" />
            <DetailLink href={String(resolved.evidence?.href || "")} label="View Evidence Transparency →" />
          </section>

          <section className="space-y-2" data-testid="overview-memory">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Memory</h3>
            <p className="text-sm text-paper/70">Stored: {metric(resolved.memory?.memory_stored_count as number | null)}</p>
            <p className="text-sm text-paper/70">Retrieved: {metric(resolved.memory?.memory_retrieval_count as number | null)}</p>
            <p className="text-sm text-paper/70">Used: {metric(resolved.memory?.memory_used_count as number | null)}</p>
            <p className="text-sm text-paper/70">{resolved.memory?.note}</p>
            <DetailLink href={String(resolved.memory?.href || "")} label="View Memory Transparency →" />
          </section>

          <section className="space-y-2" data-testid="overview-execution">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Execution & Performance</h3>
            <p className="text-sm text-paper/70">Executions: {metric(resolved.execution?.execution_count as number | null)}</p>
            <p className="text-sm text-paper/70">Duration: {metric(resolved.execution?.duration_ms as number | null)}</p>
            <p className="text-sm text-paper/70">Model calls: {metric(resolved.execution?.model_call_count as number | null)}</p>
            <p className="text-sm text-paper/70">{resolved.performance?.score_note || resolved.score_unavailable}</p>
            <DetailLink href={String(resolved.execution?.href || "")} label="View Execution Transparency →" />
            <DetailLink href={String(resolved.performance?.href || "")} label="View Performance Transparency →" />
          </section>

          <section className="space-y-2" data-testid="overview-trust">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Trust & Verification</h3>
            <p className="text-sm text-paper/70">{resolved.trust?.score_note || resolved.trust_score_unavailable}</p>
            <p className="text-sm text-paper/70">Findings: {metric(resolved.trust?.finding_count as number | null)}</p>
            <p className="text-sm text-paper/70">Ledger matched: {metric(resolved.trust?.ledger_matched as number | null)}</p>
            <p className="text-sm text-paper/70">Supported: {metric(resolved.trust?.supported as number | null)}</p>
            <DetailLink href={String(resolved.trust?.href || "")} label="View Trust Transparency →" />
          </section>

          <section className="space-y-2" data-testid="overview-contribution">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Contribution</h3>
            <p className="text-sm text-paper/70">{resolved.contribution?.note}</p>
            <p className="text-sm text-paper/70">Units: {metric(resolved.contribution?.contribution_units as number | null)}</p>
            <p className="text-sm text-paper/70">
              Percentage:{" "}
              {resolved.contribution?.contribution_percentage == null
                ? metric(resolved.contribution?.percentage_note as string | null)
                : `${resolved.contribution.contribution_percentage}%`}
            </p>
            <DetailLink href={String(resolved.contribution?.href || "")} label="View Contribution Transparency →" />
          </section>

          <section className="space-y-2" data-testid="overview-decision">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Decision & Impact</h3>
            <p className="text-sm text-paper/70">Decision influence: {metric(resolved.decision?.decision_influence_label as string | null)}</p>
            <p className="text-sm text-paper/70">{resolved.decision?.note}</p>
            <p className="text-sm text-paper/70">Observable impact findings: {metric(resolved.impact?.findings_count as number | null)}</p>
            <p className="text-sm text-paper/70">{resolved.impact?.note}</p>
            <DetailLink href={String(resolved.decision?.href || "")} label="View Decision Transparency →" />
            <DetailLink href={String(resolved.impact?.href || "")} label="View Impact Transparency →" />
          </section>

          <section className="space-y-2" data-testid="overview-collaboration">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Collaboration</h3>
            <p className="text-sm text-paper/70">{resolved.collaboration?.note}</p>
            <p className="text-sm text-paper/70">Communications: {metric(resolved.collaboration?.communication_count as number | null)}</p>
            <p className="text-sm text-paper/70">Peer communications: {metric(resolved.collaboration?.peer_count as number | null)}</p>
            <DetailLink href={String(resolved.collaboration?.href || "")} label="View Collaboration →" />
          </section>

          <section className="space-y-3" data-testid="overview-timeline">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Compact Timeline</h3>
            {!resolved.timeline.length ? (
              <p className="text-sm text-paper/55">{resolved.empty_overview}</p>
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
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="space-y-3" data-testid="overview-result">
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

      <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="overview-inspector">
        <h3 className="font-serif text-xl text-paper">Event inspector</h3>
        {inspected ? (
          <p className="text-sm text-paper/70">
            {inspected.title} · {metric(inspected.event_id)}
          </p>
        ) : (
          <p className="text-sm text-paper/55">Select a recorded event to inspect observable metadata.</p>
        )}
      </section>

      <section className="space-y-2" data-testid="overview-links">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Detailed Observability Navigation</h3>
        <ul className="flex flex-wrap gap-2 text-sm">
          {(resolved.navigation || []).map((link) => (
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
