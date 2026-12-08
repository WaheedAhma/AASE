"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, type AgentAuditResponse } from "@/lib/api";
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
  return message || "Unable to load agent audit.";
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

function downloadText(content: string, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(href);
}

export function AgentAuditTransparency({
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
  viewState,
  origin,
  onSelectAgent,
  onSelectEvent,
  onSelectCategory,
  onSelectStatus,
  onFromChange,
  onToChange,
  onRetry,
  onResetView,
  onClearFilters,
  loadAudit,
}: {
  projectId: string;
  runId: string;
  data: AgentAuditResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedAgentId?: string;
  selectedEventId?: string;
  selectedCategory?: string;
  selectedStatus?: string;
  viewState?: ObservabilityViewState;
  origin?: string;
  onSelectAgent: (agentId: string) => void;
  onSelectEvent: (eventId: string | null, agentId?: string | null) => void;
  onSelectCategory?: (category: string | null) => void;
  onSelectStatus?: (status: string | null) => void;
  onFromChange?: (value: string) => void;
  onToChange?: (value: string) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onClearFilters?: () => void;
  loadAudit?: typeof api.getAgentAudit;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadAudit) return;
    void loadAudit(projectId, runId, {
      agent_id: selectedAgentId || undefined,
      event_id: selectedEventId || undefined,
      category: selectedCategory,
      status: selectedStatus,
      from: viewState?.from,
      to: viewState?.to,
      limit: viewState?.limit,
      offset: viewState?.offset,
    })
      .then((row) => {
        if (typeof row !== "string") setLiveData(row);
      })
      .catch(() => undefined);
  }, [projectId, runId, selectedAgentId, selectedEventId, selectedCategory, selectedStatus, liveTick, loadAudit, viewState?.from, viewState?.to, viewState?.limit, viewState?.offset]);

  const shareHref = useMemo(
    () =>
      buildObservabilityViewUrl(
        projectId,
        {
          ...(viewState || {}),
          view: "audit",
          run: runId,
          agent: selectedAgentId,
          event: selectedEventId,
          category: selectedCategory,
          status: selectedStatus,
        },
        origin ?? (typeof window !== "undefined" ? window.location.origin : undefined),
      ),
    [origin, projectId, runId, selectedAgentId, selectedCategory, selectedEventId, selectedStatus, viewState],
  );

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="agent-audit-loading">
        Loading agent audit…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="agent-audit-error">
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
      <p className="text-sm text-paper/55" data-testid="agent-audit-empty">
        Audit information is not available for this run.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const categories = resolved.available_categories || [];
  const statuses = resolved.available_statuses || [];
  const total = resolved.total ?? resolved.rows.length;

  return (
    <div className="space-y-8" data-testid="agent-audit-workspace">
      <header className="space-y-3">
        <h2 className="font-serif text-3xl text-paper">Agent Audit</h2>
        <p className="text-sm text-paper/70">Read-only audit view of observable agent activity.</p>
        <p className="text-sm text-paper/70">{resolved.privacy_note}</p>
        <p className="text-sm text-paper/70">Run: {run.run_id}</p>
        <p className="text-sm text-paper/70">State: {run.state}</p>
        {selectedAgentId ? <p className="text-sm text-paper/70">Agent: {selectedAgentId}</p> : <p className="text-sm text-paper/70">{resolved.select_agent}</p>}
        <p className="text-sm text-paper/70" data-testid="agent-audit-count">
          Audit rows: {total}
        </p>
        {liveBanner ? (
          <p className="text-sm text-paper/70" data-testid="agent-audit-live">
            {liveBanner}
          </p>
        ) : null}
        {resolved.live ? <p className="text-sm text-paper/70">{resolved.live_note}</p> : null}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" aria-label="Refresh" onClick={onRetry}>
            Refresh
          </button>
          <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" aria-label="Clear Filters" onClick={() => onClearFilters?.()}>
            Clear Filters
          </button>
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
            aria-label="Export JSON"
            onClick={() => {
              downloadText(JSON.stringify(resolved, null, 2), `agent-audit-${runId}.json`, "application/json");
              setExportStatus("JSON export prepared");
            }}
          >
            Export JSON
          </button>
          <button
            type="button"
            className="rounded-full border border-white/15 px-3 py-1 text-sm"
            aria-label="Export CSV"
            onClick={() => {
              void (loadAudit || api.getAgentAudit)(projectId, runId, {
                agent_id: selectedAgentId || undefined,
                event_id: selectedEventId || undefined,
                category: selectedCategory,
                status: selectedStatus,
                from: viewState?.from,
                to: viewState?.to,
                limit: viewState?.limit,
                offset: viewState?.offset,
                format: "csv",
              }).then((text) => {
                downloadText(String(text), `agent-audit-${runId}.csv`, "text/csv");
                setExportStatus("CSV export prepared");
              });
            }}
          >
            Export CSV
          </button>
        </div>
        {shareStatus ? (
          <p className="text-sm text-paper/70" role="status" data-testid="agent-audit-share-status">
            {shareStatus}
          </p>
        ) : null}
        {exportStatus ? (
          <p className="text-sm text-paper/70" role="status" data-testid="agent-audit-export-status">
            {exportStatus}
          </p>
        ) : null}
        {manualUrl ? (
          <label className="block text-sm text-paper/70">
            Copy URL manually
            <textarea aria-label="Copy URL manually" className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2 text-xs" readOnly value={manualUrl} data-testid="agent-audit-manual-url" />
          </label>
        ) : null}
      </header>

      <section className="space-y-3" data-testid="agent-audit-agents">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Agents</h3>
        <div className="flex flex-wrap gap-2">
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

      <section className="space-y-3" data-testid="agent-audit-categories">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Categories</h3>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`rounded-full border px-3 py-1 text-sm ${!selectedCategory ? "border-brass-500/50 bg-white/5" : "border-white/15"}`} onClick={() => onSelectCategory?.(null)}>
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

      <section className="grid gap-3 sm:grid-cols-2" data-testid="agent-audit-time">
        <label className="text-sm text-paper/70">
          From
          <input type="datetime-local" aria-label="From" className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 px-3 py-2 text-sm" value={viewState?.from?.slice(0, 16) || ""} onChange={(event) => onFromChange?.(event.target.value)} />
        </label>
        <label className="text-sm text-paper/70">
          To
          <input type="datetime-local" aria-label="To" className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 px-3 py-2 text-sm" value={viewState?.to?.slice(0, 16) || ""} onChange={(event) => onToChange?.(event.target.value)} />
        </label>
      </section>

      {statuses.length ? (
        <section className="space-y-3" data-testid="agent-audit-statuses">
          <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Status</h3>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`rounded-full border px-3 py-1 text-sm ${!selectedStatus ? "border-brass-500/50 bg-white/5" : "border-white/15"}`} onClick={() => onSelectStatus?.(null)}>
              All
            </button>
            {statuses.map((status) => (
              <button key={status} type="button" className={`rounded-full border px-3 py-1 text-sm ${selectedStatus === status ? "border-brass-500/50 bg-white/5" : "border-white/15"}`} onClick={() => onSelectStatus?.(status)}>
                {status}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-3" data-testid="agent-audit-rows">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Audit records</h3>
        {!selectedAgentId ? (
          <p className="text-sm text-paper/55">{resolved.select_agent}</p>
        ) : !resolved.rows.length ? (
          <p className="text-sm text-paper/55">{resolved.empty_state || resolved.empty_filters}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-[0.12em] text-brass-400">
                <tr>
                  <th className="px-2 py-2">Timestamp</th>
                  <th className="px-2 py-2">Category</th>
                  <th className="px-2 py-2">Title</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2">Event ID</th>
                  <th className="px-2 py-2">Record ID</th>
                </tr>
              </thead>
              <tbody>
                {resolved.rows.map((row) => (
                  <tr key={row.id} className={selectedEventId === row.event_id ? "bg-white/5" : ""}>
                    <td className="px-2 py-2">
                      <button type="button" className="text-left" onClick={() => onSelectEvent(row.event_id, row.agent_id)}>
                        {timeLabel(row.timestamp)}
                      </button>
                    </td>
                    <td className="px-2 py-2">{row.category}</td>
                    <td className="px-2 py-2">{row.title}</td>
                    <td className="px-2 py-2">{metric(row.status)}</td>
                    <td className="px-2 py-2">{metric(row.event_id)}</td>
                    <td className="px-2 py-2">{row.id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {resolved.rows.some((row) => row.counts && "evidence_ref_count" in row.counts) ? (
        <p className="text-xs text-paper/45" data-testid="agent-audit-counts">
          {resolved.rows.map((row) => (row.counts && "evidence_ref_count" in row.counts ? `Evidence references: ${metric(row.counts.evidence_ref_count)}` : null)).filter(Boolean).join(" · ")}
        </p>
      ) : null}

      <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="agent-audit-result">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Final Result</h3>
        <p className="text-sm text-paper/70">{resolved.final_result?.status}</p>
        {resolved.final_result?.available && resolved.final_result.href ? (
          <Link href={resolved.final_result.href} className="inline-flex rounded-full border border-white/15 px-3 py-1 text-sm text-brass-400">
            View Final Result
          </Link>
        ) : null}
      </section>
    </div>
  );
}
