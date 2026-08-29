"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { SourceUpload } from "@/components/SourceUpload";
import { api, type Project, type Run } from "@/lib/api";

export default function ProjectWorkspacePage() {
  const params = useParams<{ projectId: string }>();
  const projectId = params.projectId;
  const [project, setProject] = useState<Project | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);

  useEffect(() => {
    void api.getProject(projectId).then(setProject);
    void api.listRuns(projectId).then(setRuns);
  }, [projectId]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl px-6 py-12">
        <p className="text-xs uppercase tracking-[0.22em] text-brass-400">Workspace</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <h1 className="font-serif text-4xl text-paper">{project?.name ?? "Loading…"}</h1>
          <Link
            href={`/workspace/${projectId}/new`}
            className="rounded-full bg-brass-500 px-5 py-2 text-sm font-medium text-ink-950"
          >
            New question
          </Link>
        </div>
        <p className="mt-3 max-w-2xl text-paper/60">
          Previous runs stay here. Open one to watch live progress, or start a new product-launch
          question. The recommendation is for human approval — there is no execute button.
        </p>
        <ul className="mt-10 space-y-3">
          {runs.map((run) => (
            <li key={run.id}>
              <Link
                href={`/workspace/${projectId}/runs/${run.id}`}
                className="block rounded-2xl border border-white/10 bg-ink-800/70 p-5 hover:border-brass-500/40"
              >
                <p className="text-paper">{run.query}</p>
                <p className="mt-2 text-xs text-paper/40">
                  {run.state} · spend ${run.running_spend_usd.toFixed(4)} · {run.mode} / {run.profile}
                </p>
              </Link>
              <Link
                href={`/workspace/${projectId}/runs/${run.id}/evidence`}
                className="mt-2 inline-block text-xs text-brass-400 hover:text-brass-500"
              >
                Evidence
              </Link>
            </li>
          ))}
          {runs.length === 0 ? (
            <li className="rounded-2xl border border-dashed border-white/10 p-8 text-sm text-paper/50">
              No runs yet. Ask the first question.
            </li>
          ) : null}
        </ul>
        <SourceUpload projectId={projectId} />
      </div>
    </Shell>
  );
}
