"use client";

import Link from "next/link";

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-baseline gap-3">
            <span className="font-serif text-xl tracking-tight text-paper">AASE</span>
            <span className="hidden text-xs uppercase tracking-[0.22em] text-brass-400 sm:inline">
              Decision workspace
            </span>
          </Link>
          <nav className="flex items-center gap-6 text-sm text-paper/70">
            <Link href="/workspace" className="hover:text-paper">
              Workspaces
            </Link>
            <a href="http://localhost:8000/health" className="hover:text-paper">
              API health
            </a>
          </nav>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
