"use client";

import Link from "next/link";

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-white/10">
        <div className="mx-auto flex w-full max-w-[90rem] items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex min-w-0 items-baseline gap-3">
            <span className="font-serif text-xl tracking-tight text-paper">AASE</span>
            <span className="hidden text-xs uppercase tracking-[0.22em] text-brass-400 sm:inline">
              Decision workspace
            </span>
          </Link>
          <nav className="flex shrink-0 items-center gap-4 text-sm text-paper/70 sm:gap-6">
            <Link href="/workspace" className="hover:text-paper">
              Workspaces
            </Link>
            <a href="http://localhost:8000/health" className="hover:text-paper">
              API health
            </a>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[90rem] px-4 py-6 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
