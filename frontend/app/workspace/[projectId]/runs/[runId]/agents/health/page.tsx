"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { ObservabilityPageIntro } from "@/components/ObservabilityWorkspace";
import { AgentHealthTransparency } from "@/components/AgentHealthTransparency";
import { SavedObservabilityView } from "@/components/SavedObservabilityView";
import { api, type AgentHealthResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";
import { useCanonicalObservabilityUrl } from "@/lib/useCanonicalObservabilityUrl";
import {
  buildObservabilityViewUrl,
  parseObservabilitySearch,
  resetObservabilityViewUrl,
  clearObservabilityFilters,
} from "@/lib/observabilityView";

function HealthPageInner() {
  const params = useParams<{ projectId: string; runId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const viewState = useMemo(
    () => parseObservabilitySearch(search, { view: "health", run: params.runId }),
    [params.runId, search],
  );
  useCanonicalObservabilityUrl(params.projectId, viewState);
  const agentId = viewState.agent || "";
  const eventId = viewState.event || "";
  const [data, setData] = useState<AgentHealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const stream = useAgentObservatory(params.runId, data?.run.state);

  const replace = useCallback(
    (next: {
      agent?: string | null;
      event?: string | null;
      from?: string | null;
      to?: string | null;
      offset?: number | null;
    }) => {
      const agent = next.agent === undefined ? viewState.agent : next.agent || undefined;
      const event = next.event === undefined ? viewState.event : next.event || undefined;
      router.replace(
        buildObservabilityViewUrl(params.projectId, {
          ...viewState,
          view: "health",
          run: params.runId,
          agent,
          event,
          from: next.from === undefined ? viewState.from : next.from || undefined,
          to: next.to === undefined ? viewState.to : next.to || undefined,
          offset: next.offset === undefined ? viewState.offset : next.offset ?? undefined,
        }),
        { scroll: false },
      );
    },
    [params.projectId, params.runId, router, viewState],
  );

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    void api
      .getAgentHealth(params.projectId, params.runId, {
        agent_id: agentId || undefined,
        event_id: eventId || undefined,
        from: viewState.from,
        to: viewState.to,
        limit: viewState.limit,
        offset: viewState.offset,
      })
      .then((row) => {
        setData(row);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setData(null);
        setError(err instanceof Error ? err.message : "Unable to load observability health.");
        setLoading(false);
      });
  }, [agentId, eventId, params.projectId, params.runId, viewState.from, viewState.limit, viewState.offset, viewState.to]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <ObservabilityPageIntro
          projectId={params.projectId}
          runId={params.runId}
          view="health"
          viewState={viewState}
        />
        <RunNav projectId={params.projectId} runId={params.runId} state={data?.run.state} />
        <AgentsSubNav
          projectId={params.projectId}
          runId={params.runId}
          viewState={viewState}
          runState={data?.run.state}
          connection={stream.connection}
          live={Boolean(data?.live)}
          loading={loading}
          terminal={data?.run.terminal}
        />
        <SavedObservabilityView
          projectId={params.projectId}
          viewState={viewState}
          runState={data?.run.state}
          eventType={undefined}
          eventStage={undefined}
          onReset={() => router.replace(resetObservabilityViewUrl(params.projectId), { scroll: false })}
          onClearFilters={() =>
            router.replace(
              buildObservabilityViewUrl(params.projectId, {
                ...clearObservabilityFilters(viewState),
                view: viewState.view,
                run: params.runId,
              }),
              { scroll: false },
            )
          }
        />
        <AgentHealthTransparency
          projectId={params.projectId}
          runId={params.runId}
          data={data}
          error={error}
          loading={loading}
          connection={stream.connection}
          liveTick={stream.events.size}
          selectedAgentId={agentId}
          selectedEventId={eventId}
          viewState={viewState}
          loadHealth={api.getAgentHealth}
          onSelectAgent={(id) => replace({ agent: id || null, event: null, offset: 0 })}
          onRetry={load}
          onResetView={() => router.replace(resetObservabilityViewUrl(params.projectId), { scroll: false })}
          onClearSelection={() => replace({ agent: null, event: null })}
        />
      </div>
    </Shell>
  );
}

export default function AgentHealthPage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Loading observability health…</p>}>
      <HealthPageInner />
    </Suspense>
  );
}
