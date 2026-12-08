"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { WorldShell } from "@/components/WorldShell";
import { api, type Project } from "@/lib/api";

export default function WorkspacePage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    try {
      setProjects(await api.listProjects());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load workspaces");
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    if (!name) return;
    try {
      const project = await api.createProject(name);
      form.reset();
      window.location.assign(`/workspace/${project.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create workspace");
    }
  }

  return (
    <WorldShell>
      <div className="space-y-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)] lg:items-end">
          <div>
            <p className="text-[11px] uppercase tracking-[0.28em] text-neon-cyan/80">Workspaces</p>
            <h1 className="mt-2 font-display text-3xl text-paper sm:text-4xl">Your companies and questions</h1>
            <p className="mt-2 max-w-xl text-sm text-paper/55 sm:text-base">
              First create a short folder name (your company). Do not paste the product idea here —
              you will type that on the next screen under New question.
            </p>
          </div>
          <form onSubmit={onCreate} className="flex w-full flex-col gap-3 sm:flex-row" data-testid="create-project-form">
            <input
              name="name"
              required
              maxLength={80}
              placeholder="e.g. Watches"
              className="min-w-0 flex-1 rounded-full border border-white/10 bg-black/40 px-4 py-2.5 text-sm outline-none focus:border-neon-cyan"
            />
            <button type="submit" className="world-cta shrink-0 px-5 py-2.5 text-sm">
              New workspace
            </button>
          </form>
        </div>
        {error ? <p className="text-sm text-clay">{error}</p> : null}
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => (
            <li key={project.id}>
              <Link
                href={`/workspace/${project.id}`}
                className="world-glass block h-full rounded-[1.5rem] p-5 hover:ring-1 hover:ring-neon-cyan/30"
              >
                <p className="font-display text-2xl text-paper">{project.name}</p>
                <p className="mt-1 text-xs text-paper/40">
                  {project.saved ? "Saved" : "Unsaved draft"} · {new Date(project.created_at).toLocaleString()}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </WorldShell>
  );
}
