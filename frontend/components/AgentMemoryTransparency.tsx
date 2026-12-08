"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type AgentMemoryTransparencyResponse } from "@/lib/api";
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
  if (raw.includes("memory not found")) return "Memory not found.";
  if (raw.includes("event not found")) return "Event not found for this agent.";
  return message || "Unable to load agent memory.";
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

export function AgentMemoryTransparency({
  projectId,
  runId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedAgentId,
  selectedMemoryId,
  selectedEventId,
  viewState,
  origin,
  onSelectAgent,
  onSelectMemory,
  onSelectEvent,
  onRetry,
  onResetView,
  onClearSelection,
  loadMemory,
}: {
  projectId: string;
  runId: string;
  data: AgentMemoryTransparencyResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedAgentId?: string;
  selectedMemoryId?: string;
  selectedEventId?: string;
  viewState?: ObservabilityViewState;
  origin?: string;
  onSelectAgent: (agentId: string) => void;
  onSelectMemory: (memoryId: string | null, agentId?: string | null) => void;
  onSelectEvent: (eventId: string | null, agentId?: string | null) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onClearSelection?: () => void;
  loadMemory?: typeof api.getAgentMemoryTransparency;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadMemory) return;
    void loadMemory(projectId, runId, {
      agent_id: selectedAgentId || undefined,
      memory_id: selectedMemoryId || undefined,
      event_id: selectedEventId || undefined,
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
    selectedMemoryId,
    selectedEventId,
    liveTick,
    loadMemory,
    viewState?.from,
    viewState?.to,
    viewState?.limit,
  ]);

  const resolved = liveData ?? data;
  const total = resolved?.total ?? (resolved?.records || []).length;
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
          view: "memory",
          run: runId,
          agent: selectedAgentId,
          memory: selectedMemoryId,
          event: selectedEventId,
        },
        origin ?? (typeof window !== "undefined" ? window.location.origin : undefined),
      ),
    [origin, projectId, runId, selectedAgentId, selectedMemoryId, selectedEventId, viewState],
  );

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="memory-loading">
        Loading agent memory…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="memory-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="memory-empty">
        No recorded memory activity for this agent.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const selected = resolved.selected_agent || resolved.agents.find((row) => row.agent_id === selectedAgentId) || null;
  const inspected = resolved.selected_memory || resolved.records.find((row) => row.memory_id === selectedMemoryId) || null;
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
      label: "Memory",
      href: buildObservabilityViewUrl(projectId, { view: "memory", run: runId, agent: selectedAgentId }),
    },
  ];

  return (
    <div className="space-y-8" data-testid="memory-workspace">
      <header className="space-y-3">
        <h2 className="font-serif text-3xl text-paper">Agent Memory</h2>
        <p className="text-sm text-paper/70">Run: {run.run_id}</p>
        <p className="text-sm text-paper/70">State: {run.state}</p>
        {liveBanner ? (
          <p className="text-sm text-paper/70" data-testid="memory-live">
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
          <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" aria-label="Clear Selection" onClick={() => onClearSelection?.()}>
            Clear Selection
          </button>
        </div>
        {shareStatus ? (
          <p className="text-sm text-paper/70" role="status" data-testid="memory-share-status">
            {shareStatus}
          </p>
        ) : null}
        {manualUrl ? (
          <label className="block text-sm text-paper/70">
            Copy URL manually
            <textarea aria-label="Copy URL manually" className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2 text-xs" readOnly value={manualUrl} data-testid="memory-manual-url" />
          </label>
        ) : null}
      </header>

      <nav className="flex flex-wrap items-center gap-2 text-sm" data-testid="memory-breadcrumbs" aria-label="Memory">
        {crumbs.map((crumb, index) => (
          <span key={crumb.label} className="flex items-center gap-2">
            {index > 0 ? <span className="text-paper/40">→</span> : null}
            <Link href={crumb.href} className="text-brass-400">
              {crumb.label}
            </Link>
          </span>
        ))}
      </nav>

      <section className="space-y-3" data-testid="memory-agents">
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
                <p className="text-xs text-paper/45">{agent.memory_count} memories</p>
              </button>
            ))}
          </div>
        )}
      </section>

      {selected ? (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" data-testid="memory-summary">
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Memory Stored</p>
              <p className="text-lg">{metric(resolved.summary?.memory_stored_count)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Memory Retrieved</p>
              <p className="text-lg">{metric(resolved.summary?.memory_retrieval_count)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Memory Used</p>
              <p className="text-lg">{metric(resolved.summary?.memory_used_count)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Memory Scope</p>
              <p className="text-lg">{metric(resolved.summary?.memory_scope)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Memory Records</p>
              <p className="text-lg">{metric(resolved.summary?.memory_record_count)}</p>
            </div>
          </section>

          <section className="rounded-xl border border-white/10 p-4" data-testid="memory-ownership">
            <h3 className="font-serif text-xl text-paper">Memory Ownership</h3>
            <p className="text-sm text-paper/70">Selected Agent: {selected.role || selected.agent_id}</p>
            <p className="text-sm text-paper/70">Agent ID: {selected.agent_id}</p>
            <p className="text-sm text-paper/70">Run ID: {run.run_id}</p>
            <p className="text-sm text-paper/70">Project ID: {resolved.project_id}</p>
            <p className="text-sm text-paper/70">Records shown: {resolved.records.length}</p>
            <p className="text-sm text-paper/70">Scope: {metric(selected.memory_scope)}</p>
            <p className="text-sm text-paper/70">{resolved.ownership_note}</p>
          </section>

          <section className="space-y-3" data-testid="memory-records">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Memory records</h3>
            <p className="text-sm text-paper/70">{resolved.memory_note}</p>
            {!resolved.records.length ? (
              <p className="text-sm text-paper/55">{resolved.empty_state || resolved.empty_activity}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="text-xs uppercase tracking-[0.12em] text-paper/45">
                    <tr>
                      <th className="px-2 py-2">Memory ID</th>
                      <th className="px-2 py-2">Timestamp</th>
                      <th className="px-2 py-2">Scope</th>
                      <th className="px-2 py-2">Type</th>
                      <th className="px-2 py-2">Source</th>
                      <th className="px-2 py-2">Stored</th>
                      <th className="px-2 py-2">Used</th>
                      <th className="px-2 py-2">Retrievals</th>
                      <th className="px-2 py-2">Related Event</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resolved.records.map((row) => (
                      <tr key={row.memory_id}>
                        <td className="px-2 py-2">
                          <button type="button" className={`text-left ${selectedMemoryId === row.memory_id ? "text-brass-400" : ""}`} onClick={() => onSelectMemory(row.memory_id, row.agent_id)}>
                            {row.memory_id}
                          </button>
                        </td>
                        <td className="px-2 py-2">{dateLabel(row.timestamp)}</td>
                        <td className="px-2 py-2">{metric(row.scope)}</td>
                        <td className="px-2 py-2">{metric(row.memory_type)}</td>
                        <td className="px-2 py-2">{metric(row.source_type)}</td>
                        <td className="px-2 py-2">{metric(row.stored)}</td>
                        <td className="px-2 py-2">{metric(row.used_count)}</td>
                        <td className="px-2 py-2">{metric(row.retrieval_count)}</td>
                        <td className="px-2 py-2">{metric(row.related_event_id)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="space-y-3" data-testid="memory-timeline">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Retrieval timeline</h3>
            {!resolved.timeline.length ? (
              <p className="text-sm text-paper/55">{resolved.empty_retrieval}</p>
            ) : (
              <ol className="space-y-2">
                {resolved.timeline.map((item, index) => (
                  <li key={`${item.category}-${item.event_id || item.memory_id}-${index}`}>
                    <button
                      type="button"
                      className="w-full rounded-xl border border-white/10 px-3 py-2 text-left text-sm"
                      onClick={() => {
                        if (item.event_id) onSelectEvent(item.event_id, selectedAgentId);
                        else if (item.memory_id) onSelectMemory(item.memory_id, selectedAgentId);
                      }}
                    >
                      <p className="text-xs text-paper/45">{dateLabel(item.timestamp)}</p>
                      <p>{item.category}</p>
                      <p className="text-xs text-paper/45">Event: {metric(item.event_id)}</p>
                      <p className="text-xs text-paper/45">Memory: {(item.memory_ids || []).join(", ") || metric(item.memory_id)}</p>
                      <p className="text-xs text-paper/45">Stage: {metric(item.stage)}</p>
                      <p className="text-xs text-paper/45">Status: {metric(item.status)}</p>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {resolved.research_relationships.length ? (
            <section className="space-y-2" data-testid="memory-research">
              <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Related Research</h3>
              <ul className="space-y-2 text-sm">
                {resolved.research_relationships.map((item) => (
                  <li key={`${item.memory_id}-${item.research_event_id}`} className="rounded-xl border border-white/10 px-3 py-2">
                    <p>{resolved.related_note}</p>
                    <p className="text-xs text-paper/45">Research event: {metric(item.research_event_id)}</p>
                    <p className="text-xs text-paper/45">Source: {metric(item.source_id)}</p>
                    <p className="text-xs text-paper/45">{dateLabel(item.timestamp)}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {resolved.communication_relationships.length ? (
            <section className="space-y-2" data-testid="memory-communications">
              <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Related Communication</h3>
              <p className="text-sm text-paper/70">{resolved.communication_note}</p>
              <ul className="space-y-2 text-sm">
                {resolved.communication_relationships.map((item) => (
                  <li key={item.communication_id || item.timestamp} className="rounded-xl border border-white/10 px-3 py-2">
                    <p>
                      {item.sender_agent_id} → {item.receiver_agent_id}
                    </p>
                    <p className="text-xs text-paper/45">{metric(item.communication_id)}</p>
                    <p className="text-xs text-paper/45">{metric(item.communication_type)}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : (
        <p className="text-sm text-paper/55" data-testid="memory-select-agent">
          Select an agent to inspect memory metadata.
        </p>
      )}

      <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="memory-inspector">
        <h3 className="font-serif text-xl text-paper">Memory inspector</h3>
        {inspected ? (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-paper/45">Memory ID</dt>
              <dd>{inspected.memory_id}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Agent</dt>
              <dd>{metric(inspected.agent_id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Run</dt>
              <dd>{metric(inspected.run_id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Project</dt>
              <dd>{metric(inspected.project_id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Timestamp</dt>
              <dd>{dateLabel(inspected.timestamp)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Scope</dt>
              <dd>{metric(inspected.scope)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Memory type</dt>
              <dd>{metric(inspected.memory_type)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Source type</dt>
              <dd>{metric(inspected.source_type)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Retrieval count</dt>
              <dd>{metric(inspected.retrieval_count)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Used count</dt>
              <dd>{metric(inspected.used_count)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Related event</dt>
              <dd>{metric(inspected.related_event_id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Related source</dt>
              <dd>{metric(inspected.related_source_id)}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-paper/55">Select a memory record to inspect observable metadata.</p>
        )}
        <p className="text-sm text-paper/70">{resolved.memory_note}</p>
        <p className="text-sm text-paper/70">{resolved.event_note}</p>
      </section>

      <section className="space-y-2" data-testid="memory-related">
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
