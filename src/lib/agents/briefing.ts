import type { ItemPlan, PurchaseOrder } from "../types";
import { inDays } from "./planner";

export type Env = Record<string, string | undefined>;
export type Mode = "anthropic" | "openai" | "rules";

export function aiMode(env: Env): Mode {
  if (env.AI_PROVIDER === "openai" && env.OPENAI_API_KEY) return "openai";
  if (env.ANTHROPIC_API_KEY) return "anthropic";
  if (env.OPENAI_API_KEY) return "openai";
  return "rules";
}

const money = (n: number, c = "USD") => new Intl.NumberFormat("en-US", { style: "currency", currency: c, maximumFractionDigits: 0 }).format(n);

/** Plain-English summary for the manager, built only from the plan's own numbers. */
export function briefingRules(name: string, plans: ItemPlan[], orders: PurchaseOrder[], currency: string, budget: { cap: number | null; planned: number; deferred: number }): string {
  const risk = plans.filter((p) => p.status === "stockout-risk");
  const soon = plans.filter((p) => p.status === "reorder-soon");
  const over = plans.filter((p) => p.status === "overstock");
  const parts: string[] = [];
  if (risk.length) parts.push(`Urgent: ${risk.map((p) => `${p.name} runs out ${inDays(p.stockoutInDays ?? 0)}`).join("; ")}, before a normal delivery can arrive. Ask for express delivery.`);
  const sending = orders.filter((o) => o.lines.some((l) => !l.deferred));
  const items = sending.reduce((a, o) => a + o.lines.filter((l) => !l.deferred).length, 0);
  if (sending.length) parts.push(`${sending.length} purchase order${sending.length > 1 ? "s" : ""} ready for ${items} item${items === 1 ? "" : "s"}, ${money(budget.planned, currency)} in total.`);
  else parts.push("Nothing needs ordering today.");
  if (budget.deferred > 0) parts.push(`${money(budget.deferred, currency)} of non-critical orders were held back to stay within the ${money(budget.cap ?? 0, currency)} budget.`);
  if (soon.length) parts.push(`Coming up: ${soon.map((p) => p.name).join(", ")} will need ordering within a few days.`);
  if (over.length) parts.push(`Overstocked: ${over.map((p) => `${p.name} (${p.daysOfCover} days of stock)`).join(", ")}. Skip these until stock comes down.`);
  return `${name}: ${parts.join(" ")}`;
}

/** Every number in an AI briefing must already be in the plan, so the model can't invent quantities or money. */
export function numbersGrounded(text: string, allowed: Set<string>): boolean {
  const nums = text.replace(/,(?=\d{3})/g, "").match(/\d+(?:\.\d+)?/g) ?? [];
  return nums.every((n) => allowed.has(String(Number(n))));
}

export function allowedNumbers(plans: ItemPlan[], orders: PurchaseOrder[], budget: { cap: number | null; planned: number; deferred: number }): Set<string> {
  const vals: number[] = [budget.planned, budget.deferred, budget.cap ?? 0, orders.length, plans.length];
  for (const p of plans) vals.push(p.avgDaily, p.daysOfCover ?? 0, p.stockoutInDays ?? 0, p.suggestedQty, p.leadTimeDays, p.safetyStock, p.reorderPoint, p.cost, Math.round(p.serviceLevel * 1000) / 10);
  for (const o of orders) vals.push(o.total, ...o.lines.map((l) => l.qty), ...o.lines.map((l) => l.total));
  const out = new Set<string>();
  for (const v of vals) for (const x of [v, Math.round(v), Math.round(v * 10) / 10]) out.add(String(x));
  for (let i = 0; i <= 31; i++) out.add(String(i));
  return out;
}

export async function briefingAI(rulesText: string, plans: ItemPlan[], orders: PurchaseOrder[], budget: { cap: number | null; planned: number; deferred: number }, env: Env, f: typeof fetch = fetch): Promise<string | null> {
  const mode = aiMode(env);
  if (mode === "rules") return null;
  const facts = JSON.stringify({ plans: plans.map((p) => ({ item: p.name, status: p.status, perDay: p.avgDaily, daysOfStock: p.daysOfCover, runsOutInDays: p.stockoutInDays, order: p.suggestedQty, unit: p.unit, cost: p.cost })), orders: orders.map((o) => ({ supplier: o.supplier.name, total: o.total })), budget });
  const system = "You write a short morning briefing (max 90 words) for a busy operations manager about stock and orders. Use only the facts given; copy numbers exactly; never invent quantities, prices or dates. Plain sentences, most urgent first. Reply with JSON {\"briefing\": string}.";
  try {
    const res =
      mode === "anthropic"
        ? await f("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" }, body: JSON.stringify({ model: env.ANTHROPIC_MODEL || "claude-haiku-5-5", max_tokens: 400, system, messages: [{ role: "user", content: facts }] }), signal: AbortSignal.timeout(20_000) })
        : await f("https://api.openai.com/v1/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${env.OPENAI_API_KEY}` }, body: JSON.stringify({ model: env.OPENAI_MODEL || "gpt-4o-mini", response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: facts }] }), signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    const d = (await res.json()) as { content?: { type: string; text?: string }[]; choices?: { message?: { content?: string } }[] };
    const raw = mode === "anthropic" ? d.content?.find((b) => b.type === "text")?.text ?? "" : d.choices?.[0]?.message?.content ?? "";
    const text = String(JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)).briefing ?? "").trim();
    if (text.length < 20 || text.length > 900 || !numbersGrounded(text, allowedNumbers(plans, orders, budget))) return null;
    void rulesText;
    return text;
  } catch {
    return null;
  }
}
