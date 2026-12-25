"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { money } from "@/lib/format";
import type { PlanResult, Settings, Status } from "@/lib/types";
import { Badge, btnPrimary, btnSecondary, card, input } from "../ui";
import { ItemsTab } from "./ItemsTab";
import { OrdersTab } from "./OrdersTab";
import { STATUS } from "./status";

const SAMPLES = [
  { id: "saffron-table", icon: "🍽️", name: "Saffron Table", blurb: "Restaurant" },
  { id: "northfield", icon: "🏭", name: "Northfield Components", blurb: "Factory" },
  { id: "st-aurelia", icon: "🏥", name: "St. Aurelia General", blurb: "Hospital supply room" },
];
const INDUSTRY: Record<string, string> = { restaurant: "Restaurant", factory: "Factory", hospital: "Hospital", other: "Your business" };
const AGENT_ICON: Record<string, string> = { checker: "🧹", forecaster: "📈", planner: "🧮", buyer: "🛒", reviewer: "🛡️", briefer: "📝" };
type Tab = "overview" | "items" | "orders" | "data";
type Source = { sample: string } | { itemsCsv: string; usageCsv: string; name: string };

export function Workspace() {
  const [result, setResult] = useState<PlanResult | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; details?: string[] } | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [whatIf, setWhatIf] = useState<Partial<Settings>>({});
  const [files, setFiles] = useState<{ items?: string; usage?: string; itemsName?: string; usageName?: string }>({});
  const [uploadName, setUploadName] = useState("");
  const resultsRef = useRef<HTMLDivElement>(null);

  const run = useCallback(async (src: Source, settings: Partial<Settings> = {}, scroll = true) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...src, settings }) });
      const json = (await res.json()) as { data?: PlanResult; error?: { message: string; details?: unknown } };
      if (!res.ok || !json.data) {
        const details = Array.isArray(json.error?.details) ? (json.error!.details as unknown[]).map((d) => (typeof d === "string" ? d : JSON.stringify(d))) : undefined;
        setError({ message: json.error?.message ?? `Request failed (${res.status})`, details });
        return;
      }
      setResult(json.data);
      setSource(src);
      if ("sample" in src) window.history.replaceState(null, "", `/app?sample=${src.sample}`);
      if (scroll) setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (e) {
      setError({ message: e instanceof Error ? e.message : "Something went wrong." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const sample = new URLSearchParams(window.location.search).get("sample");
    if (sample) run({ sample });
    document.documentElement.dataset.ready = "1";
  }, [run]);

  const pick = (id: string) => {
    setWhatIf({});
    setTab("overview");
    run({ sample: id });
  };
  const readFile = (kind: "items" | "usage") => (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 4_000_000) return setError({ message: `${f.name} is larger than 4 MB.` });
    f.text().then((text) => setFiles((cur) => ({ ...cur, [kind]: text, [`${kind}Name`]: f.name })));
  };
  const applyWhatIf = (next: Partial<Settings>) => {
    setWhatIf(next);
    if (source) run(source, next, false);
  };

  const r = result;
  const counts = r ? (Object.keys(STATUS) as Status[]).map((s) => ({ s, n: r.plans.filter((p) => p.status === s).length })).filter((x) => x.n > 0) : [];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <section className={`${card} p-5`}>
        <h1 className="text-xl font-bold text-slate-900">Plan your stock and orders</h1>
        <p className="mt-1 text-sm text-slate-600">Pick a sample business or upload your own items and usage history. Nothing is sent to suppliers.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {SAMPLES.map((s) => (
            <button key={s.id} type="button" disabled={loading} onClick={() => pick(s.id)} data-sample={s.id} className={`rounded-xl border p-4 text-left transition hover:border-sky-500 disabled:opacity-50 ${r?.business.id === s.id ? "border-sky-600 bg-sky-50" : "border-slate-200 bg-white"}`}>
              <span className="text-2xl" aria-hidden="true">
                {s.icon}
              </span>
              <div className="mt-1 font-semibold text-slate-900">{s.name}</div>
              <div className="text-xs text-slate-500">{s.blurb} · sample</div>
            </button>
          ))}
        </div>
        <details id="upload" className="mt-4 rounded-lg bg-slate-50 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-slate-800">Upload your own data (2 CSV files)</summary>
          <p className="mt-2 text-xs text-slate-600">
            An items file (stock, supplier, cost, lead time, case pack…) and a daily usage file (date, sku, qty). Download the templates to see the columns:{" "}
            <a className="font-semibold text-sky-700 underline" href="/api/v1/templates/items.csv">
              items.csv
            </a>{" "}
            ·{" "}
            <a className="font-semibold text-sky-700 underline" href="/api/v1/templates/usage.csv">
              usage.csv
            </a>
            . Files are processed for this plan only and not stored.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="text-xs font-medium text-slate-600">
              Business name
              <input className={`${input} mt-1`} value={uploadName} onChange={(e) => setUploadName(e.target.value)} placeholder="My business" />
            </label>
            <label className="text-xs font-medium text-slate-600">
              Items CSV {files.itemsName && <span className="text-emerald-700">✓ {files.itemsName}</span>}
              <input className="mt-1 block w-full text-sm" type="file" accept=".csv,text/csv" onChange={readFile("items")} aria-label="Items CSV" />
            </label>
            <label className="text-xs font-medium text-slate-600">
              Usage CSV {files.usageName && <span className="text-emerald-700">✓ {files.usageName}</span>}
              <input className="mt-1 block w-full text-sm" type="file" accept=".csv,text/csv" onChange={readFile("usage")} aria-label="Usage CSV" />
            </label>
          </div>
          <button type="button" className={`${btnPrimary} mt-3`} disabled={loading || !files.items || !files.usage} onClick={() => run({ itemsCsv: files.items!, usageCsv: files.usage!, name: uploadName || "My business" })}>
            Plan my stock
          </button>
        </details>
      </section>

      {loading && !r && (
        <p className="sp-pulse mt-6 text-sm font-semibold text-slate-700" aria-live="polite">
          Checking data, forecasting and planning orders…
        </p>
      )}

      {error && !loading && (
        <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert" data-testid="plan-error">
          <strong>Couldn&apos;t make a plan.</strong> {error.message}
          {error.details && error.details.length > 1 && (
            <ul className="mt-2 list-disc pl-5">
              {error.details.slice(0, 10).map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {r && (
        <div ref={resultsRef} className={`mt-6 scroll-mt-4 ${loading ? "opacity-60" : ""}`} data-testid="results">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-bold text-slate-900">{r.business.name}</h2>
            <Badge tone="blue">{INDUSTRY[r.business.industry]}</Badge>
            {r.business.id !== "upload" && <Badge>Sample (fictional)</Badge>}
            <span className="text-sm text-slate-500">
              Plan for {r.business.asOf} · {r.business.itemCount} items · {r.business.days} days of history
            </span>
          </div>
          <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm leading-relaxed text-sky-950" data-testid="briefing">
            <span className="mr-2 font-semibold">{r.briefing.mode === "ai" ? "AI briefing:" : "Briefing:"}</span>
            {r.briefing.text}
          </div>

          <section className={`${card} mt-4 p-4`} aria-label="What if">
            <div className="flex flex-wrap items-end gap-4 text-sm">
              <label className="text-xs font-medium text-slate-600">
                Demand change: <strong>{(whatIf.demandChangePct ?? 0) > 0 ? "+" : ""}{whatIf.demandChangePct ?? 0}%</strong>
                <input type="range" min={-30} max={50} step={5} value={whatIf.demandChangePct ?? 0} onChange={(e) => applyWhatIf({ ...whatIf, demandChangePct: Number(e.target.value) })} className="mt-1 block w-48" aria-label="Demand change percent" />
              </label>
              <label className="text-xs font-medium text-slate-600">
                Supplier delay: <strong>{whatIf.leadTimeDelayDays ?? 0} days</strong>
                <input type="range" min={0} max={14} step={1} value={whatIf.leadTimeDelayDays ?? 0} onChange={(e) => applyWhatIf({ ...whatIf, leadTimeDelayDays: Number(e.target.value) })} className="mt-1 block w-40" aria-label="Supplier delay days" />
              </label>
              <label className="text-xs font-medium text-slate-600">
                Target (no stockout)
                <select className={`${input} mt-1 w-32`} value={whatIf.serviceLevel ?? r.settings.serviceLevel} onChange={(e) => applyWhatIf({ ...whatIf, serviceLevel: Number(e.target.value) })} aria-label="Service level">
                  {[0.9, 0.95, 0.97, 0.98, 0.99].map((v) => (
                    <option key={v} value={v}>
                      {v * 100}%
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600">
                Budget this round
                <input className={`${input} mt-1 w-32`} type="number" min={0} placeholder="No cap" defaultValue={r.settings.budget ?? ""} key={`${r.business.id}-${r.settings.budget}`} onBlur={(e) => applyWhatIf({ ...whatIf, budget: e.target.value === "" ? null : Number(e.target.value) })} aria-label="Budget" />
              </label>
              {Object.keys(whatIf).length > 0 && (
                <button type="button" className={btnSecondary} onClick={() => applyWhatIf({})}>
                  Reset
                </button>
              )}
            </div>
          </section>

          <div className="mt-5 flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
            {(
              [
                ["overview", "Overview"],
                ["items", `Items (${r.plans.length})`],
                ["orders", `Purchase orders (${r.orders.length})`],
                ["data", `Data checks (${r.issues.length})`],
              ] as [Tab, string][]
            ).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`shrink-0 border-b-2 px-3 py-2 text-sm font-semibold ${tab === id ? "border-sky-700 text-sky-800" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
                {label}
              </button>
            ))}
          </div>

          <div className="mt-6" role="tabpanel">
            {tab === "overview" && (
              <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    {counts.map(({ s, n }) => (
                      <button key={s} type="button" onClick={() => setTab("items")} className={`${card} p-4 text-left hover:border-sky-400`} data-status={s}>
                        <div className="text-3xl font-bold text-slate-900">{n}</div>
                        <Badge tone={STATUS[s].tone}>{STATUS[s].label}</Badge>
                      </button>
                    ))}
                  </div>
                  <div className={`${card} p-4`}>
                    <div className="text-sm font-semibold text-slate-900">Spend this round</div>
                    <div className="mt-1 text-3xl font-bold tabular-nums text-slate-900">{money(r.budget.planned, r.business.currency)}</div>
                    <div className="text-xs text-slate-500">
                      {r.budget.cap !== null ? `Budget ${money(r.budget.cap, r.business.currency)}` : "No budget cap"}
                      {r.budget.deferred > 0 && ` · ${money(r.budget.deferred, r.business.currency)} held back`}
                    </div>
                    {r.budget.cap !== null && (
                      <div className="mt-2 h-2 rounded-full bg-slate-100">
                        <div className={`h-2 rounded-full ${r.budget.planned > r.budget.cap ? "bg-rose-500" : "bg-sky-600"}`} style={{ width: `${Math.min(100, (r.budget.planned / Math.max(1, r.budget.cap)) * 100)}%` }} />
                      </div>
                    )}
                  </div>
                </div>
                <section className={`${card} p-5`} data-testid="agent-trace">
                  <h3 className="font-semibold text-slate-900">What the agents did</h3>
                  <ol className="mt-4 space-y-4">
                    {r.steps.map((s) => (
                      <li key={s.agent} className="flex gap-3">
                        <span className="text-xl" aria-hidden="true">
                          {AGENT_ICON[s.agent]}
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900">{s.label}</span>
                            <Badge tone={s.mode === "ai" ? "violet" : "slate"}>{s.mode === "ai" ? "AI" : "rules"}</Badge>
                            <span className="text-xs text-slate-400">{s.ms} ms</span>
                          </div>
                          <p className="text-sm text-slate-600">{s.detail}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
              </div>
            )}
            {tab === "items" && <ItemsTab r={r} />}
            {tab === "orders" && <OrdersTab r={r} />}
            {tab === "data" && (
              <ul className="space-y-2" data-testid="issues">
                {r.issues.map((i, k) => (
                  <li key={k} className={`${card} flex gap-3 p-4 text-sm`}>
                    <Badge tone={i.severity === "error" ? "red" : i.severity === "warning" ? "amber" : "slate"}>{i.severity}</Badge>
                    <span className="text-slate-700">{i.message}</span>
                  </li>
                ))}
                {!r.issues.length && <li className={`${card} p-4 text-sm text-slate-600`}>No problems found in the data.</li>}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
