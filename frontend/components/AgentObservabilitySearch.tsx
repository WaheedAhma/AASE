"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type AgentObservabilitySearchResponse } from "@/lib/api";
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
  if (raw.includes("project not found") || raw.includes("run not found") || raw.includes("agent not found") || raw.includes("event not found")) {
    return "The requested observability view was not found.";
  }
  return message || "Unable to search observable records.";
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

export function AgentObservabilitySearch({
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
  selectedStatus,
  query,
  viewState,
  origin,
  debounceMs = 300,
  onSelectAgent,
  onSelectEvent,
  onSelectCategory,
  onSelectStatus,
  onQueryChange,
  onFromChange,
  onToChange,
  onPage,
  onRetry,
  onResetView,
  onClearSearch,
  loadSearch,
}: {
  projectId: string;
  runId: string;
  data: AgentObservabilitySearchResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedAgentId?: string;
  selectedEventId?: string;
  selectedCategory?: string;
  selectedStatus?: string;
  query?: string;
  viewState?: ObservabilityViewState;
  origin?: string;
  debounceMs?: number;
  onSelectAgent: (agentId: string) => void;
  onSelectEvent: (eventId: string | null, agentId?: string | null) => void;
  onSelectCategory?: (category: string | null) => void;
  onSelectStatus?: (status: string | null) => void;
  onQueryChange?: (query: string) => void;
  onFromChange?: (value: string) => void;
  onToChange?: (value: string) => void;
  onPage?: (offset: number) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onClearSearch?: () => void;
  loadSearch?: typeof api.getAgentObservabilitySearch;
}) {
  const [liveData, setLiveData] = useState(data);
  const [draft, setDraft] = useState(query || "");
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    setDraft(query || "");
  }, [query]);

  useEffect(() => {
    if (!projectId || !runId || !loadSearch) return;
    void loadSearch(projectId, runId, {
      agent_id: selectedAgentId || undefined,
      event_id: selectedEventId || undefined,
      category: selectedCategory,
      query: query || undefined,
      status: selectedStatus,
      from: viewState?.from,
      to: viewState?.to,
      limit: viewState?.limit,
      offset: viewState?.offset,
    })
      .then(setLiveData)
      .catch(() => undefined);
  }, [projectId, runId, selectedAgentId, selectedEventId, selectedCategory, selectedStatus, query, liveTick, loadSearch, viewState?.from, viewState?.to, viewState?.limit, viewState?.offset]);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const shareHref = useMemo(
    () =>
      buildObservabilityViewUrl(
        projectId,
        {
          ...(viewState || {}),
          view: "search",
          run: runId,
          agent: selectedAgentId,
          event: selectedEventId,
          category: selectedCategory,
          status: selectedStatus,
          q: query || viewState?.q,
        },
        origin ?? (typeof window !== "undefined" ? window.location.origin : undefined),
      ),
    [origin, projectId, query, runId, selectedAgentId, selectedCategory, selectedEventId, selectedStatus, viewState],
  );

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="observability-search-loading">
        Searching observable records…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="observability-search-error">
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
      <p className="text-sm text-paper/55" data-testid="observability-search-empty">
        No observable records found.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const inspected = resolved.selected || resolved.items.find((row) => row.event_id === selectedEventId) || null;
  const categories = resolved.available_categories || [];
  const statuses = resolved.available_statuses || [];
  const total = resolved.total ?? resolved.items.length;
  const limit = resolved.limit ?? 50;
  const offset = resolved.offset ?? 0;

  return (
    <div className="space-y-8" data-testid="observability-search-workspace">
      <header className="space-y-3">
        <h2 className="font-serif text-3xl text-paper">Search Observability</h2>
        <p className="text-sm text-paper/70">Find observable agent records across this run.</p>
        <p className="text-sm text-paper/70">{resolved.privacy_note}</p>
        <p className="text-sm text-paper/70">Run: {run.run_id}</p>
        {selectedAgentId ? <p className="text-sm text-paper/70">Agent: {selectedAgentId}</p> : <p className="text-sm text-paper/70">All agents</p>}
        {liveBanner ? (
          <p className="text-sm text-paper/70" data-testid="observability-search-live">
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
          <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" aria-label="Clear Search" onClick={() => onClearSearch?.()}>
            Clear Search
          </button>
        </div>
        {shareStatus ? (
          <p className="text-sm text-paper/70" role="status" data-testid="observability-search-share-status">
            {shareStatus}
          </p>
        ) : null}
        {manualUrl ? (
          <label className="block text-sm text-paper/70">
            Copy URL manually
            <textarea aria-label="Copy URL manually" className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2 text-xs" readOnly value={manualUrl} data-testid="observability-search-manual-url" />
          </label>
        ) : null}
      </header>

      <section className="space-y-2">
        <label className="block text-sm text-paper/70" htmlFor="observability-search-input">
          Search observable records
          <input
            id="observability-search-input"
            data-testid="observability-search-input"
            className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 px-3 py-2 text-sm text-paper"
            placeholder="Search event IDs, agents, categories, statuses, sources..."
            value={draft}
            onChange={(event) => {
              const value = event.target.value;
              setDraft(value);
              if (timer.current) clearTimeout(timer.current);
              timer.current = setTimeout(() => onQueryChange?.(value), debounceMs);
            }}
          />
        </label>
      </section>

      <section className="space-y-3" data-testid="observability-search-agents">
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

      <section className="space-y-3" data-testid="observability-search-categories">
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

      <section className="grid gap-3 sm:grid-cols-2" data-testid="observability-search-time">
        <label className="text-sm text-paper/70">
          From
          <input
            type="datetime-local"
            aria-label="From"
            className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 px-3 py-2 text-sm"
            value={viewState?.from?.slice(0, 16) || ""}
            onChange={(event) => onFromChange?.(event.target.value)}
          />
        </label>
        <label className="text-sm text-paper/70">
          To
          <input
            type="datetime-local"
            aria-label="To"
            className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 px-3 py-2 text-sm"
            value={viewState?.to?.slice(0, 16) || ""}
            onChange={(event) => onToChange?.(event.target.value)}
          />
        </label>
      </section>

      {statuses.length ? (
        <section className="space-y-3" data-testid="observability-search-statuses">
          <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Status</h3>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={`rounded-full border px-3 py-1 text-sm ${!selectedStatus ? "border-brass-500/50 bg-white/5" : "border-white/15"}`}
              onClick={() => onSelectStatus?.(null)}
            >
              All
            </button>
            {statuses.map((status) => (
              <button
                key={status}
                type="button"
                className={`rounded-full border px-3 py-1 text-sm ${selectedStatus === status ? "border-brass-500/50 bg-white/5" : "border-white/15"}`}
                onClick={() => onSelectStatus?.(status)}
              >
                {status}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-3" data-testid="observability-search-results">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Results</h3>
        <p className="text-xs text-paper/45" data-testid="observability-search-total">
          {total} matching observable record{total === 1 ? "" : "s"}
        </p>
        {!resolved.items.length ? (
          <div>
            <p className="text-sm text-paper/55">{resolved.empty_state || "No observable records found."}</p>
            <p className="text-sm text-paper/45">{resolved.empty_hint}</p>
          </div>
        ) : (
          <ol className="space-y-3">
            {resolved.items.map((item) => (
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
                  {item.status ? <p className="text-xs text-paper/45">Status: {item.status}</p> : null}
                  {item.counts && "evidence_ref_count" in item.counts ? (
                    <p className="text-xs text-paper/45">Evidence references: {metric(item.counts.evidence_ref_count)}</p>
                  ) : null}
                </button>
              </li>
            ))}
          </ol>
        )}
        <div className="flex flex-wrap gap-2" data-testid="observability-search-pagination">
          <button
            type="button"
            className="rounded-full border border-white/15 px-3 py-1 text-sm"
            disabled={offset <= 0}
            onClick={() => onPage?.(Math.max(0, offset - limit))}
          >
            Previous
          </button>
          <button
            type="button"
            className="rounded-full border border-white/15 px-3 py-1 text-sm"
            disabled={offset + limit >= total}
            onClick={() => onPage?.(offset + limit)}
          >
            Next
          </button>
        </div>
      </section>

      <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="observability-search-inspector">
        <h3 className="font-serif text-xl text-paper">Selected observable record</h3>
        {inspected ? (
          <>
            <p className="text-sm text-paper/70">ID: {metric(inspected.id)}</p>
            <p className="text-sm text-paper/70">Category: {metric(inspected.category)}</p>
            <p className="text-sm text-paper/70">Agent: {metric(inspected.agent_id)}</p>
            <p className="text-sm text-paper/70">Timestamp: {timeLabel(inspected.timestamp)}</p>
            <p className="text-sm text-paper/70">Related event: {metric(inspected.related_event_id)}</p>
            <p className="text-sm text-paper/70">Related source: {metric(inspected.related_source_id)}</p>
            <p className="text-sm text-paper/70">Related memory: {metric(inspected.related_memory_id)}</p>
            <p className="text-sm text-paper/70">Related candidate: {metric(inspected.related_candidate_id)}</p>
            <p className="text-sm text-paper/70">Status: {metric(inspected.status)}</p>
            {inspected.href ? (
              <Link href={inspected.href} className="inline-flex rounded-full border border-white/15 px-3 py-1 text-sm text-brass-400">
                Open related observability
              </Link>
            ) : null}
            {inspected.timeline_href ? (
              <Link href={inspected.timeline_href} className="inline-flex rounded-full border border-white/15 px-3 py-1 text-sm text-brass-400">
                Unified Timeline
              </Link>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-paper/55">Select a recorded result to inspect observable metadata.</p>
        )}
      </section>
    </div>
  );
}
