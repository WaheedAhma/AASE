"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { WorldShell } from "@/components/WorldShell";
import { SourceUpload } from "@/components/SourceUpload";
import { api, type Project, type Run } from "@/lib/api";

const TOOLS = [
  { href: (id: string) => `/workspace/${id}/observability`, label: "Observability" },
  { href: (id: string) => `/workspace/${id}/observability/investigation`, label: "Investigation" },
  { href: (id: string) => `/workspace/${id}/agents/history`, label: "Historical agents" },
  { href: (id: string) => `/workspace/${id}/agents/observatory`, label: "Agent observatory" },
  { href: (id: string) => `/workspace/${id}/agents/trends`, label: "Agent trends" },
  { href: (id: string) => `/workspace/${id}/runs/history`, label: "Run history" },
  { href: (id: string) => `/workspace/${id}/runs/analytics`, label: "Run analytics" },
] as const;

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
    <WorldShell projectId={projectId}>
      <div className="space-y-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-[0.28em] text-neon-cyan/80">Workspace</p>
            <h1 className="mt-2 font-display text-3xl text-paper sm:text-4xl">{project?.name ?? "Loading…"}</h1>
            <p className="mt-3 max-w-2xl text-sm text-paper/60">
              Previous runs stay here. Open one to watch live progress, or start a new product-launch
              question. The recommendation is for human approval — there is no execute button.
            </p>
          </div>
          <Link href={`/workspace/${projectId}/new`} className="world-cta shrink-0 self-start px-5 py-2.5 text-sm">
            New question
          </Link>
        </div>
        <nav className="world-glass rounded-2xl px-2 py-2" aria-label="Workspace tools">
          <div className="world-hscroll">
            {TOOLS.map((item) => (
              <Link
                key={item.label}
                href={item.href(projectId)}
                className="shrink-0 whitespace-nowrap rounded-full border border-white/15 px-3 py-1.5 text-xs text-paper/80 hover:border-neon-cyan/40"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </nav>
        <ul className="grid gap-4 md:grid-cols-2">
          {runs.map((run) => (
            <li key={run.id} className="world-glass rounded-[1.5rem] p-5">
              <Link href={`/workspace/${projectId}/runs/${run.id}`} className="block">
                <p className="text-paper">{run.query}</p>
                <p className="mt-2 text-xs text-paper/40">
                  {run.state} · spend ${run.running_spend_usd.toFixed(4)} · {run.mode} / {run.profile}
                </p>
              </Link>
              <div className="mt-3 flex flex-wrap gap-3 text-xs">
                <Link href={`/workspace/${projectId}/runs/${run.id}/evidence`} className="text-brass-400 hover:text-brass-500">
                  Evidence
                </Link>
                <Link
                  href={`/workspace/${projectId}/runs/${run.id}/agents/activity`}
                  className="text-brass-400 hover:text-brass-500"
                >
                  Agent Activity
                </Link>
              </div>
            </li>
          ))}
          {runs.length === 0 ? (
            <li className="rounded-2xl border border-dashed border-white/10 p-8 text-sm text-paper/50 md:col-span-2">
              No runs yet. Ask the first question.
            </li>
          ) : null}
        </ul>
        <SourceUpload projectId={projectId} />
      </div>
    </WorldShell>
  );
}
