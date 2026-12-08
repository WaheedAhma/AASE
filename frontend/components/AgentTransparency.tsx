"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { api, type AgentTransparencyResponse } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { buildObservabilityViewUrl } from "@/lib/observabilityView";

function metric(value: number | boolean | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Not available";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function runMetric(value: number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "Not available for this run";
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
  return message || "Unable to load agent transparency.";
}

export function AgentTransparencyAsk({
  projectId,
  onStarted,
}: {
  projectId: string;
  onStarted?: (runId: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const query = String(data.get("query") ?? "").trim();
    const fileInput = form.elements.namedItem("file") as HTMLInputElement;
    const file = fileInput.files?.[0];
    if (!query && !file) {
      setMessage("Ask something or upload a PDF first.");
      return;
    }
    setPending(true);
    setMessage(null);
    try {
      if (file) {
        const uploaded = await api.uploadSource(projectId, file, "uploaded_document");
        setMessage(`Document received: ${uploaded.filename ?? "document"}`);
      }
      const run = await api.createRun({
        project_id: projectId,
        query: query || "Review the uploaded document for this project.",
        mode: "combined",
        profile: "standard",
        domain: "product_launch",
      });
      form.reset();
      onStarted?.(run.id);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not start the run");
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      className="space-y-3 rounded-2xl border border-white/10 p-4"
      data-testid="transparency-ask"
    >
      <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Ask something…</p>
      <textarea
        name="query"
        rows={4}
        placeholder="Ask something..."
        className="w-full rounded-xl border border-white/10 bg-ink-900 px-3 py-2 text-sm text-paper outline-none focus:border-brass-500"
        aria-label="Ask something"
      />
      <label className="block text-sm text-paper/70">
        Upload PDF
        <input name="file" type="file" accept=".pdf,.docx,.txt,.md" className="mt-1 block text-xs" />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded-full bg-brass-500 px-4 py-2 text-sm font-medium text-ink-950 disabled:opacity-50"
      >
        {pending ? "Starting…" : "Send"}
      </button>
      {message ? <p className="text-xs text-paper/55">{message}</p> : null}
    </form>
  );
}

export function AgentTransparency({
  projectId,
  runId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedAgentId,
  selectedEventId,
  onSelectAgent,
  onSelectEvent,
  onRetry,
  onStarted,
  loadTransparency,
  onResetView,
  onClearSelection,
}: {
  projectId: string;
  runId: string;
  data: AgentTransparencyResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedAgentId?: string;
  selectedEventId?: string;
  onSelectAgent: (agentId: string | null) => void;
  onSelectEvent: (eventId: string | null) => void;
  onRetry: () => void;
  onStarted?: (runId: string) => void;
  loadTransparency?: typeof api.getAgentTransparency;
  onResetView?: () => void;
  onClearSelection?: () => void;
}) {
  const [liveData, setLiveData] = useState(data);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadTransparency) return;
    void loadTransparency(projectId, runId)
      .then(setLiveData)
      .catch(() => undefined);
  }, [projectId, runId, liveTick, loadTransparency]);

  const resolved = liveData ?? data;

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="transparency-loading">
        Loading agent transparency…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="transparency-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }

  const run = resolved?.run;
  const selected = resolved?.selected;
  const liveBanner = connectionCopy(connection, resolved?.live, run?.terminal);
  const empty = resolved && !resolved.agents.length;
  const edges = resolved?.communication_graph?.edges || [];

  return (
    <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)_16rem]" data-testid="transparency-panel">
      <aside className="space-y-3" data-testid="transparency-agents">
        <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Agents</p>
        {empty ? (
          <p className="text-sm text-paper/55" data-testid="transparency-empty">
            No agents recorded for this run.
          </p>
        ) : null}
        <ul className="space-y-2">
          {(resolved?.agents || []).map((agent) => (
            <li key={agent.agent_id}>
              <button
                type="button"
                className={`w-full rounded-xl border px-3 py-2 text-left text-sm ${
                  selectedAgentId === agent.agent_id ? "border-brass-500/50 bg-white/5" : "border-white/10"
                }`}
                onClick={() => onSelectAgent(agent.agent_id)}
              >
                <p>
                  {agent.status === "active" || resolved?.live ? "● " : ""}
                  {agent.agent_id}
                </p>
                <p className="text-xs text-paper/45">{agent.role ?? "Not available"}</p>
                <p className="text-xs text-paper/45">
                  {agent.activity_count === 0 ? "0 recorded activities" : `${agent.activity_count} activities`}
                </p>
              </button>
              <Link
                href={buildObservabilityViewUrl(projectId, { view: "profile", run: runId, agent: agent.agent_id })}
                className="mt-1 inline-block text-xs text-brass-400"
              >
                View Profile
              </Link>
              <Link
                href={buildObservabilityViewUrl(projectId, { view: "activity", run: runId, agent: agent.agent_id })}
                className="ml-3 mt-1 inline-block text-xs text-brass-400"
              >
                View Activity
              </Link>
            </li>
          ))}
        </ul>
      </aside>

      <div className="space-y-6 min-w-0">
        {onResetView || onClearSelection ? (
          <div className="flex flex-wrap gap-2">
            {onResetView ? (
              <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" aria-label="Reset View" onClick={onResetView}>
                Reset View
              </button>
            ) : null}
            {onClearSelection ? (
              <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" aria-label="Clear Selection" onClick={onClearSelection}>
                Clear Selection
              </button>
            ) : null}
          </div>
        ) : null}
        <p className="max-w-3xl text-sm text-paper/70">{resolved?.note}</p>
        {liveBanner ? (
          <p className="text-sm text-paper/55" data-testid="transparency-live">
            {liveBanner}
          </p>
        ) : null}
        <section className="rounded-2xl border border-white/10 p-4" data-testid="transparency-run">
          <h2 className="font-serif text-2xl text-paper">Current Run</h2>
          <p className="mt-2 text-sm">{run?.question}</p>
          <p className="text-xs text-paper/45">
            {run?.run_id} · {run?.live ? "● Live" : run?.state}
          </p>
          {(resolved?.user_input.documents || []).length ? (
            <ul className="mt-3 space-y-1 text-xs text-paper/60" data-testid="transparency-documents">
              {resolved?.user_input.documents.map((doc) => (
                <li key={doc.id}>
                  Document received · {doc.document_type ?? doc.source_class} · {doc.filename ?? "Not available"}
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        {selected ? (
          <>
            <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="transparency-identity">
              <h2 className="font-serif text-2xl text-paper">{selected.identity.agent_id}</h2>
              <dl className="grid gap-2 sm:grid-cols-2 text-sm">
                <div>
                  <dt className="text-paper/45">Role</dt>
                  <dd>{metric(selected.identity.role)}</dd>
                </div>
                <div>
                  <dt className="text-paper/45">Viewpoint</dt>
                  <dd>{metric(selected.identity.viewpoint)}</dd>
                </div>
                <div>
                  <dt className="text-paper/45">Memory scope</dt>
                  <dd>{metric(selected.identity.memory_scope)}</dd>
                </div>
                <div>
                  <dt className="text-paper/45">Status</dt>
                  <dd>{metric(selected.identity.status)}</dd>
                </div>
                <div>
                  <dt className="text-paper/45">Started</dt>
                  <dd>{selected.identity.started_at ? dateLabel(selected.identity.started_at) : "Not available"}</dd>
                </div>
                <div>
                  <dt className="text-paper/45">Run ID</dt>
                  <dd>{selected.identity.run_id}</dd>
                </div>
              </dl>
            </section>

            <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="transparency-config">
              <h2 className="font-serif text-xl text-paper">Role / Viewpoint / Responsibilities</h2>
              <p className="text-sm">Role: {metric(selected.configuration.role)}</p>
              <p className="text-sm">Configured viewpoint: {metric(selected.configuration.viewpoint)}</p>
              <p className="text-sm">Responsibilities: {metric(selected.configuration.responsibilities)}</p>
              <p className="text-sm">Prompt status: {selected.configuration.prompt_status}</p>
              <div className="rounded-xl border border-white/10 p-3" data-testid="transparency-private-prompt">
                <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Private system instructions</p>
                <p className="mt-1 text-sm text-paper/70">{resolved?.prompt_note}</p>
              </div>
            </section>

            <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="transparency-collected">
              <h2 className="font-serif text-xl text-paper">Collected Information</h2>
              {selected.collected.length ? (
                <ul className="space-y-2 text-sm">
                  {selected.collected.map((item) => (
                    <li key={item.event_id || item.title} className="rounded-lg border border-white/10 p-3">
                      <p>{item.title}</p>
                      <p className="text-xs text-paper/45">Source: {item.source}</p>
                      <p className="text-xs text-paper/45">
                        Evidence references: {runMetric(item.evidence_reference_count)}
                      </p>
                      <p className="text-xs text-paper/45">Status: {item.status}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-paper/55">No recorded collected information for this agent.</p>
              )}
            </section>

            <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="transparency-memory">
              <h2 className="font-serif text-xl text-paper">Memory</h2>
              <dl className="grid gap-2 sm:grid-cols-3 text-sm">
                <div>
                  <dt className="text-paper/45">Stored</dt>
                  <dd>{runMetric(selected.memory.stored)}</dd>
                </div>
                <div>
                  <dt className="text-paper/45">Used</dt>
                  <dd>{runMetric(selected.memory.used)}</dd>
                </div>
                <div>
                  <dt className="text-paper/45">Memory scope</dt>
                  <dd>{metric(selected.memory.memory_scope)}</dd>
                </div>
              </dl>
              <p className="text-xs text-paper/45">Recent memory activity</p>
              <ul className="space-y-1 text-sm">
                {selected.memory.records.map((row) => (
                  <li key={row.memory_id || row.timestamp}>
                    Stored memory #{row.memory_id} · {dateLabel(row.timestamp)} · Scope: {row.memory_scope}
                  </li>
                ))}
                {selected.memory.retrievals.map((row) => (
                  <li key={row.event_id || row.timestamp}>
                    Retrieved memory #{row.memory_id ?? row.memory_ids?.[0] ?? "—"} · {dateLabel(row.timestamp)}
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="transparency-metrics">
              <p className="text-xs text-paper/45">{resolved?.contribution_note}</p>
              <p className="text-xs text-paper/45">{resolved?.impact_note}</p>
              <dl className="grid gap-2 sm:grid-cols-3 text-sm">
                {[
                  ["Recorded activity", selected.activity_count],
                  ["Communications", selected.communications.sent + selected.communications.received],
                  ["Memory stored", selected.memory.stored],
                  ["Memory used", selected.memory.used],
                  ["Model calls", selected.performance.model_calls],
                  ["Model tokens", selected.performance.model_tokens],
                  ["Model latency", selected.performance.model_latency],
                  ["Execution", selected.performance.execution_count],
                  ["Execution duration", selected.performance.execution_duration],
                  ["Contribution units", selected.contribution.units],
                  ["Contribution %", selected.contribution.percentage],
                  ["Findings", selected.impact.findings],
                  ["Evidence refs", selected.impact.evidence_refs],
                  ["Linked candidates", selected.impact.linked_candidates],
                  ["Decision influence", selected.impact.decision_influence],
                ].map(([label, value]) => (
                  <div key={String(label)}>
                    <dt className="text-paper/45">{label}</dt>
                    <dd>{runMetric(value as number | boolean | null)}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="transparency-comms">
              <h2 className="font-serif text-xl text-paper">Agent Communication</h2>
              {selected.communications.items.length ? (
                <ul className="space-y-2 text-sm">
                  {selected.communications.items.map((item) => (
                    <li key={item.event_id || item.communication_id}>
                      <p>
                        {item.sender_agent_id}
                        <span className="text-paper/45"> communication </span>
                        {item.receiver}
                      </p>
                      <p className="text-xs text-paper/45">
                        {dateLabel(item.timestamp)} · {item.communication_id} · {item.message_type} · {item.status}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-paper/55">No recorded agent-to-agent communication.</p>
              )}
            </section>

            {resolved?.selected_event ? (
              <section className="rounded-2xl border border-white/10 p-4 space-y-2" data-testid="transparency-event">
                <h2 className="font-serif text-xl text-paper">Event inspector</h2>
                <p className="text-xs text-paper/45">{resolved.event_note}</p>
                <p className="text-sm">{resolved.selected_event.title || resolved.selected_event.type}</p>
                <p className="text-xs text-paper/45">
                  {resolved.selected_event.category} · {resolved.selected_event.stage} · {resolved.selected_event.status} ·{" "}
                  {resolved.selected_event.event_id}
                </p>
              </section>
            ) : null}

            <section data-testid="transparency-timeline">
              <h2 className="font-serif text-xl text-paper">Timeline</h2>
              <ol className="mt-3 space-y-2 text-sm">
                {selected.timeline.map((item) => (
                  <li key={item.event_id || `${item.timestamp}-${item.title}`}>
                    <button
                      type="button"
                      className={`w-full rounded-lg border px-3 py-2 text-left hover:border-brass-500/40 ${
                        selectedEventId === item.event_id ? "border-brass-500/50 bg-white/5" : "border-white/10"
                      }`}
                      onClick={() => item.event_id && onSelectEvent(item.event_id)}
                    >
                      {timeLabel(item.timestamp)} {item.title || item.type}
                      <span className="block text-xs text-paper/45">
                        {item.category} · {item.stage} · {item.status} · {item.event_id}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          </>
        ) : (
          <p className="text-sm text-paper/55">Select an agent to inspect recorded work.</p>
        )}

        <section data-testid="transparency-graph">
          <h2 className="font-serif text-xl text-paper">Communication graph</h2>
          {edges.length ? (
            <ul className="mt-2 space-y-1 font-mono text-sm">
              {edges.map((edge) => (
                <li key={`${edge.from}-${edge.to}`}>
                  {edge.from} ─────→ {edge.to}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-paper/55">No recorded agent-to-agent communication.</p>
          )}
        </section>

        <section data-testid="transparency-comparison">
          <h2 className="font-serif text-xl text-paper">Agent comparison</h2>
          <p className="text-xs text-paper/45">{resolved?.comparison_note}</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-[0.12em] text-paper/45">
                  <th>Agent</th>
                  <th>Activity</th>
                  <th>Communications</th>
                  <th>Memory used</th>
                  <th>Model calls</th>
                  <th>Execution</th>
                  <th>Contribution</th>
                  <th>Decision influence</th>
                </tr>
              </thead>
              <tbody>
                {(resolved?.comparison || []).map((row) => (
                  <tr key={row.agent_id} className="border-t border-white/10">
                    <td className="py-2 pr-3">{row.agent_id}</td>
                    <td>{row.activity_count}</td>
                    <td>{row.communications}</td>
                    <td>{row.memory_used}</td>
                    <td>{row.model_calls}</td>
                    <td>{runMetric(row.execution_count)}</td>
                    <td>{runMetric(row.contribution_percentage)}</td>
                    <td>{runMetric(row.decision_influence)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {(resolved?.related_links || []).length ? (
          <section className="flex flex-wrap gap-3 text-sm" data-testid="transparency-related">
            <h2 className="w-full font-serif text-xl text-paper">Related Observability</h2>
            {(resolved?.related_links || []).map((link) => (
              <Link key={`${link.label}-${link.href}`} href={link.href}>
                {link.label}
              </Link>
            ))}
          </section>
        ) : null}
      </div>

      <aside>
        <AgentTransparencyAsk projectId={projectId} onStarted={onStarted} />
      </aside>
    </div>
  );
}
