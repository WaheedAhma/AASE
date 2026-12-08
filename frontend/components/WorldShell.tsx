"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";

const NAV = [
  { id: "home", label: "Home", match: "home" },
  { id: "projects", label: "Projects", match: "projects" },
  { id: "worlds", label: "Worlds", match: "worlds" },
  { id: "agents", label: "Agents", match: "agents" },
  { id: "scenarios", label: "Scenarios", match: "scenarios" },
  { id: "insights", label: "Insights", match: "insights" },
  { id: "signals", label: "Signals", match: "signals" },
  { id: "memory", label: "Memory", match: "memory" },
] as const;

function hrefFor(
  id: string,
  projectId?: string,
  runId?: string,
): string {
  if (id === "home") return "/";
  if (id === "projects") return "/workspace";
  if (id === "worlds") return projectId ? `/workspace/${projectId}` : "/workspace";
  if (id === "agents") {
    if (runId && projectId) return `/workspace/${projectId}/runs/${runId}/agents`;
    return projectId ? `/workspace/${projectId}/agents/observatory` : "/workspace";
  }
  if (id === "scenarios") {
    if (runId && projectId) return `/workspace/${projectId}/runs/${runId}/scenario`;
    return projectId ? `/workspace/${projectId}/runs/history` : "/workspace";
  }
  if (id === "insights") {
    if (runId && projectId) return `/workspace/${projectId}/runs/${runId}/analytics`;
    return projectId ? `/workspace/${projectId}/runs/analytics` : "/workspace";
  }
  if (id === "signals") {
    if (runId && projectId) return `/workspace/${projectId}/runs/${runId}/agents/alerts`;
    return projectId ? `/workspace/${projectId}/observability` : "/workspace";
  }
  if (id === "memory") {
    if (runId && projectId) return `/workspace/${projectId}/runs/${runId}/agents/memory`;
    return projectId ? `/workspace/${projectId}/agents/history` : "/workspace";
  }
  return "/workspace";
}

function isActive(match: string, path: string, projectId?: string): boolean {
  if (match === "home") return path === "/";
  if (match === "projects") return path === "/workspace";
  if (match === "worlds") {
    if (!projectId) return false;
    if (path === `/workspace/${projectId}`) return true;
    if (path.includes(`/workspace/${projectId}/new`)) return true;
    if (path.includes(`/workspace/${projectId}/runs/`)) return true;
    return false;
  }
  if (match === "agents") return path.includes("/agents");
  if (match === "scenarios") return path.includes("/scenario") || path.includes("/runs/history");
  if (match === "insights") return path.includes("/analytics");
  if (match === "signals") return path.includes("/observability") || path.includes("/alerts");
  if (match === "memory") return path.includes("/memory") || path.includes("/history");
  return false;
}

function RailIcon({ name }: { name: string }) {
  const common = "h-[18px] w-[18px]";
  const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.5 } as const;
  switch (name) {
    case "home":
      return (
        <svg className={common} viewBox="0 0 24 24" {...stroke} aria-hidden>
          <path d="M4 11.5 12 4l8 7.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-8.5Z" />
        </svg>
      );
    case "projects":
      return (
        <svg className={common} viewBox="0 0 24 24" {...stroke} aria-hidden>
          <rect x="4" y="5" width="7" height="7" rx="1.5" />
          <rect x="13" y="5" width="7" height="7" rx="1.5" />
          <rect x="4" y="14" width="7" height="7" rx="1.5" />
          <rect x="13" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case "worlds":
      return (
        <svg className={common} viewBox="0 0 24 24" {...stroke} aria-hidden>
          <circle cx="12" cy="12" r="8" />
          <path d="M4 12h16M12 4c2.5 3 2.5 13 0 16M12 4c-2.5 3-2.5 13 0 16" />
        </svg>
      );
    case "agents":
      return (
        <svg className={common} viewBox="0 0 24 24" {...stroke} aria-hidden>
          <circle cx="9" cy="9" r="3" />
          <circle cx="16" cy="10" r="2.2" />
          <path d="M4 19c.6-3 2.8-5 5-5s4.4 2 5 5M14 19c.3-2 1.6-3.4 3.2-3.4 1.4 0 2.6 1 3 2.8" />
        </svg>
      );
    case "scenarios":
      return (
        <svg className={common} viewBox="0 0 24 24" {...stroke} aria-hidden>
          <path d="M5 19V6m0 13 5-4 4 2 5-7" />
        </svg>
      );
    case "insights":
      return (
        <svg className={common} viewBox="0 0 24 24" {...stroke} aria-hidden>
          <path d="M5 19V11m5 8V7m5 12v-6m5 6V5" />
        </svg>
      );
    case "signals":
      return (
        <svg className={common} viewBox="0 0 24 24" {...stroke} aria-hidden>
          <path d="M5 13a7 7 0 0 1 14 0M8 16a4 4 0 0 1 8 0M12 19h.01" />
        </svg>
      );
    case "memory":
      return (
        <svg className={common} viewBox="0 0 24 24" {...stroke} aria-hidden>
          <rect x="5" y="6" width="14" height="12" rx="2" />
          <path d="M9 10h6M9 14h4" />
        </svg>
      );
    default:
      return (
        <svg className={common} viewBox="0 0 24 24" {...stroke} aria-hidden>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 5v2M12 17v2M5 12h2M17 12h2" />
        </svg>
      );
  }
}

function LogoMark() {
  return (
    <svg className="h-9 w-9" viewBox="0 0 36 36" aria-hidden>
      <circle cx="18" cy="18" r="16" fill="none" stroke="rgba(86,214,232,0.35)" strokeWidth="1" />
      <circle cx="18" cy="18" r="10" fill="none" stroke="rgba(167,139,250,0.45)" strokeWidth="1" />
      <circle cx="18" cy="18" r="3.5" fill="#56d6e8" />
      <circle cx="26" cy="11" r="1.6" fill="#a78bfa" />
      <circle cx="10" cy="24" r="1.4" fill="#fb923c" />
    </svg>
  );
}

export function WorldShell({
  children,
  projectId,
  runId,
}: {
  children: React.ReactNode;
  projectId?: string;
  runId?: string;
}) {
  const path = usePathname() || "";
  const [nominal, setNominal] = useState<boolean | null>(null);
  const [sourceCount, setSourceCount] = useState<number | null>(null);

  useEffect(() => {
    void api
      .health()
      .then((row) => setNominal(row.status === "ok"))
      .catch(() => setNominal(false));
  }, []);

  useEffect(() => {
    if (!projectId) {
      setSourceCount(null);
      return;
    }
    void api
      .listProjectSources(projectId)
      .then((rows) => setSourceCount(rows.length))
      .catch(() => setSourceCount(null));
  }, [projectId]);

  const spark = [4, 8, 6, 11, 9, 14, 10, Math.min(16, 4 + (sourceCount ?? 0))];
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    setNavOpen(false);
  }, [path]);

  const rail = (
    <>
      <Link href="/" className="mb-8 flex items-center gap-2.5 px-2" onClick={() => setNavOpen(false)}>
        <LogoMark />
        <span className="font-display text-2xl tracking-tight text-paper">AASE</span>
      </Link>
      <nav className="flex flex-1 flex-col gap-0.5" aria-label="World navigation">
        {NAV.map((item) => {
          const active = isActive(item.match, path, projectId);
          return (
            <Link
              key={item.id}
              href={hrefFor(item.id, projectId, runId)}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                active
                  ? "bg-white/[0.08] text-neon-cyan shadow-[inset_0_0_0_1px_rgba(86,214,232,0.25)]"
                  : "text-paper/55 hover:bg-white/5 hover:text-paper"
              }`}
            >
              <RailIcon name={item.id} />
              {item.label}
            </Link>
          );
        })}
        <Link
          href="/workspace"
          className="mt-auto flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-paper/55 hover:bg-white/5 hover:text-paper"
        >
          <RailIcon name="settings" />
          Settings
        </Link>
      </nav>
      <div className="mt-5 space-y-3 border-t border-white/10 px-2 pt-4">
        <div>
          <p className="text-[9px] uppercase tracking-[0.18em] text-paper/40">System Status</p>
          <p className={`mt-1 text-xs ${nominal === false ? "text-clay" : "text-sage"}`}>
            {nominal === false ? "Check API health" : "All Systems Nominal"}
          </p>
        </div>
        <div>
          <p className="text-[9px] uppercase tracking-[0.18em] text-paper/40">Evidence index</p>
          <p className="mt-1 font-display text-lg leading-none text-paper">
            {sourceCount == null ? "—" : sourceCount.toLocaleString()}
          </p>
          <svg className="mt-2 h-6 w-full text-sage" viewBox="0 0 80 24" aria-hidden>
            <polyline
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              points={spark.map((y, i) => `${i * 11},${22 - y}`).join(" ")}
            />
          </svg>
        </div>
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-neon-cyan/40 to-neon-violet/40 text-[10px] font-medium">
            OP
          </span>
          <div>
            <p className="text-xs text-paper">Operator</p>
            <p className="text-[10px] text-paper/40">Decision workspace</p>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <div className="world-shell min-h-screen text-paper">
      <div className="flex min-h-screen">
        <aside className="hidden w-[13.5rem] shrink-0 flex-col border-r border-white/10 bg-black/35 px-3 py-5 lg:flex">
          {rail}
        </aside>
        {navOpen ? (
          <div className="fixed inset-0 z-40 lg:hidden">
            <button
              type="button"
              className="absolute inset-0 bg-black/60"
              aria-label="Close navigation"
              onClick={() => setNavOpen(false)}
            />
            <aside className="relative z-10 flex h-full w-[15.5rem] flex-col border-r border-white/10 bg-[#070b14] px-3 py-5 shadow-2xl">
              {rail}
            </aside>
          </div>
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                className="rounded-lg border border-white/15 p-2 text-paper lg:hidden"
                aria-label="Open navigation"
                onClick={() => setNavOpen(true)}
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </button>
              <p className="truncate text-[11px] uppercase tracking-[0.22em] text-paper/45 sm:tracking-[0.28em]">
                Evidence <span className="text-neon-cyan/70">→</span> World{" "}
                <span className="text-neon-violet/70">→</span> Wisdom
              </p>
            </div>
            <span className="hidden shrink-0 items-center gap-2 rounded-full border border-neon-cyan/35 px-3 py-1 text-[11px] uppercase tracking-[0.16em] text-neon-cyan sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-neon-cyan" />
              Provenance On
            </span>
          </header>
          <main className="flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-7">
            <div className="world-page">{children}</div>
          </main>
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-4 py-3 text-[10px] uppercase tracking-[0.16em] text-paper/35 sm:px-6 lg:px-8">
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <span>Evidence First</span>
              <span>Provenance</span>
              <span>Synthetic Personas</span>
              <span>Scenario Branching</span>
              <span>Uncertainty Quantified</span>
            </div>
            <span className="text-paper/30">Human approval · No execute</span>
          </footer>
        </div>
      </div>
    </div>
  );
}
