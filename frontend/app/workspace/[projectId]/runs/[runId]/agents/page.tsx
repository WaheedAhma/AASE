"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { AgentWorkspace } from "@/components/AgentWorkspace";
import { api, type AgentActivityResponse, type AgentComparisonResponse, type AgentContributionResponse, type AgentImpactResponse, type AgentJourneyResponse, type AgentPerformanceResponse } from "@/lib/api";

function loadErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : "";
  try {
    const parsed = JSON.parse(raw) as { detail?: unknown };
    if (typeof parsed.detail === "string" && parsed.detail.length < 200) {
      return parsed.detail;
    }
  } catch {
    /* not JSON */
  }
  return "Unable to load agent activity.";
}

export default function AgentsPage() {
  const params = useParams<{ projectId: string; runId: string }>();
  const [data, setData] = useState<AgentActivityResponse | null>(null);
  const [performance, setPerformance] = useState<AgentPerformanceResponse | null>(null);
  const [contribution, setContribution] = useState<AgentContributionResponse | null>(null);
  const [contributionError, setContributionError] = useState<string | null>(null);
  const [journey, setJourney] = useState<AgentJourneyResponse | null>(null);
  const [impact, setImpact] = useState<AgentImpactResponse | null>(null);
  const [impactError, setImpactError] = useState<string | null>(null);
  const [comparison, setComparison] = useState<AgentComparisonResponse | null>(null);
  const [comparisonError, setComparisonError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    setPerformance(null);
    setContribution(null);
    setContributionError(null);
    setJourney(null);
    setImpact(null);
    setImpactError(null);
    setComparison(null);
    setComparisonError(null);
    void api
      .getAgentActivity(params.runId)
      .then((row) => {
        setData(row);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(loadErrorMessage(err));
        setData(null);
        setLoading(false);
      });
    void api
      .getAgentPerformance(params.runId)
      .then((perf) => {
        setPerformance(perf);
      })
      .catch(() => {
        setPerformance(null);
      });
    void api
      .getAgentContribution(params.runId)
      .then((row) => {
        setContribution(row);
        setContributionError(null);
      })
      .catch(() => {
        setContribution(null);
        setContributionError("Unable to load contribution.");
      });
    void api
      .getAgentJourney(params.runId)
      .then((row) => {
        setJourney(row);
      })
      .catch(() => {
        setJourney(null);
      });
    void api
      .getAgentImpact(params.runId)
      .then((row) => {
        setImpact(row);
        setImpactError(null);
      })
      .catch(() => {
        setImpact(null);
        setImpactError("Unable to load impact.");
      });
    void api
      .getAgentComparison(params.runId)
      .then((row) => {
        setComparison(row);
        setComparisonError(null);
      })
      .catch(() => {
        setComparison(null);
        setComparisonError("Unable to load comparison.");
      });
  }, [params.runId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <Link
          href={`/workspace/${params.projectId}/runs/${params.runId}`}
          className="text-sm text-brass-400"
        >
          ← Back
        </Link>
        <h1 className="font-serif text-4xl text-paper">Agent workspace</h1>
        <p className="max-w-3xl text-paper/70">
          Inspect the agents on this run, including live status while the run is executing.
          Activity, memory, communications, performance, and the full trace still come from persisted records.
        </p>
        <RunNav projectId={params.projectId} runId={params.runId} />
        <AgentsSubNav projectId={params.projectId} runId={params.runId} loading={loading} />
        {loading ? <p className="text-sm text-paper/55">Loading agents...</p> : null}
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
          <AgentWorkspace
            data={data}
            communicationsHref={`/workspace/${params.projectId}/runs/${params.runId}/agents/communications`}
            collaborationHref={`/workspace/${params.projectId}/runs/${params.runId}/agents/collaboration`}
            discussionHref={`/workspace/${params.projectId}/runs/${params.runId}/agents/discussion`}
            comparisonHref={`/workspace/${params.projectId}/runs/${params.runId}/agents/comparison`}
            activityHref={`/workspace/${params.projectId}/runs/${params.runId}/agents/activity`}
            profileHref={`/workspace/${params.projectId}/runs/${params.runId}/agents/profile`}
            transparencyHref={`/workspace/${params.projectId}/runs/${params.runId}/agents/transparency`}
            performanceByAgent={Object.fromEntries(
              (performance?.agents ?? []).map((row) => [row.agent_id, row]),
            )}
            runId={params.runId}
            contributionByAgent={Object.fromEntries(
              (contribution?.agents ?? []).map((row) => [row.agent_id, row]),
            )}
            contributionPack={contribution}
            contributionError={contributionError}
            journey={journey}
            candidatesHref={`/workspace/${params.projectId}/runs/${params.runId}/candidates`}
            evidenceHref={`/workspace/${params.projectId}/runs/${params.runId}/evidence`}
            loadReplay={api.getAgentReplay}
            impactByAgent={Object.fromEntries((impact?.agents ?? []).map((row) => [row.agent_id, row]))}
            impactPack={impact}
            impactError={impactError}
            comparisonPack={comparison}
            comparisonError={comparisonError}
          />
        ) : null}
      </div>
    </Shell>
  );
}
