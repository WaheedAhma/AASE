"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type AgentUnifiedTimelineResponse } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { buildObservabilityViewUrl, type ObservabilityViewState } from "@/lib/observabilityView";

const CATEGORY_LABELS: Record<string, string> = {
  activity: "Activity",
  research: "Research",
  evidence: "Evidence",
  memory: "Memory",
  communication: "Communication",
  execution: "Execution",
  model_call: "Model Calls",
  conversation: "Conversation",
  contribution: "Contribution",
  decision: "Decision",
  trust: "Trust",
  impact: "Impact",
  result: "Result",
};

function metric(value: number | boolean | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Not available for this run";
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
  if (raw.includes("project not found")) return "Project not found.";
  if (raw.includes("run not found")) return "Run not found.";
  if (raw.includes("agent not found")) return "Agent not found.";
  if (raw.includes("event not found")) return "Event not found for this agent.";
  return message || "Unable to load unified timeline.";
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

export function AgentUnifiedTimeline({
  projectId,
  runId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedAgentId,
  selectedEventId,
  selectedCategory,
  viewState,
  origin,
  onSelectAgent,
  onSelectEvent,
  onSelectCategory,
  onRetry,
  onResetView,
  onClearSelection,
  loadTimeline,
}: {
  projectId: string;
  runId: string;
  data: AgentUnifiedTimelineResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedAgentId?: string;
  selectedEventId?: string;
  selectedCategory?: string;
  viewState?: ObservabilityViewState;
  origin?: string;
  onSelectAgent: (agentId: string) => void;
  onSelectEvent: (eventId: string | null, agentId?: string | null) => void;
  onSelectCategory?: (category: string | null) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onClearSelection?: () => void;
  loadTimeline?: typeof api.getAgentUnifiedTimeline;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadTimeline) return;
    void loadTimeline(projectId, runId, {
      agent_id: selectedAgentId || undefined,
      event_id: selectedEventId || undefined,
      category: selectedCategory,
      from: viewState?.from,
      to: viewState?.to,
      limit: viewState?.limit,
      offset: viewState?.offset,
    })
      .then(setLiveData)
      .catch(() => undefined);
  }, [projectId, runId, selectedAgentId, selectedEventId, selectedCategory, liveTick, loadTimeline, viewState?.from, viewState?.to, viewState?.limit, viewState?.offset]);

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
          view: "timeline",
          run: runId,
          agent: selectedAgentId,
          event: selectedEventId,
          category: selectedCategory,
        },
        origin ?? (typeof window !== "undefined" ? window.location.origin : undefined),
      ),
    [origin, projectId, runId, selectedAgentId, selectedCategory, selectedEventId, viewState],
  );

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="unified-timeline-loading">
        Loading unified timeline…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="unified-timeline-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="unified-timeline-empty">
        No recorded observability events for this view.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const inspected = resolved.selected_event || resolved.timeline.find((row) => row.event_id === selectedEventId) || null;
  const categories = resolved.available_categories || [];

  return (
    <div className="space-y-8" data-testid="unified-timeline-workspace">
      <header className="space-y-3">
        <h2 className="font-serif text-3xl text-paper">Unified Agent Timeline</h2>
        <p className="text-sm text-paper/70">A chronological view of observable agent activity across this run.</p>
        <p className="text-sm text-paper/70">{resolved.privacy_note}</p>
        <p className="text-sm text-paper/70">Run: {run.run_id}</p>
        <p className="text-sm text-paper/70">State: {run.state}</p>
        {selectedAgentId ? <p className="text-sm text-paper/70">Agent: {selectedAgentId}</p> : <p className="text-sm text-paper/70">All agents</p>}
        {liveBanner ? (
          <p className="text-sm text-paper/70" data-testid="unified-timeline-live">
            {liveBanner}
          </p>
        ) : null}
        {resolved.live ? <p className="text-sm text-paper/70">{resolved.live_note}</p> : null}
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
          <p className="text-sm text-paper/70" role="status" data-testid="unified-timeline-share-status">
            {shareStatus}
          </p>
        ) : null}
        {manualUrl ? (
          <label className="block text-sm text-paper/70">
            Copy URL manually
            <textarea aria-label="Copy URL manually" className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2 text-xs" readOnly value={manualUrl} data-testid="unified-timeline-manual-url" />
          </label>
        ) : null}
      </header>

      <section className="space-y-3" data-testid="unified-timeline-agents">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Agents</h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={`rounded-full border px-3 py-1 text-sm ${!selectedAgentId ? "border-brass-500/50 bg-white/5" : "border-white/15"}`}
            onClick={() => onSelectAgent("")}
          >
            All agents
          </button>
          {resolved.agents.map((agent) => (
            <button
              key={agent.agent_id}
              type="button"
              className={`rounded-full border px-3 py-1 text-sm ${selectedAgentId === agent.agent_id ? "border-brass-500/50 bg-white/5" : "border-white/15"}`}
              onClick={() => onSelectAgent(agent.agent_id)}
            >
              {agent.agent_id}
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-3" data-testid="unified-timeline-categories">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Categories</h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={`rounded-full border px-3 py-1 text-sm ${!selectedCategory ? "border-brass-500/50 bg-white/5" : "border-white/15"}`}
            onClick={() => onSelectCategory?.(null)}
          >
            All
          </button>
          {categories.map((category) => (
            <button
              key={category}
              type="button"
              className={`rounded-full border px-3 py-1 text-sm ${selectedCategory === category ? "border-brass-500/50 bg-white/5" : "border-white/15"}`}
              onClick={() => onSelectCategory?.(category)}
            >
              {CATEGORY_LABELS[category] || category}
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-3" data-testid="unified-timeline-list">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Timeline</h3>
        {!resolved.timeline.length ? (
          <p className="text-sm text-paper/55">{resolved.empty_timeline || resolved.empty_state}</p>
        ) : (
          <ol className="relative space-y-3 border-l border-white/10 pl-6">
            {resolved.timeline.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`w-full rounded-xl border px-3 py-2 text-left text-sm ${
                    selectedEventId === item.event_id ? "border-brass-500/50 bg-white/5" : "border-white/10"
                  }`}
                  onClick={() => onSelectEvent(item.event_id, item.agent_id)}
                >
                  <p className="text-xs uppercase tracking-[0.12em] text-brass-400">{item.category}</p>
                  <p>{item.title}</p>
                  <p className="text-xs text-paper/45">{timeLabel(item.timestamp)}</p>
                  <p className="text-xs text-paper/45">Agent: {metric(item.agent_id)}</p>
                  <p className="text-xs text-paper/45">Event: {metric(item.event_id)}</p>
                  {item.counts && "evidence_ref_count" in item.counts ? (
                    <p className="text-xs text-paper/45">Evidence references: {metric(item.counts.evidence_ref_count)}</p>
                  ) : null}
                  {item.counts && "source_count" in item.counts ? (
                    <p className="text-xs text-paper/45">Sources: {metric(item.counts.source_count)}</p>
                  ) : null}
                  {item.status ? <p className="text-xs text-paper/45">Status: {item.status}</p> : null}
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="unified-timeline-inspector">
        <h3 className="font-serif text-xl text-paper">Selected event</h3>
        {inspected ? (
          <>
            <p className="text-sm text-paper/70">Event ID: {metric(inspected.event_id)}</p>
            <p className="text-sm text-paper/70">Category: {metric(inspected.category)}</p>
            <p className="text-sm text-paper/70">Timestamp: {timeLabel(inspected.timestamp)}</p>
            <p className="text-sm text-paper/70">Agent: {metric(inspected.agent_id)}</p>
            {inspected.related_event_id ? <p className="text-sm text-paper/70">Related observable record: {inspected.related_event_id}</p> : null}
          </>
        ) : (
          <p className="text-sm text-paper/55">Select a recorded event to inspect observable metadata.</p>
        )}
      </section>

      <section className="space-y-3" data-testid="unified-timeline-result">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Final Result</h3>
        <p className="text-sm text-paper/70">{resolved.final_result?.status || resolved.empty_result}</p>
        {resolved.final_result?.available && resolved.final_result.href ? (
          <Link href={resolved.final_result.href} className="inline-flex rounded-full border border-white/15 px-3 py-1 text-sm text-brass-400">
            View Final Result
          </Link>
        ) : null}
      </section>

      <section className="space-y-2" data-testid="unified-timeline-links">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Related observability</h3>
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
