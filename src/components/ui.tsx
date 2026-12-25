import Link from "next/link";
import { site } from "@/lib/site";

export const btn = "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50";
export const btnPrimary = `${btn} bg-sky-700 text-white hover:bg-sky-800`;
export const btnSecondary = `${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
export const btnGhost = `${btn} text-slate-600 hover:bg-slate-100`;
export const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-100";
export const card = "rounded-xl border border-slate-200 bg-white";

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 font-bold text-slate-900">
      <svg viewBox="0 0 64 64" className="h-8 w-8" aria-hidden="true">
        <rect width="64" height="64" rx="14" fill="#0369a1" />
        <rect x="14" y="34" width="10" height="16" rx="2" fill="#fff" />
        <rect x="27" y="24" width="10" height="26" rx="2" fill="#fff" />
        <rect x="40" y="14" width="10" height="36" rx="2" fill="#fff" />
      </svg>
      {site.name}
    </span>
  );
}

export function Nav() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link href="/">
          <Logo />
        </Link>
        <nav className="flex items-center gap-5 text-sm text-slate-600">
          <Link href="/app" className="hover:text-slate-900">
            Open the planner
          </Link>
          <Link href="/docs" className="hover:text-slate-900">
            API docs
          </Link>
          <a href={site.repoUrl} className="hover:text-slate-900">
            GitHub
          </a>
        </nav>
      </div>
    </header>
  );
}

const TONES = {
  red: "bg-rose-100 text-rose-800",
  orange: "bg-orange-100 text-orange-800",
  amber: "bg-amber-100 text-amber-800",
  green: "bg-sky-100 text-sky-800",
  blue: "bg-sky-100 text-sky-800",
  violet: "bg-violet-100 text-violet-800",
  slate: "bg-slate-100 text-slate-700",
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ tone = "slate", children, title }: { tone?: Tone; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${TONES[tone]}`}>
      {children}
    </span>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-sm text-slate-500">
        <span>
          Portfolio project by {site.author}. The sample businesses and their data are fictional.
        </span>
        <a href={site.repoUrl} className="hover:text-slate-800">
          View the code on GitHub
        </a>
      </div>
    </footer>
  );
}
