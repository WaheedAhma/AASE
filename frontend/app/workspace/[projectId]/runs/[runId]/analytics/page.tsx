"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { RunAnalytics } from "@/components/RunAnalytics";
import { api, type RunAnalyticsResponse } from "@/lib/api";
import { sortedFeed } from "@/lib/observatory";
import { useAgentObservatory } from "@/lib/useAgentObservatory";

export default function AnalyticsPage() {
  const params = useParams<{ projectId: string; runId: string }>();
  const [data, setData] = useState<RunAnalyticsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const stream = useAgentObservatory(params.runId);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    void api
      .getRunAnalytics(params.runId)
      .then((row) => {
        setData(row);
        setLoading(false);
      })
      .catch(() => {
        setError("Unable to load analytics.");
        setData(null);
        setLoading(false);
      });
  }, [params.runId]);

  useEffect(() => {
    load();
  }, [load]);

  const liveEvents = useMemo(() => sortedFeed(stream.events), [stream.events]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <Link
          href={`/workspace/${params.projectId}/runs/${params.runId}`}
          className="text-sm text-brass-400"
        >
          ← Back
        </Link>
        <h1 className="font-serif text-4xl text-paper">Run Analytics</h1>
        <p className="max-w-3xl text-paper/70">
          Observable facts and recorded activity for this run.
        </p>
        <RunNav projectId={params.projectId} runId={params.runId} state={stream.runState} />
        <RunAnalytics
          data={data}
          loading={loading}
          error={error}
          runId={params.runId}
          runState={stream.runState}
          liveTick={liveEvents.length}
          connection={stream.connection}
        />
      </div>
    </Shell>
  );
}
