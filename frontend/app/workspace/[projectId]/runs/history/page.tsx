"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { ProjectRunHistory } from "@/components/ProjectRunHistory";
import { api, type Project, type ProjectRunHistoryResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";

export default function ProjectRunHistoryPage() {
  const params = useParams<{ projectId: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [data, setData] = useState<ProjectRunHistoryResponse | null>(null);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [sortBy, setSortBy] = useState("started_at");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [limit, setLimit] = useState(20);
  const [offset, setOffset] = useState(0);
  const [state, setState] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const liveRunId = data?.runs.find((row) => row.live)?.run_id;
  const stream = useAgentObservatory(liveRunId);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    void api
      .getProjectRunHistory(params.projectId, {
        limit,
        offset,
        sort_by: sortBy,
        order,
        state: state === "all" ? undefined : state,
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
        setError("Unable to load run history.");
        setLoading(false);
      });
  }, [params.projectId, limit, offset, sortBy, order, state, from, to]);

  useEffect(() => {
    void api.getProject(params.projectId).then(setProject).catch(() => setProject(null));
  }, [params.projectId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <Link href={`/workspace/${params.projectId}`} className="text-sm text-brass-400">
          ← Back
        </Link>
        <h1 className="font-serif text-4xl text-paper">Run History</h1>
        <p className="max-w-3xl text-paper/70">
          Review recorded run activity and changes across this project.
        </p>
        {project ? <p className="text-xs text-paper/45">{project.name}</p> : null}
        <AgentsSubNav projectId={params.projectId} />
        <ProjectRunHistory
          projectId={params.projectId}
          data={data}
          error={error}
          loading={loading}
          connection={stream.connection}
          liveTick={stream.events.size}
          selectedRunId={selectedRunId}
          compareRunId={data?.runs.find((row) => row.run_id !== selectedRunId)?.run_id}
          loadHistory={(projectId, extra) =>
            api.getProjectRunHistory(projectId, {
              limit,
              offset,
              sort_by: sortBy,
              order,
              state: state === "all" ? undefined : state,
              from: from ? `${from}T00:00:00.000Z` : undefined,
              to: to ? `${to}T23:59:59.999Z` : undefined,
              ...extra,
            })
          }
          onSelectRun={setSelectedRunId}
          onRetry={load}
          onSort={(nextSort, nextOrder) => {
            setSortBy(nextSort);
            setOrder(nextOrder);
            setOffset(0);
          }}
          onState={(next) => {
            setState(next);
            setOffset(0);
          }}
          onRange={(next) => {
            setLimit(next);
            setOffset(0);
          }}
          onDates={(nextFrom, nextTo) => {
            setFrom(nextFrom);
            setTo(nextTo);
            setOffset(0);
          }}
          onPage={setOffset}
        />
      </div>
    </Shell>
  );
}
