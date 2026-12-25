import { addDays } from "../dates";
import type { AgentStep, Business, PlanResult } from "../types";
import { aiMode, briefingAI, briefingRules, type Env } from "./briefing";
import { checkData } from "./checker";
import { forecastSeries } from "./forecaster";
import { planItem } from "./planner";
import { buildOrders } from "./purchasing";

/**
 * Runs the agent team on one business: Data checker -> Forecaster -> Planner -> Buyer -> Reviewer ->
 * Briefer. Purchase orders are drafts: nothing is sent to a supplier without the manager's approval.
 */
export async function runPlan(b: Business, deps: { env?: Env; fetch?: typeof fetch; now?: () => number } = {}): Promise<PlanResult> {
  const env = deps.env ?? process.env;
  const now = deps.now ?? (() => performance.now());
  const steps: AgentStep[] = [];
  const time = <T>(fn: () => T): [T, number] => {
    const t = now();
    const out = fn();
    return [out, Math.max(1, Math.round(now() - t))];
  };

  const [{ series, issues }, checkMs] = time(() => checkData(b));
  steps.push({ agent: "checker", label: "Checked the data", detail: `${b.usage.length.toLocaleString("en-US")} usage rows for ${b.items.length} items. ${issues.filter((i) => i.severity !== "info").length} warnings, ${issues.filter((i) => i.severity === "info").length} notes.`, ms: checkMs, mode: "rules" });

  const horizon = Math.max(14, Math.min(90, b.settings.horizonDays));
  const future = Array.from({ length: horizon }, (_, k) => addDays(b.asOf, k));
  const [forecasts, fcMs] = time(() => series.map((s) => forecastSeries(s, horizon, future)));
  const scored = forecasts.filter((f) => f.wape !== null);
  const avgWape = scored.length ? scored.reduce((a, f) => a + f.wape!, 0) / scored.length : null;
  steps.push({ agent: "forecaster", label: "Forecast usage", detail: `Tested 4 methods per item on the last 14 days and kept the best.${avgWape !== null ? ` Average error ${Math.round(avgWape * 100)}%.` : ""}`, ms: fcMs, mode: "rules" });

  const [plans, planMs] = time(() => b.items.map((item, i) => planItem(item, forecasts[i], b.settings)));
  steps.push({ agent: "planner", label: "Planned stock levels", detail: `${plans.filter((p) => p.status === "stockout-risk").length} urgent, ${plans.filter((p) => p.status === "order-now").length} to order now, ${plans.filter((p) => p.status === "reorder-soon").length} soon, ${plans.filter((p) => p.status === "overstock").length} overstocked.`, ms: planMs, mode: "rules" });

  const [{ orders, planned, deferred }, buyMs] = time(() => buildOrders(b, plans));
  steps.push({ agent: "buyer", label: "Drafted purchase orders", detail: orders.length ? `${orders.length} order${orders.length > 1 ? "s" : ""} grouped by supplier.${deferred > 0 ? " Some non-critical lines held back to stay within budget." : ""}` : "Nothing to order today.", ms: buyMs, mode: "rules" });
  if (orders.length) {
    const ok = orders.filter((o) => o.approvedByReviewer).length;
    steps.push({ agent: "reviewer", label: "Checked every order", detail: `${ok} of ${orders.length} pass every check (case packs, minimum orders, shelf life, storage, budget). Nothing is sent without your approval.`, ms: 1, mode: "rules" });
  }

  const budget = { cap: b.settings.budget, planned, deferred };
  const rules = briefingRules(b.name, plans, orders, b.currency, budget);
  const t = now();
  const ai = aiMode(env) === "rules" ? null : await briefingAI(rules, plans, orders, budget, env, deps.fetch);
  steps.push({ agent: "briefer", label: "Wrote the briefing", detail: ai ? "AI summary, checked so every number matches the plan." : "Summary written from the plan's numbers.", ms: Math.max(1, Math.round(now() - t)), mode: ai ? "ai" : "rules" });

  const days = series.reduce((a, s) => Math.max(a, s.dates.length), 0);
  return {
    business: { id: b.id, name: b.name, industry: b.industry, location: b.location, currency: b.currency, asOf: b.asOf, itemCount: b.items.length, supplierCount: b.suppliers.length, days },
    settings: b.settings,
    issues,
    forecasts,
    plans,
    orders,
    budget,
    briefing: { text: ai ?? rules, mode: ai ? "ai" : "rules" },
    steps,
  };
}
