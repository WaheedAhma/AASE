"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { ObservabilityPageIntro } from "@/components/ObservabilityWorkspace";
import { AgentActivityWorkspace } from "@/components/AgentActivityWorkspace";
import { SavedObservabilityView } from "@/components/SavedObservabilityView";
import { api, type AgentActivityWorkspaceResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";
import { useCanonicalObservabilityUrl } from "@/lib/useCanonicalObservabilityUrl";
import {
  buildObservabilityViewUrl,
  parseObservabilitySearch,
  resetObservabilityViewUrl,
  clearObservabilityFilters,
} from "@/lib/observabilityView";

function ActivityPageInner() {
  const params = useParams<{ projectId: string; runId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const viewState = useMemo(
    () => parseObservabilitySearch(search, { view: "activity", run: params.runId }),
    [params.runId, search],
  );
  useCanonicalObservabilityUrl(params.projectId, viewState);
  const agentId = viewState.agent || "";
  const eventId = viewState.event || "";
  const [data, setData] = useState<AgentActivityWorkspaceResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const stream = useAgentObservatory(params.runId, data?.run.state);

  const replace = useCallback(
    (next: { agent?: string | null; event?: string | null; category?: string | null }) => {
      const agent = next.agent === undefined ? viewState.agent : next.agent || undefined;
      const event = next.event === undefined ? viewState.event : next.event || undefined;
      const category = next.category === undefined ? viewState.category : next.category || undefined;
      router.replace(
        buildObservabilityViewUrl(params.projectId, {
          ...viewState,
          view: "activity",
          run: params.runId,
          agent,
          event,
          category,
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
      .getAgentActivityWorkspace(params.projectId, params.runId, {
        agent_id: agentId || undefined,
        event_id: eventId || undefined,
        event_type: viewState.type,
        stage: viewState.stage,
        from: viewState.from,
        to: viewState.to,
        limit: viewState.limit,
      })
      .then((row) => {
        setData(row);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setData(null);
        setError(err instanceof Error ? err.message : "Unable to load agent activity.");
        setLoading(false);
      });
  }, [agentId, eventId, params.projectId, params.runId, viewState.from, viewState.limit, viewState.stage, viewState.to, viewState.type]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <ObservabilityPageIntro
          projectId={params.projectId}
          runId={params.runId}
          view="activity"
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
          eventType={data?.selected_event?.event_type}
          eventStage={data?.selected_event?.stage}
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
        <AgentActivityWorkspace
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
          loadActivity={(projectId, runId, query) =>
            api.getAgentActivityWorkspace(projectId, runId, {
              ...query,
              agent_id: agentId || query?.agent_id,
              event_id: eventId || query?.event_id,
            })
          }
          onSelectAgent={(id) => replace({ agent: id, event: null })}
          onSelectEvent={(id) => replace({ event: id })}
          onSelectCategory={(category) => replace({ category })}
          onRetry={load}
          onResetView={() => router.replace(resetObservabilityViewUrl(params.projectId), { scroll: false })}
          onClearSelection={() => replace({ agent: null, event: null })}
          onNavigate={(href) => router.replace(href, { scroll: false })}
        />
      </div>
    </Shell>
  );
}

export default function AgentActivityPage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Loading agent activity…</p>}>
      <ActivityPageInner />
    </Suspense>
  );
}
