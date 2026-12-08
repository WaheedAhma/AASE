"use client";

import Link from "next/link";
import type { ConnectionStatus } from "@/lib/observatory";
import {
  OBSERVABILITY_NAV_GROUPS,
  OBSERVABILITY_PRIVACY_PRIMARY,
  OBSERVABILITY_PRIVACY_SECONDARY,
  OBSERVABILITY_SURFACE_TITLES,
  RELATED_OBSERVABILITY_SURFACES,
  allObservabilityNavItems,
  liveStateCopy,
  observabilityNavHref,
} from "@/lib/observabilityNav";
import type { ObservabilityView, ObservabilityViewState } from "@/lib/observabilityView";
import { observabilitySurfaceHref, resetObservabilityViewUrl } from "@/lib/observabilityView";

const linkClass =
  "rounded-full border border-white/15 px-3 py-1 text-paper/70 hover:border-brass-500/40 hover:text-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-400";
const activeClass =
  "rounded-full border border-brass-500/50 bg-white/5 px-3 py-1 text-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-400";

export function ObservabilityGroupedNav({
  projectId,
  runId,
  viewState,
  activeView,
}: {
  projectId: string;
  runId: string;
  viewState?: ObservabilityViewState;
  activeView?: ObservabilityView;
}) {
  return (
    <nav className="space-y-4" aria-label="Agent observability" data-testid="observability-grouped-nav">
      {OBSERVABILITY_NAV_GROUPS.map((group) => (
        <div key={group.id} className="space-y-2">
          <p className="text-xs uppercase tracking-[0.14em] text-brass-400">{group.label}</p>
          <div className="flex flex-wrap gap-2">
            {group.items.map((item) => {
              const href = observabilityNavHref(projectId, runId, item, viewState);
              const active = activeView === item.view;
              return (
                <Link
                  key={item.view}
                  href={href}
                  className={active ? activeClass : linkClass}
                  aria-current={active ? "page" : undefined}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

export function ObservabilityBreadcrumb({
  projectId,
  runId,
  view,
  agentId,
}: {
  projectId: string;
  runId: string;
  view?: ObservabilityView;
  agentId?: string;
}) {
  const surface = (view && OBSERVABILITY_SURFACE_TITLES[view]) || "Agents";
  return (
    <nav className="text-sm text-paper/70" aria-label="Breadcrumb" data-testid="observability-breadcrumb">
      <ol className="flex flex-wrap items-center gap-2">
        <li>
          <Link href={`/workspace/${projectId}`} className={`${linkClass} px-2 py-0.5`}>
            Project
          </Link>
        </li>
        <li aria-hidden="true">→</li>
        <li>
          <Link href={`/workspace/${projectId}/runs/${runId}`} className={`${linkClass} px-2 py-0.5`}>
            Run
          </Link>
        </li>
        <li aria-hidden="true">→</li>
        <li>
          <Link href={`/workspace/${projectId}/runs/${runId}/agents`} className={`${linkClass} px-2 py-0.5`}>
            Agents
          </Link>
        </li>
        <li aria-hidden="true">→</li>
        <li>
          <span className="text-paper">{surface}</span>
        </li>
        {agentId ? (
          <>
            <li aria-hidden="true">→</li>
            <li data-testid="observability-breadcrumb-agent">Agent {agentId}</li>
          </>
        ) : null}
      </ol>
    </nav>
  );
}

export function ObservabilityChrome({
  projectId,
  runId,
  viewState,
  runState,
  connection,
  live,
  loading,
  terminal,
}: {
  projectId: string;
  runId: string;
  viewState?: ObservabilityViewState;
  runState?: string;
  connection?: ConnectionStatus;
  live?: boolean;
  loading?: boolean;
  terminal?: boolean;
}) {
  const view = viewState?.view;
  const related = (view && RELATED_OBSERVABILITY_SURFACES[view]) || [];
  const banner = liveStateCopy(connection, live, terminal ?? Boolean(runState && ["SYNTHESIZING", "DEGRADED_COMPLETE", "CANCELLED", "FAILED"].includes(runState) && !live));
  const agentId = viewState?.agent;
  const needsAgent = view === "detail" || view === "profile";
  return (
    <div className="space-y-4" data-testid="observability-chrome">
      <ObservabilityBreadcrumb projectId={projectId} runId={runId} view={view} agentId={agentId} />
      <div className="space-y-1">
        <p className="text-sm text-paper/70" data-testid="observability-privacy">
          {OBSERVABILITY_PRIVACY_PRIMARY}
        </p>
        <p className="text-sm text-paper/55">{OBSERVABILITY_PRIVACY_SECONDARY}</p>
      </div>
      {runState ? (
        <p className="text-sm text-paper/70" data-testid="observability-run-status">
          Run status: {runState}
        </p>
      ) : null}
      {banner ? (
        <p className="text-sm text-paper/70" data-testid="observability-live" role="status">
          {banner}
        </p>
      ) : null}
      {loading ? (
        <p className="text-sm text-paper/55" data-testid="observability-loading" role="status">
          Loading observability data…
        </p>
      ) : null}
      {needsAgent && !agentId && !loading ? (
        <p className="text-sm text-paper/55" data-testid="observability-empty-agent">
          No agent selected.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Link
          href={resetObservabilityViewUrl(projectId)}
          className={linkClass}
          aria-label="Reset View"
          data-testid="observability-reset-view"
        >
          Reset View
        </Link>
        {agentId || viewState?.event || (viewState?.agents?.length || 0) > 0 ? (
          <Link
            href={
              view
                ? observabilitySurfaceHref(projectId, view, {
                    view,
                    run: runId,
                    from: viewState?.from,
                    to: viewState?.to,
                    limit: viewState?.limit,
                    offset: viewState?.offset,
                  })
                : `/workspace/${projectId}/runs/${runId}/agents`
            }
            className={linkClass}
            aria-label="Clear Selection"
            data-testid="observability-clear-selection"
          >
            Clear Selection
          </Link>
        ) : null}
      </div>
      {related.length ? (
        <nav className="space-y-2" aria-label="Related observability" data-testid="observability-related">
          <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Related observability</p>
          <div className="flex flex-wrap gap-2">
            {related.map((item) => (
              <Link
                key={item.view}
                href={observabilityNavHref(projectId, runId, item, viewState)}
                className={linkClass}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </nav>
      ) : null}
    </div>
  );
}

export function ObservabilityPageIntro({
  projectId,
  runId,
  view,
  viewState,
}: {
  projectId: string;
  runId: string;
  view: ObservabilityView;
  viewState?: ObservabilityViewState;
}) {
  const title = OBSERVABILITY_SURFACE_TITLES[view] || "Agents";
  const overview = allObservabilityNavItems().find((item) => item.view === "agent_overview");
  const backHref = overview
    ? observabilityNavHref(projectId, runId, overview, viewState)
    : `/workspace/${projectId}/runs/${runId}/agents/overview`;
  return (
    <>
      <Link href={backHref} className="text-sm text-brass-400">
        ← Observability Overview
      </Link>
      <h1 className="font-serif text-4xl text-paper">{title}</h1>
    </>
  );
}
