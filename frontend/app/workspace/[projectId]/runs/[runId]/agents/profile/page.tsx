"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { ObservabilityPageIntro } from "@/components/ObservabilityWorkspace";
import { AgentProfile } from "@/components/AgentProfile";
import { SavedObservabilityView } from "@/components/SavedObservabilityView";
import { api, type AgentProfileResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";
import { useCanonicalObservabilityUrl } from "@/lib/useCanonicalObservabilityUrl";
import {
  buildObservabilityViewUrl,
  parseObservabilitySearch,
  resetObservabilityViewUrl,
  clearObservabilityFilters,
} from "@/lib/observabilityView";

function ProfilePageInner() {
  const params = useParams<{ projectId: string; runId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const viewState = useMemo(
    () => parseObservabilitySearch(search, { view: "profile", run: params.runId }),
    [params.runId, search],
  );
  useCanonicalObservabilityUrl(params.projectId, viewState);
  const agentId = viewState.agent || "";
  const eventId = viewState.event || "";
  const [data, setData] = useState<AgentProfileResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(agentId));
  const stream = useAgentObservatory(params.runId, data?.run.state);

  const replace = useCallback(
    (next: { agent?: string | null; event?: string | null }) => {
      const agent = next.agent === undefined ? viewState.agent : next.agent || undefined;
      const event = next.event === undefined ? viewState.event : next.event || undefined;
      router.replace(
        buildObservabilityViewUrl(params.projectId, {
          ...viewState,
          view: "profile",
          run: params.runId,
          agent,
          event,
        }),
        { scroll: false },
      );
    },
    [params.projectId, params.runId, router, viewState],
  );

  const load = useCallback(() => {
    if (!agentId) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    void api
      .getAgentProfile(params.projectId, params.runId, agentId, { event_id: eventId || undefined })
      .then((row) => {
        setData(row);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setData(null);
        setError(err instanceof Error ? err.message : "Unable to load agent profile.");
        setLoading(false);
      });
  }, [agentId, eventId, params.projectId, params.runId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <ObservabilityPageIntro
          projectId={params.projectId}
          runId={params.runId}
          view="profile"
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
          eventType={data?.event?.type}
          eventStage={data?.event?.stage}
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
        <AgentProfile
          projectId={params.projectId}
          runId={params.runId}
          data={data}
          error={error}
          loading={loading}
          connection={stream.connection}
          liveTick={stream.events.size}
          selectedEventId={eventId}
          viewState={viewState}
          loadProfile={(projectId, runId, id) =>
            api.getAgentProfile(projectId, runId, id, { event_id: eventId || undefined })
          }
          onSelectEvent={(id) => replace({ event: id })}
          onRetry={load}
          onResetView={() => router.replace(resetObservabilityViewUrl(params.projectId), { scroll: false })}
          onBackToTransparency={() =>
            router.replace(
              buildObservabilityViewUrl(params.projectId, {
                view: "transparency",
                run: params.runId,
                agent: agentId || undefined,
                event: eventId || undefined,
              }),
              { scroll: false },
            )
          }
          onNavigate={(href) => router.replace(href, { scroll: false })}
        />
      </div>
    </Shell>
  );
}

export default function AgentProfilePage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Loading agent profile…</p>}>
      <ProfilePageInner />
    </Suspense>
  );
}
