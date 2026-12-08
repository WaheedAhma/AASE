"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type AgentResearchTransparencyResponse } from "@/lib/api";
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
  if (raw.includes("source not found")) return "Source not found.";
  if (raw.includes("event not found")) return "Event not found for this agent.";
  return message || "Unable to load agent research.";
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

export function AgentResearchTransparency({
  projectId,
  runId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedAgentId,
  selectedEventId,
  selectedSourceId,
  viewState,
  origin,
  onSelectAgent,
  onSelectEvent,
  onSelectSource,
  onRetry,
  onResetView,
  onClearSelection,
  loadResearch,
}: {
  projectId: string;
  runId: string;
  data: AgentResearchTransparencyResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedAgentId?: string;
  selectedEventId?: string;
  selectedSourceId?: string;
  viewState?: ObservabilityViewState;
  origin?: string;
  onSelectAgent: (agentId: string) => void;
  onSelectEvent: (eventId: string | null, agentId?: string | null) => void;
  onSelectSource?: (sourceId: string | null, agentId?: string | null) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onClearSelection?: () => void;
  loadResearch?: typeof api.getAgentResearchTransparency;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadResearch) return;
    void loadResearch(projectId, runId, {
      agent_id: selectedAgentId || undefined,
      event_id: selectedEventId || undefined,
      source_id: selectedSourceId || undefined,
      from: viewState?.from,
      to: viewState?.to,
      limit: viewState?.limit,
    })
      .then(setLiveData)
      .catch(() => undefined);
  }, [
    projectId,
    runId,
    selectedAgentId,
    selectedEventId,
    selectedSourceId,
    liveTick,
    loadResearch,
    viewState?.from,
    viewState?.to,
    viewState?.limit,
  ]);

  const resolved = liveData ?? data;
  const total = resolved?.total ?? (resolved?.research_activities || []).length;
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
          view: "research",
          run: runId,
          agent: selectedAgentId,
          event: selectedEventId,
          source: selectedSourceId,
        },
        origin ?? (typeof window !== "undefined" ? window.location.origin : undefined),
      ),
    [origin, projectId, runId, selectedAgentId, selectedEventId, selectedSourceId, viewState],
  );

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="research-loading">
        Loading agent research…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="research-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="research-empty">
        Select an agent to inspect research activity.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const selected = resolved.selected_agent || resolved.agents.find((row) => row.agent_id === selectedAgentId) || null;
  const summary = resolved.summary;
  const inspected =
    resolved.selected_event ||
    resolved.research_activities.find((row) => row.event_id === selectedEventId) ||
    null;
  const selectedSource =
    resolved.selected_source || resolved.sources.find((row) => row.source_id === selectedSourceId) || null;
  const crumbs = [
    { label: "Project", href: `/workspace/${projectId}/observability` },
    { label: "Run", href: `/workspace/${projectId}/runs/${runId}` },
    { label: "Agents", href: `/workspace/${projectId}/runs/${runId}/agents` },
    {
      label: "Research",
      href: buildObservabilityViewUrl(projectId, { view: "research", run: runId, agent: selectedAgentId }),
    },
  ];

  return (
    <div className="space-y-8" data-testid="research-workspace">
      <header className="space-y-3">
        <h2 className="font-serif text-3xl text-paper">Agent Research</h2>
        <p className="text-sm text-paper/70">Run: {run.run_id}</p>
        <p className="text-sm text-paper/70">State: {run.state}</p>
        {selected ? <p className="text-sm text-paper/70">Agent: {selected.agent_id}</p> : null}
        {liveBanner ? (
          <p className="text-sm text-paper/70" data-testid="research-live">
            {liveBanner}
          </p>
        ) : null}
        <p className="max-w-3xl text-sm text-paper/70">{resolved.note}</p>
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
          <p className="text-sm text-paper/70" role="status" data-testid="research-share-status">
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
              data-testid="research-manual-url"
            />
          </label>
        ) : null}
      </header>

      <nav className="flex flex-wrap items-center gap-2 text-sm" data-testid="research-breadcrumbs" aria-label="Research">
        {crumbs.map((crumb, index) => (
          <span key={crumb.label} className="flex items-center gap-2">
            {index > 0 ? <span className="text-paper/40">→</span> : null}
            <Link href={crumb.href} className="text-brass-400">
              {crumb.label}
            </Link>
          </span>
        ))}
      </nav>

      <section className="space-y-3" data-testid="research-agents">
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
                <p className="text-xs text-paper/45">{metric(agent.viewpoint)}</p>
                <p className="text-xs text-paper/45">{agent.research_activity_count} research activities</p>
                <p className="text-xs text-paper/45">{metric(agent.evidence_reference_count)} evidence references</p>
                <p className="text-xs text-paper/45">{agent.memory_stored} memory activity</p>
              </button>
            ))}
          </div>
        )}
      </section>

      {!selectedAgentId ? (
        <p className="text-sm text-paper/55" data-testid="research-select-agent">
          {resolved.empty_agent || "Select an agent to inspect research activity."}
        </p>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" data-testid="research-summary">
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Research Activity</p>
              <p className="text-lg">{metric(summary?.research_activity_count)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Evidence References</p>
              <p className="text-lg">{metric(summary?.evidence_reference_count)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Sources</p>
              <p className="text-lg">{metric(summary?.source_reference_count)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Memory</p>
              <p className="text-lg">{metric(selected?.memory_stored)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Timeline</p>
              <p className="text-xs text-paper/70">First: {dateLabel(summary?.first_research_at)}</p>
              <p className="text-xs text-paper/70">Last: {dateLabel(summary?.last_research_at)}</p>
            </div>
          </section>

          <section className="space-y-3" data-testid="research-timeline">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Research timeline</h3>
            {!resolved.research_activities.length ? (
              <p className="text-sm text-paper/55">{resolved.empty_research}</p>
            ) : (
              <ol className="relative space-y-4 border-l border-white/10 pl-6">
                {resolved.research_activities.map((item) => (
                  <li key={item.event_id}>
                    <button
                      type="button"
                      className={`w-full rounded-xl border px-3 py-3 text-left text-sm ${
                        selectedEventId === item.event_id ? "border-brass-500/50 bg-white/5" : "border-white/10"
                      }`}
                      onClick={() => onSelectEvent(item.event_id, item.agent_id)}
                    >
                      <p className="text-xs text-paper/45">{timeLabel(item.timestamp)}</p>
                      <p>{item.agent_id}</p>
                      <p className="text-xs uppercase tracking-[0.12em] text-brass-400">{item.category}</p>
                      <p>{item.title}</p>
                      <p className="text-xs text-paper/45">Stage: {metric(item.stage)}</p>
                      <p className="text-xs text-paper/45">Status: {metric(item.status)}</p>
                      <p className="text-xs text-paper/45">Event: {item.event_id}</p>
                      <p className="text-xs text-paper/45">Source kind: {metric(item.source_kind)}</p>
                      <p className="text-xs text-paper/45">Evidence references: {metric(item.evidence_reference_count)}</p>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="space-y-3" data-testid="research-sources">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Sources</h3>
            {!resolved.sources.length ? (
              <p className="text-sm text-paper/55">{resolved.empty_source}</p>
            ) : (
              <ul className="space-y-2">
                {resolved.sources.map((item) => (
                  <li key={item.source_id}>
                    <button
                      type="button"
                      className={`w-full rounded-xl border px-3 py-2 text-left text-sm ${
                        selectedSourceId === item.source_id ? "border-brass-500/50 bg-white/5" : "border-white/10"
                      }`}
                      onClick={() => onSelectSource?.(item.source_id, selectedAgentId)}
                    >
                      <p>Source</p>
                      <p>{item.source_id}</p>
                      <p className="text-xs text-paper/45">Type: {metric(item.source_type)}</p>
                      <p className="text-xs text-paper/45">References: {metric(item.reference_count)}</p>
                      <p className="text-xs text-paper/45">Related event: {metric(item.source_event_id)}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3" data-testid="research-evidence">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Evidence references</h3>
            <p className="text-sm text-paper/70">{resolved.evidence_note}</p>
            {!resolved.evidence_references.length ? (
              <p className="text-sm text-paper/55">{resolved.empty_evidence}</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {resolved.evidence_references.map((item) => (
                  <li key={item.evidence_id} className="rounded-xl border border-white/10 px-3 py-2">
                    <p>{item.evidence_id}</p>
                    <p className="text-xs text-paper/45">Source kind: {metric(item.source_kind)}</p>
                    <p className="text-xs text-paper/45">Related event: {metric(item.related_event_id)}</p>
                    <p className="text-xs text-paper/45">{dateLabel(item.timestamp)}</p>
                    {item.related_event_id && selectedAgentId ? (
                      <Link
                        href={`/workspace/${projectId}/runs/${runId}/agents/replay?agent=${encodeURIComponent(selectedAgentId)}&event=${encodeURIComponent(item.related_event_id)}`}
                        className="text-xs text-brass-400"
                      >
                        View Event
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3" data-testid="research-memory">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Memory</h3>
            <p className="text-sm text-paper/70">{resolved.memory_note}</p>
            {!resolved.memory_relationships.length ? (
              <p className="text-sm text-paper/55">No recorded memory relationship.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {resolved.memory_relationships.map((item) => (
                  <li key={`${item.memory_id}-${item.related_research_event_id}`} className="rounded-xl border border-white/10 px-3 py-2">
                    <p>{metric(item.memory_id)}</p>
                    <p className="text-xs text-paper/45">Scope: {metric(item.scope)}</p>
                    <p className="text-xs text-paper/45">Type: {metric(item.memory_type)}</p>
                    <p className="text-xs text-paper/45">Source type: {metric(item.source_type)}</p>
                    <p className="text-xs text-paper/45">Retrievals: {metric(item.retrieval_count)}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3" data-testid="research-communications">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Communication relationships</h3>
            <p className="text-sm text-paper/70">{resolved.communication_note}</p>
            {!resolved.communication_relationships.length ? null : (
              <ul className="space-y-2 text-sm">
                {resolved.communication_relationships.map((item) => (
                  <li key={item.communication_id || `${item.timestamp}`} className="rounded-xl border border-white/10 px-3 py-2">
                    <p>
                      {item.sender_agent_id} → {item.receiver_agent_id}
                    </p>
                    <p className="text-xs text-paper/45">{metric(item.communication_type)}</p>
                    <p className="text-xs text-paper/45">{metric(item.communication_id)}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3" data-testid="research-decisions">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Related observable records</h3>
            {!resolved.decision_relationships.length ? null : (
              <ul className="space-y-2 text-sm">
                {resolved.decision_relationships.map((item) => (
                  <li key={`${item.kind}-${item.related_id}`} className="rounded-xl border border-white/10 px-3 py-2">
                    <p>{resolved.decision_note}</p>
                    <p className="text-xs text-paper/45">{metric(item.kind)}</p>
                    <p className="text-xs text-paper/45">{metric(item.related_id)}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="research-inspector">
        <h3 className="font-serif text-xl text-paper">Event inspector</h3>
        {inspected ? (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-paper/45">Event ID</dt>
              <dd>{metric(inspected.event_id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Event type</dt>
              <dd>{metric(inspected.event_type)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Stage</dt>
              <dd>{metric(inspected.stage)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Timestamp</dt>
              <dd>{dateLabel(inspected.timestamp)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Status</dt>
              <dd>{metric(inspected.status)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Agent</dt>
              <dd>{metric(inspected.agent_id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Source kind</dt>
              <dd>{metric(inspected.source_kind)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Evidence references</dt>
              <dd>{inspected.evidence_reference_ids.join(", ") || metric(inspected.evidence_reference_count)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Related memory</dt>
              <dd>{metric(inspected.related_memory_id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Related candidate</dt>
              <dd>{metric(inspected.related_candidate_id)}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-paper/55">Select a research event to inspect observable metadata.</p>
        )}
        {selectedSource ? (
          <p className="text-sm text-paper/70">Selected source: {selectedSource.source_id}</p>
        ) : null}
        <p className="text-sm text-paper/70">{resolved.event_note}</p>
      </section>

      <section className="space-y-2" data-testid="research-related">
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
