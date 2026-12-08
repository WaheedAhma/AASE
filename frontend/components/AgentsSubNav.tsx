"use client";

import Link from "next/link";
import { ObservabilityChrome, ObservabilityGroupedNav } from "@/components/ObservabilityWorkspace";
import type { ConnectionStatus } from "@/lib/observatory";
import { extraAgentWorkspaceHref } from "@/lib/observabilityNav";
import type { ObservabilityView, ObservabilityViewState } from "@/lib/observabilityView";

const chip =
  "shrink-0 whitespace-nowrap rounded-full border border-white/15 px-3 py-1 text-paper/70 hover:border-brass-500/40 hover:text-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-400";

export function AgentsSubNav({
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
  runId?: string;
  viewState?: ObservabilityViewState;
  runState?: string;
  connection?: ConnectionStatus;
  live?: boolean;
  loading?: boolean;
  terminal?: boolean;
}) {
  const base = runId ? `/workspace/${projectId}/runs/${runId}/agents` : `/workspace/${projectId}/agents`;
  const activeView = viewState?.view as ObservabilityView | undefined;
  return (
    <div className="space-y-4">
      <nav className="world-hscroll text-sm" aria-label="Agent workspace views">
        <Link href={`/workspace/${projectId}/observability`} className={chip}>
          Observability
        </Link>
        <Link href={`/workspace/${projectId}/observability/drilldown`} className={chip}>
          Drill-down
        </Link>
        <Link href={`/workspace/${projectId}/observability/investigation`} className={chip}>
          Investigation
        </Link>
        {runId ? (
          <Link href={base} className={chip}>
            Overview
          </Link>
        ) : null}
      </nav>
      {runId ? (
        <>
          <ObservabilityChrome
            projectId={projectId}
            runId={runId}
            viewState={viewState}
            runState={runState}
            connection={connection}
            live={live}
            loading={loading}
            terminal={terminal}
          />
          <ObservabilityGroupedNav
            projectId={projectId}
            runId={runId}
            viewState={viewState}
            activeView={activeView}
          />
          <nav className="world-hscroll text-sm" aria-label="Additional agent views">
            <Link href={extraAgentWorkspaceHref(projectId, runId, "/communications", viewState)} className={chip}>
              Communications
            </Link>
            <Link href={extraAgentWorkspaceHref(projectId, runId, "/discussion", viewState)} className={chip}>
              Discussion
            </Link>
            <Link href={extraAgentWorkspaceHref(projectId, runId, "/replay", viewState)} className={chip}>
              Replay
            </Link>
          </nav>
        </>
      ) : null}
      <nav className="world-hscroll text-sm" aria-label="Project agent views">
        <Link href={`/workspace/${projectId}/agents/history`} className={chip}>
          Historical
        </Link>
        <Link href={`/workspace/${projectId}/agents/observatory`} className={chip}>
          Observatory
        </Link>
        <Link href={`/workspace/${projectId}/agents/trends`} className={chip}>
          Trends
        </Link>
        <Link href={`/workspace/${projectId}/runs/history`} className={chip}>
          Run History
        </Link>
        <Link href={`/workspace/${projectId}/runs/analytics`} className={chip}>
          Run Analytics
        </Link>
      </nav>
    </div>
  );
}
