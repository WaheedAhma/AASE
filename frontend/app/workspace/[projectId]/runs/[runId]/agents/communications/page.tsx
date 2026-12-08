"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { CommunicationObservatory } from "@/components/CommunicationObservatory";
import { extraAgentWorkspaceHref } from "@/lib/observabilityNav";
import { api, type CommunicationItem, type CommunicationsResponse } from "@/lib/api";
import { parseObservabilityViewState } from "@/lib/observabilityView";
import { sortedFeed } from "@/lib/observatory";
import { useAgentObservatory } from "@/lib/useAgentObservatory";

function CommunicationsPageInner() {
  const params = useParams<{ projectId: string; runId: string }>();
  const search = useSearchParams();
  const viewState = useMemo(() => {
    const raw = new URLSearchParams(search.toString());
    raw.set("run", params.runId);
    const parsed = parseObservabilityViewState(raw);
    return { run: params.runId, agent: parsed.agent, event: parsed.event };
  }, [params.runId, search]);
  const [data, setData] = useState<CommunicationsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const stream = useAgentObservatory(params.runId);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    void api
      .getCommunications(params.runId)
      .then((row) => {
        setData(row);
        setLoading(false);
      })
      .catch(() => {
        setError("Unable to load agent communication.");
        setData(null);
        setLoading(false);
      });
  }, [params.runId]);

  useEffect(() => {
    load();
  }, [load]);

  const liveItems: CommunicationItem[] = useMemo(
    () =>
      sortedFeed(stream.events)
        .filter((item) => item.agentEvent === "communication")
        .map((item) => ({
          event_id: item.id,
          run_id: params.runId,
          message_id: null,
          sender_agent_id: item.agentId,
          receiver: typeof item.payload.receiver === "string" ? item.payload.receiver : null,
          receiver_agent_id: typeof item.payload.receiver === "string" ? item.payload.receiver : null,
          message_type: typeof item.payload.message_type === "string" ? item.payload.message_type : null,
          timestamp: item.timestamp,
          message: item.message,
          trace_id: null,
          payload: {},
          envelope: {},
        })),
    [params.runId, stream.events],
  );

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <Link
          href={extraAgentWorkspaceHref(params.projectId, params.runId, "/overview", viewState)}
          className="text-sm text-brass-400"
        >
          ← Observability Overview
        </Link>
        <h1 className="font-serif text-4xl text-paper">Communications</h1>
        <p className="max-w-3xl text-paper/70">
          MessageBus envelopes persisted from exploration. This is not the meeting conversation
          log and not agent memory.
        </p>
        <RunNav projectId={params.projectId} runId={params.runId} />
        <AgentsSubNav
          projectId={params.projectId}
          runId={params.runId}
          viewState={viewState}
          connection={stream.connection}
          live={stream.connection === "live" || stream.connection === "restored"}
          loading={loading}
          terminal={stream.connection === "closed"}
        />
        {loading ? <p className="text-sm text-paper/55">Loading communication...</p> : null}
        {error ? (
          <div className="space-y-3">
            <p className="text-sm text-clay">{error}</p>
            <button
              type="button"
              onClick={() => load()}
              className="rounded-full border border-white/15 px-4 py-1 text-sm text-paper/80"
            >
              Retry
            </button>
          </div>
        ) : null}
        {!loading && !error && data ? (
          <CommunicationObservatory data={data} liveItems={liveItems} />
        ) : null}
      </div>
    </Shell>
  );
}

export default function CommunicationsPage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Loading communication…</p>}>
      <CommunicationsPageInner />
    </Suspense>
  );
}
