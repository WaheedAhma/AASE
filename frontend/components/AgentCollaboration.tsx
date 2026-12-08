"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type AgentCollaborationResponse } from "@/lib/api";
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
  if (raw.includes("communication not found")) return "Communication not found.";
  if (raw.includes("event not found")) return "Event not found for this agent.";
  return message || "Unable to load agent collaboration.";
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

export function AgentCollaboration({
  projectId,
  runId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedAgentId,
  selectedCommunicationId,
  selectedEventId,
  viewState,
  origin,
  onSelectAgent,
  onSelectCommunication,
  onRetry,
  onResetView,
  onClearSelection,
  loadCollaboration,
}: {
  projectId: string;
  runId: string;
  data: AgentCollaborationResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedAgentId?: string;
  selectedCommunicationId?: string;
  selectedEventId?: string;
  viewState?: ObservabilityViewState;
  origin?: string;
  onSelectAgent: (agentId: string) => void;
  onSelectCommunication: (communicationId: string | null, agentId?: string | null) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onClearSelection?: () => void;
  loadCollaboration?: typeof api.getAgentCollaboration;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadCollaboration) return;
    void loadCollaboration(projectId, runId, {
      agent_id: selectedAgentId || undefined,
      communication_id: selectedCommunicationId || undefined,
      event_id: selectedEventId || undefined,
    })
      .then(setLiveData)
      .catch(() => undefined);
  }, [projectId, runId, selectedAgentId, selectedCommunicationId, selectedEventId, liveTick, loadCollaboration]);

  const resolved = liveData ?? data;
  const total = (resolved?.communications || []).length;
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
          view: "collaboration",
          run: runId,
          agent: selectedAgentId,
          communication: selectedCommunicationId,
          event: selectedEventId,
        },
        origin ?? (typeof window !== "undefined" ? window.location.origin : undefined),
      ),
    [origin, projectId, runId, selectedAgentId, selectedCommunicationId, selectedEventId, viewState],
  );

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="collaboration-loading">
        Loading agent collaboration…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="collaboration-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="collaboration-empty">
        No recorded agent-to-agent communication.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const edges = resolved.collaboration.edges || [];
  const selected = resolved.selected_agent;
  const selectedComm = resolved.selected_communication;
  const timeline = selectedAgentId
    ? resolved.communications.filter(
        (item) => item.sender_agent_id === selectedAgentId || item.receiver_agent_id === selectedAgentId,
      )
    : resolved.communications;
  const crumbs = [
    { label: "Project", href: `/workspace/${projectId}/observability` },
    { label: "Run", href: `/workspace/${projectId}/runs/${runId}` },
    { label: "Agents", href: `/workspace/${projectId}/runs/${runId}/agents` },
    {
      label: "Collaboration",
      href: buildObservabilityViewUrl(projectId, { view: "collaboration", run: runId, agent: selectedAgentId }),
    },
  ];

  return (
    <div className="space-y-8" data-testid="collaboration-workspace">
      <header className="space-y-3">
        <h2 className="font-serif text-3xl text-paper">Agent Collaboration</h2>
        <p className="text-sm text-paper/70">Run: {run.run_id}</p>
        {liveBanner ? (
          <p className="text-sm text-paper/70" data-testid="collaboration-live">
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
          <p className="text-sm text-paper/70" role="status" data-testid="collaboration-share-status">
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
              data-testid="collaboration-manual-url"
            />
          </label>
        ) : null}
      </header>

      <nav className="flex flex-wrap items-center gap-2 text-sm" data-testid="collaboration-breadcrumbs" aria-label="Collaboration">
        {crumbs.map((crumb, index) => (
          <span key={crumb.label} className="flex items-center gap-2">
            {index > 0 ? <span className="text-paper/40">→</span> : null}
            <Link href={crumb.href} className="text-brass-400">
              {crumb.label}
            </Link>
          </span>
        ))}
      </nav>

      <section className="space-y-3" data-testid="collaboration-agents">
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
                <p className="text-xs text-paper/45">{agent.activity_count} activities</p>
                <p className="text-xs text-paper/45">{agent.memory_stored} memories</p>
                <p className="text-xs text-paper/45">{metric(agent.communication_sent)} sent</p>
                <p className="text-xs text-paper/45">{metric(agent.communication_received)} received</p>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3" data-testid="collaboration-graph">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Collaboration graph</h3>
        <p className="text-sm text-paper/70">{resolved.graph_note}</p>
        {!edges.length ? (
          <p className="text-sm text-paper/55">{resolved.empty_graph || resolved.collaboration.note}</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {edges.map((edge) => (
              <li key={`${edge.sender_agent_id}-${edge.receiver_agent_id}`}>
                {edge.sender_agent_id} → {edge.receiver_agent_id}
                {edge.count != null ? ` · ${edge.count}` : ""}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3" data-testid="collaboration-timeline">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Communication timeline</h3>
        {!timeline.length ? (
          <p className="text-sm text-paper/55">{resolved.empty_communications}</p>
        ) : (
          <ul className="space-y-2">
            {timeline.map((item) => {
              const id = item.communication_id;
              return (
                <li key={id || `${item.timestamp}-${item.sender_agent_id}`}>
                  <button
                    type="button"
                    className={`w-full rounded-xl border px-3 py-2 text-left text-sm ${
                      selectedCommunicationId === id ? "border-brass-500/50 bg-white/5" : "border-white/10"
                    }`}
                    onClick={() => onSelectCommunication(id, item.sender_agent_id)}
                  >
                    <p className="text-xs text-paper/45">{dateLabel(item.timestamp)}</p>
                    <p>
                      {item.sender_agent_id} → {item.receiver_agent_id}
                    </p>
                    <p className="text-xs text-paper/45">{metric(item.communication_type)}</p>
                    <p className="text-xs text-paper/45">communication {id || "—"}</p>
                    <p className="text-xs text-paper/45">event {item.related_event_id || "—"}</p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {selected ? (
        <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="collaboration-selected-agent">
          <h3 className="font-serif text-xl text-paper">Selected agent</h3>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-paper/45">Role</dt>
              <dd>{metric(selected.role)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Viewpoint</dt>
              <dd>{metric(selected.viewpoint)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Activity</dt>
              <dd>{metric(selected.activity_count)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Communications sent</dt>
              <dd>{metric(selected.communication_sent)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Communications received</dt>
              <dd>{metric(selected.communication_received)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Memory stored</dt>
              <dd>{metric(selected.memory_stored)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Memory used</dt>
              <dd>{metric(selected.memory_used)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Model calls</dt>
              <dd>{metric(selected.model_calls)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Execution</dt>
              <dd>{metric(selected.execution_count)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Contribution</dt>
              <dd>{metric(selected.contribution_units)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Contribution percentage</dt>
              <dd>{metric(selected.contribution_percentage)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Impact</dt>
              <dd>{metric(selected.decision_influence)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Decision influence</dt>
              <dd>{metric(selected.decision_influence)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Peer count</dt>
              <dd>{metric(selected.peer_count)}</dd>
            </div>
          </dl>
        </section>
      ) : null}

      <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="collaboration-inspector">
        <h3 className="font-serif text-xl text-paper">Selected communication</h3>
        {selectedComm ? (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-paper/45">Communication ID</dt>
              <dd>{metric(selectedComm.communication_id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Sender</dt>
              <dd>{metric(selectedComm.sender_agent_id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Receiver</dt>
              <dd>{metric(selectedComm.receiver_agent_id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Type</dt>
              <dd>{metric(selectedComm.communication_type)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Timestamp</dt>
              <dd>{dateLabel(selectedComm.timestamp)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Related event</dt>
              <dd>{metric(selectedComm.related_event_id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Source</dt>
              <dd>{selectedComm.source_kind === "messagebus" ? "MessageBus" : metric(selectedComm.source_kind)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Source event</dt>
              <dd>{metric(selectedComm.source_event_id)}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-paper/55">Select a communication to inspect routing metadata.</p>
        )}
        <p className="text-sm text-paper/70">{resolved.communication_note}</p>
      </section>

      <section className="space-y-2" data-testid="collaboration-related">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Related observability</h3>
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
