"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { ObservabilityPageIntro } from "@/components/ObservabilityWorkspace";
import { AgentCollaboration } from "@/components/AgentCollaboration";
import { SavedObservabilityView } from "@/components/SavedObservabilityView";
import { api, type AgentCollaborationResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";
import { useCanonicalObservabilityUrl } from "@/lib/useCanonicalObservabilityUrl";
import {
  buildObservabilityViewUrl,
  parseObservabilitySearch,
  resetObservabilityViewUrl,
  clearObservabilityFilters,
} from "@/lib/observabilityView";

function CollaborationPageInner() {
  const params = useParams<{ projectId: string; runId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const viewState = useMemo(
    () => parseObservabilitySearch(search, { view: "collaboration", run: params.runId }),
    [params.runId, search],
  );
  useCanonicalObservabilityUrl(params.projectId, viewState);
  const agentId = viewState.agent || "";
  const communicationId = viewState.communication || "";
  const eventId = viewState.event || "";
  const [data, setData] = useState<AgentCollaborationResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const stream = useAgentObservatory(params.runId, data?.run.state);

  const replace = useCallback(
    (next: { agent?: string | null; communication?: string | null; event?: string | null }) => {
      const agent = next.agent === undefined ? viewState.agent : next.agent || undefined;
      const communication = next.communication === undefined ? viewState.communication : next.communication || undefined;
      const event = next.event === undefined ? viewState.event : next.event || undefined;
      router.replace(
        buildObservabilityViewUrl(params.projectId, {
          ...viewState,
          view: "collaboration",
          run: params.runId,
          agent,
          communication,
          event,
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
      .getAgentCollaboration(params.projectId, params.runId, {
        agent_id: agentId || undefined,
        communication_id: communicationId || undefined,
        event_id: eventId || undefined,
      })
      .then((row) => {
        setData(row);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setData(null);
        setError(err instanceof Error ? err.message : "Unable to load agent collaboration.");
        setLoading(false);
      });
  }, [agentId, communicationId, eventId, params.projectId, params.runId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <ObservabilityPageIntro
          projectId={params.projectId}
          runId={params.runId}
          view="collaboration"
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
        <AgentCollaboration
          projectId={params.projectId}
          runId={params.runId}
          data={data}
          error={error}
          loading={loading}
          connection={stream.connection}
          liveTick={stream.events.size}
          selectedAgentId={agentId}
          selectedCommunicationId={communicationId}
          selectedEventId={eventId}
          viewState={viewState}
          loadCollaboration={(projectId, runId, query) =>
            api.getAgentCollaboration(projectId, runId, {
              ...query,
              agent_id: agentId || query?.agent_id,
              communication_id: communicationId || query?.communication_id,
              event_id: eventId || query?.event_id,
            })
          }
          onSelectAgent={(id) => replace({ agent: id, communication: null, event: null })}
          onSelectCommunication={(id, sender) =>
            replace({
              agent: sender || agentId,
              communication: id,
              event: null,
            })
          }
          onRetry={load}
          onResetView={() => router.replace(resetObservabilityViewUrl(params.projectId), { scroll: false })}
          onClearSelection={() => replace({ agent: null, communication: null, event: null })}
        />
      </div>
    </Shell>
  );
}

export default function AgentCollaborationPage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Loading agent collaboration…</p>}>
      <CollaborationPageInner />
    </Suspense>
  );
}
