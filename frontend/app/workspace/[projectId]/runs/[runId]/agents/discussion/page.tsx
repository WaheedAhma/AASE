"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { DiscussionObservatory } from "@/components/DiscussionObservatory";
import { extraAgentWorkspaceHref } from "@/lib/observabilityNav";
import { api, type DiscussionResponse } from "@/lib/api";
import { parseObservabilityViewState } from "@/lib/observabilityView";
import { sortedFeed } from "@/lib/observatory";
import { useAgentObservatory } from "@/lib/useAgentObservatory";

function DiscussionPageInner() {
  const params = useParams<{ projectId: string; runId: string }>();
  const search = useSearchParams();
  const viewState = useMemo(() => {
    const raw = new URLSearchParams(search.toString());
    raw.set("run", params.runId);
    const parsed = parseObservabilityViewState(raw);
    return { run: params.runId, agent: parsed.agent, event: parsed.event };
  }, [params.runId, search]);
  const initialAgent = viewState.agent || "all";
  const [data, setData] = useState<DiscussionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const stream = useAgentObservatory(params.runId);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    void api
      .getDiscussion(params.runId)
      .then((row) => {
        setData(row);
        setLoading(false);
      })
      .catch(() => {
        setError("Unable to load discussion.");
        setData(null);
        setLoading(false);
      });
  }, [params.runId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const relevant = [...stream.events.values()].some(
      (item) => item.agentEvent === "conversation" || item.agentEvent === "communication",
    );
    if (!relevant) return;
    void api
      .getDiscussion(params.runId)
      .then((row) => setData(row))
      .catch(() => undefined);
  }, [params.runId, stream.events]);

  const liveEvents = useMemo(() => sortedFeed(stream.events), [stream.events]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <Link
          href={extraAgentWorkspaceHref(params.projectId, params.runId, "/overview", viewState)}
          className="text-sm text-brass-400"
        >
          ← Observability Overview
        </Link>
        <h1 className="font-serif text-4xl text-paper">Discussion</h1>
        <p className="max-w-3xl text-paper/70">
          Chronological, recorded messages between agents. This is not chain-of-thought and not a
          generated recap.
        </p>
        <RunNav projectId={params.projectId} runId={params.runId} />
        <AgentsSubNav
          projectId={params.projectId}
          runId={params.runId}
          viewState={viewState}
          runState={stream.runState}
          connection={stream.connection}
          live={stream.connection === "live" || stream.connection === "restored"}
          loading={loading}
          terminal={stream.connection === "closed"}
        />
        <DiscussionObservatory
          data={data}
          loading={loading}
          error={error}
          onRetry={load}
          liveEvents={liveEvents}
          runState={stream.runState}
          connection={stream.connection}
          initialAgent={initialAgent}
        />
      </div>
    </Shell>
  );
}

export default function DiscussionPage() {
  return (
    <Suspense
      fallback={
        <p className="px-6 py-12 text-sm text-paper/55" data-testid="discussion-loading">
          Loading discussion…
        </p>
      }
    >
      <DiscussionPageInner />
    </Suspense>
  );
}
