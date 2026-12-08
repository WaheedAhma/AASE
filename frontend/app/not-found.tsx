import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-[11px] uppercase tracking-[0.28em] text-neon-cyan/80">AASE</p>
      <h1 className="font-display text-4xl text-paper">Page not found</h1>
      <p className="max-w-md text-sm text-paper/55">This route is not part of the decision workspace.</p>
      <Link href="/" className="world-cta px-6 py-2 text-sm">
        Back to home
      </Link>
    </main>
  );
}
