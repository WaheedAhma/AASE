"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { AgentTrendsPanel } from "@/components/AgentTrendsPanel";
import { api, type AgentTrendsResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";

function TrendsPageInner() {
  const params = useParams<{ projectId: string }>();
  const search = useSearchParams();
  const initialAgent = search.get("agent") || "";
  const [data, setData] = useState<AgentTrendsResponse | null>(null);
  const [agentId, setAgentId] = useState(initialAgent);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [sortBy, setSortBy] = useState("started_at");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [runLimit, setRunLimit] = useState(20);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const liveRunId = data?.runs.find((row) => row.live)?.run_id;
  const stream = useAgentObservatory(liveRunId);

  const load = useCallback(
    (id: string) => {
      setLoading(true);
      setError(null);
      void api
        .getProjectAgentTrends(params.projectId, {
          agent_id: id || undefined,
          run_limit: runLimit,
          sort_by: sortBy,
          order,
          from: from ? `${from}T00:00:00.000Z` : undefined,
          to: to ? `${to}T23:59:59.999Z` : undefined,
        })
        .then((row) => {
          setData(row);
          setLoading(false);
          setSelectedRunId((current) => {
            if (current && row.runs.some((item) => item.run_id === current)) return current;
            return row.runs[0]?.run_id || "";
          });
        })
        .catch(() => {
          setData(null);
          setError("Unable to load agent trends.");
          setLoading(false);
        });
    },
    [params.projectId, runLimit, sortBy, order, from, to],
  );

  useEffect(() => {
    load(agentId);
  }, [agentId, load]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <Link href={`/workspace/${params.projectId}`} className="text-sm text-brass-400">
          ← Back
        </Link>
        <h1 className="font-serif text-4xl text-paper">Agent Trends</h1>
        <AgentsSubNav projectId={params.projectId} />
        <AgentTrendsPanel
          projectId={params.projectId}
          data={data}
          error={error}
          loading={loading}
          connection={stream.connection}
          liveTick={stream.events.size}
          selectedRunId={selectedRunId}
          loadTrends={(projectId, params) =>
            api.getProjectAgentTrends(projectId, {
              run_limit: runLimit,
              sort_by: sortBy,
              order,
              from: from ? `${from}T00:00:00.000Z` : undefined,
              to: to ? `${to}T23:59:59.999Z` : undefined,
              ...params,
            })
          }
          onSelectAgent={setAgentId}
          onSelectRun={setSelectedRunId}
          onRetry={() => load(agentId)}
          onSort={(nextSort, nextOrder) => {
            setSortBy(nextSort);
            setOrder(nextOrder);
          }}
          onRange={setRunLimit}
          onDates={(nextFrom, nextTo) => {
            setFrom(nextFrom);
            setTo(nextTo);
          }}
        />
      </div>
    </Shell>
  );
}

export default function AgentTrendsPage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Loading agent trends…</p>}>
      <TrendsPageInner />
    </Suspense>
  );
}
