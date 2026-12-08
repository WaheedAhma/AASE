"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  buildInvestigationSummary,
  buildObservabilityViewUrl,
  hasObservabilityFilters,
  observabilityFilterSummary,
  observabilityViewLabel,
  type ObservabilityViewState,
} from "@/lib/observabilityView";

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

export function SavedObservabilityView({
  projectId,
  viewState,
  runState,
  eventType,
  eventStage,
  inspectHref,
  onReset,
  onClearFilters,
  origin,
}: {
  projectId: string;
  viewState: ObservabilityViewState;
  runState?: string | null;
  eventType?: string | null;
  eventStage?: string | null;
  inspectHref?: string;
  onReset: () => void;
  onClearFilters?: () => void;
  origin?: string;
}) {
  const [status, setStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const url = useMemo(
    () => buildObservabilityViewUrl(projectId, viewState, origin ?? (typeof window !== "undefined" ? window.location.origin : undefined)),
    [origin, projectId, viewState],
  );
  const label = observabilityViewLabel(viewState, { eventType });
  const filters = observabilityFilterSummary(viewState);
  const summary = buildInvestigationSummary({
    projectId,
    state: viewState,
    runState,
    eventType,
    eventStage,
  });

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(null), 4000);
    return () => window.clearTimeout(timer);
  }, [status]);

  return (
    <section className="space-y-3 rounded-2xl border border-white/10 p-4" data-testid="saved-view">
      <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Investigation tools</p>
      <p className="text-sm text-paper/70" data-testid="saved-view-label">
        {label}
      </p>
      <p className="text-xs text-paper/45">Share this observability view</p>
      <div className="flex flex-wrap gap-2">
        {inspectHref ? (
          <Link
            href={inspectHref}
            className="rounded-full border border-white/15 px-3 py-1 text-sm"
            aria-label="Inspect"
          >
            Inspect
          </Link>
        ) : null}
        <button
          type="button"
          className="rounded-full border border-white/15 px-3 py-1 text-sm"
          aria-label="Share view"
          onClick={() => {
            void copyText(url).then((ok) => {
              if (ok) {
                setManualUrl(null);
                setStatus("View link copied");
              } else {
                setManualUrl(url);
                setStatus("Unable to copy view link");
              }
            });
          }}
        >
          Share view
        </button>
        <button
          type="button"
          className="rounded-full border border-white/15 px-3 py-1 text-sm"
          aria-label="Copy investigation summary"
          onClick={() => {
            void copyText(summary).then((ok) => {
              if (ok) {
                setManualUrl(null);
                setStatus("View link copied");
              } else {
                setManualUrl(summary);
                setStatus("Unable to copy view link");
              }
            });
          }}
        >
          Copy investigation summary
        </button>
        {onClearFilters && hasObservabilityFilters(viewState) ? (
          <button
            type="button"
            className="rounded-full border border-white/15 px-3 py-1 text-sm"
            aria-label="Clear filters"
            onClick={onClearFilters}
          >
            Clear filters
          </button>
        ) : null}
        <button
          type="button"
          className="rounded-full border border-white/15 px-3 py-1 text-sm"
          aria-label="Reset view"
          onClick={onReset}
        >
          Reset view
        </button>
      </div>
      {status ? (
        <p className="text-sm text-paper/70" role="status" data-testid="saved-view-status">
          {status}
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
            data-testid="saved-view-manual"
          />
        </label>
      ) : null}
      {filters.length ? (
        <div data-testid="saved-view-filters">
          <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Active filters</p>
          <ul className="mt-2 text-sm text-paper/70">
            {filters.map((row) => (
              <li key={row.label}>
                {row.label}: {row.value}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
