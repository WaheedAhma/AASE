"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { Shell } from "@/components/Shell";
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
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    if (!name) return;
    const project = await api.createProject(name);
    event.currentTarget.reset();
    await refresh();
    window.location.href = `/workspace/${project.id}`;
  }

  return (
    <Shell>
      <div className="mx-auto max-w-6xl px-6 py-12">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-xs uppercase tracking-[0.22em] text-brass-400">Workspaces</p>
            <h1 className="mt-2 font-serif text-4xl text-paper">Your companies and questions</h1>
            <p className="mt-2 max-w-xl text-paper/60">
              Each workspace holds sources, previous runs, and follow-ups. Start a run when you have a
              real decision to pressure-test.
            </p>
          </div>
          <form onSubmit={onCreate} className="flex gap-3" data-testid="create-project-form">
            <input
              name="name"
              required
              placeholder="e.g. Product X · Germany"
              className="w-64 rounded-full border border-white/10 bg-ink-900 px-4 py-2 text-sm outline-none focus:border-brass-500"
            />
            <button
              type="submit"
              className="rounded-full bg-brass-500 px-4 py-2 text-sm font-medium text-ink-950"
            >
              New workspace
            </button>
          </form>
        </div>
        {error ? <p className="mt-6 text-sm text-clay">{error}</p> : null}
        <ul className="mt-10 grid gap-4">
          {projects.map((project) => (
            <li key={project.id}>
              <Link
                href={`/workspace/${project.id}`}
                className="block rounded-2xl border border-white/10 bg-ink-800/70 p-5 hover:border-brass-500/40"
              >
                <p className="font-serif text-xl text-paper">{project.name}</p>
                <p className="mt-1 text-xs text-paper/40">
                  {project.saved ? "Saved" : "Unsaved draft"} · {new Date(project.created_at).toLocaleString()}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Shell>
  );
}
