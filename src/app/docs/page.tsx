import type { Metadata } from "next";
import { card, Footer, Nav } from "@/components/ui";
import { ITEM_COLUMNS, USAGE_COLUMNS } from "@/lib/csv";

export const metadata: Metadata = { title: "API docs | StockPilot" };
const code = "block overflow-x-auto rounded-lg bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-100";

export default function Docs() {
  return (
    <>
      <Nav />
      <main className="mx-auto max-w-4xl space-y-8 px-4 py-10">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">API docs</h1>
          <p className="mt-2 text-slate-600">
            The planner is a JSON API. No key is needed; requests are rate-limited per IP. Full schema: <a className="font-semibold text-sky-800 underline" href="/api/v1/openapi.json">/api/v1/openapi.json</a> (OpenAPI 3.1).
          </p>
        </div>
        <section className={`${card} p-6`}>
          <h2 className="text-lg font-semibold text-slate-900">POST /api/v1/plan</h2>
          <p className="mt-1 text-sm text-slate-600">Plan a sample business, or send your own two CSV files as strings. Optional what-if settings change every forecast and order.</p>
          <pre className={`${code} mt-3`}>{`curl -X POST https://YOUR-DEPLOYMENT/api/v1/plan \\
  -H "content-type: application/json" \\
  -d '{"sample": "st-aurelia", "settings": {"demandChangePct": 20, "leadTimeDelayDays": 2}}'`}</pre>
          <pre className={`${code} mt-3`}>{`{
  "data": {
    "briefing": { "text": "St. Aurelia General Hospital: Urgent: Surgical masks ... runs out in about 2 days ...", "mode": "rules" },
    "plans": [ { "sku": "MSK-SURG", "status": "stockout-risk", "avgDaily": 91.5, "daysOfCover": 2.3,
                 "safetyStock": 93, "reorderPoint": 287, "suggestedQty": 420, "why": "Uses about 91.5 box a day ..." } ],
    "forecasts": [ { "sku": "MSK-SURG", "methodLabel": "Weekly pattern + trend", "wape": 0.19, "daily": [ ... ] } ],
    "orders": [ { "id": "PO-20261226-01", "supplier": { "name": "MedSupply Direct" }, "total": 6675,
                  "checks": [ { "id": "min-order", "ok": true } ], "email": { "subject": "...", "body": "..." } } ],
    "issues": [ { "severity": "warning", "message": "Tomatoes: ran out on 4 days ..." } ],
    "steps": [ { "agent": "forecaster", "detail": "Tested 4 methods per item ..." } ]
  }
}`}</pre>
        </section>
        <section className={`${card} p-6`}>
          <h2 className="text-lg font-semibold text-slate-900">CSV formats</h2>
          <p className="mt-1 text-sm text-slate-600">
            Templates: <a className="text-sky-700 underline" href="/api/v1/templates/items.csv">items.csv</a> and <a className="text-sky-700 underline" href="/api/v1/templates/usage.csv">usage.csv</a>. Errors come back with line numbers.
          </p>
          <p className="mt-3 text-sm"><span className="font-semibold">Items:</span> <code className="text-xs">{ITEM_COLUMNS.join(", ")}</code></p>
          <p className="mt-1 text-sm"><span className="font-semibold">Usage:</span> <code className="text-xs">{USAGE_COLUMNS.join(", ")}</code> (stockout = yes on days the item ran out)</p>
        </section>
        <section className={`${card} p-6`}>
          <h2 className="text-lg font-semibold text-slate-900">Other endpoints</h2>
          <ul className="mt-2 space-y-1 text-sm text-slate-700">
            <li><code>GET /api/v1/samples</code>: the sample businesses</li>
            <li><code>GET /api/v1/health</code>: status and whether the AI briefing is on</li>
            <li><code>GET /api/v1/openapi.json</code>: OpenAPI 3.1 schema</li>
          </ul>
          <p className="mt-3 text-sm text-slate-600">Optional server setting: <code>ANTHROPIC_API_KEY</code> or <code>OPENAI_API_KEY</code> turns on the AI briefing (every number is checked against the plan; otherwise the rule-based briefing is used).</p>
        </section>
      </main>
      <Footer />
    </>
  );
}
