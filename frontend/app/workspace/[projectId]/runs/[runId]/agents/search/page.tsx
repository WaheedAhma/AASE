"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { ObservabilityPageIntro } from "@/components/ObservabilityWorkspace";
import { AgentObservabilitySearch } from "@/components/AgentObservabilitySearch";
import { SavedObservabilityView } from "@/components/SavedObservabilityView";
import { api, type AgentObservabilitySearchResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";
import { useCanonicalObservabilityUrl } from "@/lib/useCanonicalObservabilityUrl";
import {
  buildObservabilityViewUrl,
  parseObservabilitySearch,
  resetObservabilityViewUrl,
  clearObservabilityFilters,
} from "@/lib/observabilityView";

function SearchPageInner() {
  const params = useParams<{ projectId: string; runId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const viewState = useMemo(
    () => parseObservabilitySearch(search, { view: "search", run: params.runId }),
    [params.runId, search],
  );
  useCanonicalObservabilityUrl(params.projectId, viewState);
  const agentId = viewState.agent || "";
  const eventId = viewState.event || "";
  const [data, setData] = useState<AgentObservabilitySearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const stream = useAgentObservatory(params.runId, data?.run.state);

  const replace = useCallback(
    (next: {
      agent?: string | null;
      event?: string | null;
      category?: string | null;
      status?: string | null;
      q?: string | null;
      from?: string | null;
      to?: string | null;
      offset?: number | null;
    }) => {
      const agent = next.agent === undefined ? viewState.agent : next.agent || undefined;
      const event = next.event === undefined ? viewState.event : next.event || undefined;
      router.replace(
        buildObservabilityViewUrl(params.projectId, {
          ...viewState,
          view: "search",
          run: params.runId,
          agent,
          event,
          category: next.category === undefined ? viewState.category : next.category || undefined,
          status: next.status === undefined ? viewState.status : next.status || undefined,
          q: next.q === undefined ? viewState.q : next.q || undefined,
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
      .getAgentObservabilitySearch(params.projectId, params.runId, {
        agent_id: agentId || undefined,
        event_id: eventId || undefined,
        category: viewState.category,
        query: viewState.q,
        status: viewState.status,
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
        setError(err instanceof Error ? err.message : "Unable to search observable records.");
        setLoading(false);
      });
  }, [agentId, eventId, params.projectId, params.runId, viewState.category, viewState.from, viewState.limit, viewState.offset, viewState.q, viewState.status, viewState.to]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <ObservabilityPageIntro
          projectId={params.projectId}
          runId={params.runId}
          view="search"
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
          eventType={data?.selected?.event_type}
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
        <AgentObservabilitySearch
          projectId={params.projectId}
          runId={params.runId}
          data={data}
          error={error}
          loading={loading}
          connection={stream.connection}
          liveTick={stream.events.size}
          selectedAgentId={agentId}
          selectedEventId={eventId}
          selectedCategory={viewState.category}
          selectedStatus={viewState.status}
          query={viewState.q}
          viewState={viewState}
          loadSearch={api.getAgentObservabilitySearch}
          onSelectAgent={(id) => replace({ agent: id || null, event: null, offset: 0 })}
          onSelectEvent={(id, sender) => replace({ agent: sender || agentId, event: id })}
          onSelectCategory={(id) => replace({ category: id, offset: 0 })}
          onSelectStatus={(id) => replace({ status: id, offset: 0 })}
          onQueryChange={(value) => replace({ q: value || null, event: null, offset: 0 })}
          onFromChange={(value) => replace({ from: value || null, offset: 0 })}
          onToChange={(value) => replace({ to: value || null, offset: 0 })}
          onPage={(offset) => replace({ offset })}
          onRetry={load}
          onResetView={() => router.replace(resetObservabilityViewUrl(params.projectId), { scroll: false })}
          onClearSearch={() => replace({ q: null, event: null })}
        />
      </div>
    </Shell>
  );
}

export default function AgentObservabilitySearchPage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Searching observable records…</p>}>
      <SearchPageInner />
    </Suspense>
  );
}
