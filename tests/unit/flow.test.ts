import { beforeEach, describe, expect, it } from "vitest";
import { GET as health } from "@/app/api/v1/health/route";
import { GET as openapi } from "@/app/api/v1/openapi.json/route";
import { POST as plan } from "@/app/api/v1/plan/route";
import { GET as template } from "@/app/api/v1/templates/[file]/route";
import { allowedNumbers, briefingAI, numbersGrounded } from "@/lib/agents/briefing";
import { runPlan } from "@/lib/agents/orchestrator";
import { buildOrders } from "@/lib/agents/purchasing";
import { resetRateLimits } from "@/lib/api";
import { businessFromCsv, CsvError, ITEMS_TEMPLATE, parseCsv, USAGE_TEMPLATE } from "@/lib/csv";
import { sampleBusiness } from "@/lib/samples";
import type { PlanResult } from "@/lib/types";

const AS_OF = "2026-12-26";
const run = (id: string, settings = {}) => {
  const b = sampleBusiness(id, AS_OF)!;
  b.settings = { ...b.settings, ...settings };
  return runPlan(b, { env: {} });
};
const status = (r: PlanResult, sku: string) => r.plans.find((p) => p.sku === sku)?.status;

describe("sample businesses", () => {
  it("are generated the same way every time", () => {
    expect(JSON.stringify(sampleBusiness("northfield", AS_OF))).toBe(JSON.stringify(sampleBusiness("northfield", AS_OF)));
    expect(sampleBusiness("nope")).toBeNull();
  });
  it("restaurant: urgent tomatoes and paneer, overstocked onions, a stockout and a spike in the data", async () => {
    const r = await run("saffron-table");
    expect(status(r, "TOM-FRESH")).toBe("stockout-risk");
    expect(status(r, "PANEER")).toBe("stockout-risk");
    expect(status(r, "ONION-RED")).toBe("overstock");
    expect(r.issues.some((i) => i.sku === "TOM-FRESH" && /ran out/.test(i.message))).toBe(true);
    expect(r.issues.some((i) => i.sku === "CHK-THIGH" && /capped/.test(i.message))).toBe(true);
    expect(r.plans.find((p) => p.sku === "CORIANDER")?.constraints.join(" ")).toMatch(/expire/);
    expect(r.briefing.text).toMatch(/Urgent: Tomatoes runs out today/);
  });
  it("factory: funds critical steel and bearings first and holds back the rest within budget", async () => {
    const r = await run("northfield");
    expect(status(r, "BRG-6204")).toBe("stockout-risk");
    expect(status(r, "BOX-SHIP-L")).toBe("overstock");
    const lines = r.orders.flatMap((o) => o.lines);
    expect(lines.find((l) => l.sku === "STL-SHEET-16")?.deferred).toBe(false);
    expect(lines.find((l) => l.sku === "BRG-6204")?.deferred).toBe(false);
    expect(lines.filter((l) => l.deferred).every((l) => !l.critical)).toBe(true);
    expect(r.budget.deferred).toBeGreaterThan(0);
    expect(r.briefing.text).toMatch(/held back to stay within the \$12,000 budget/);
  });
  it("hospital: critical items get higher safety targets", async () => {
    const r = await run("st-aurelia");
    const gloves = r.plans.find((p) => p.sku === "GLV-NIT-M")!;
    const masks = r.plans.find((p) => p.sku === "MSK-SURG")!;
    expect(gloves.serviceLevel).toBe(0.995);
    expect(masks.serviceLevel).toBe(0.97);
    expect(r.orders.every((o) => o.approvedByReviewer)).toBe(true);
  });
  it("what-if: higher demand and a late supplier mean bigger orders", async () => {
    const base = await run("st-aurelia");
    const busy = await run("st-aurelia", { demandChangePct: 30, leadTimeDelayDays: 3 });
    expect(busy.budget.planned).toBeGreaterThan(base.budget.planned);
  });
  it("the planted problems show up on any day of the week (the demo plans from today's date)", async () => {
    const { addDays } = await import("@/lib/dates");
    for (let d = 0; d < 14; d++) {
      const day = addDays("2027-01-04", d);
      const f = await runPlan(sampleBusiness("northfield", day)!, { env: {} });
      expect(f.budget.deferred).toBeGreaterThan(0);
      expect(status(f, "BRG-6204")).toBe("stockout-risk");
      const s = await runPlan(sampleBusiness("saffron-table", day)!, { env: {} });
      expect([status(s, "TOM-FRESH"), status(s, "PANEER"), status(s, "ONION-RED")]).toEqual(["stockout-risk", "stockout-risk", "overstock"]);
      const h = await runPlan(sampleBusiness("st-aurelia", day)!, { env: {} });
      expect(status(h, "MSK-SURG")).toBe("stockout-risk");
    }
  });
  it("forecasts are accurate on the samples (average error under 20%)", async () => {
    for (const id of ["saffron-table", "northfield", "st-aurelia"]) {
      const r = await run(id);
      const w = r.forecasts.map((f) => f.wape ?? 0);
      expect(w.reduce((a, b) => a + b, 0) / w.length).toBeLessThan(0.2);
    }
  });
});

describe("purchase orders", () => {
  it("drafts one email per supplier with every line and the PO number", async () => {
    const r = await run("saffron-table");
    const dairy = r.orders.find((o) => o.supplier.id === "dairylane")!;
    expect(dairy.email.body).toContain("Paneer (PANEER)");
    expect(dairy.email.body).toContain(dairy.id);
    expect(dairy.email.body).toContain("Priya Raman");
  });
  it("fails the supplier minimum-order check when an order is too small", () => {
    const b = sampleBusiness("saffron-table", AS_OF)!;
    b.suppliers = b.suppliers.map((s) => ({ ...s, minOrderValue: 100_000 }));
    const plans = [{ sku: "PANEER", name: "Paneer", unit: "kg", supplierId: "dairylane", critical: false, status: "order-now", avgDaily: 4, daysOfCover: 1, stockoutInDays: 1, leadTimeDays: 2, safetyStock: 2, reorderPoint: 10, orderUpTo: 20, position: 3, suggestedQty: 10, rawQty: 9, cost: 90, serviceLevel: 0.95, shelfLifeCap: null, constraints: [], why: "", projectedStock: [] }] as Parameters<typeof buildOrders>[1];
    const { orders } = buildOrders(b, plans);
    expect(orders[0].checks.find((c) => c.id === "min-order")?.ok).toBe(false);
    expect(orders[0].approvedByReviewer).toBe(false);
  });
});

describe("briefing guard", () => {
  it("accepts an AI briefing only when every number is in the plan", async () => {
    const r = await run("st-aurelia");
    const allowed = allowedNumbers(r.plans, r.orders, r.budget);
    const masks = r.plans.find((p) => p.sku === "MSK-SURG")!;
    expect(numbersGrounded(`Order ${masks.suggestedQty} boxes of masks today.`, allowed)).toBe(true);
    expect(numbersGrounded("Order 98765 boxes of masks today.", allowed)).toBe(false);
    const fake = (text: string) => (async () => new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify({ briefing: text }) }] }), { headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
    expect(await briefingAI("", r.plans, r.orders, r.budget, { ANTHROPIC_API_KEY: "k" }, fake(`Masks are urgent: order ${masks.suggestedQty} boxes today.`))).toMatch(/Masks are urgent/);
    expect(await briefingAI("", r.plans, r.orders, r.budget, { ANTHROPIC_API_KEY: "k" }, fake("Order 98765 boxes of masks today."))).toBeNull();
  });
  it("falls back to the rule-based briefing when the AI fails", async () => {
    const b = sampleBusiness("st-aurelia", AS_OF)!;
    const broken = (async () => new Response("oops", { status: 500 })) as unknown as typeof fetch;
    const r = await runPlan(b, { env: { ANTHROPIC_API_KEY: "k" }, fetch: broken });
    expect(r.briefing.mode).toBe("rules");
    expect(r.steps.at(-1)?.mode).toBe("rules");
  });
});

describe("CSV upload", () => {
  it("parses quoted fields, commas and newlines", () => {
    expect(parseCsv('a,b\n"x, y","say ""hi"""\r\n"multi\nline",2\n')).toEqual([["a", "b"], ["x, y", 'say "hi"'], ["multi\nline", "2"]]);
  });
  it("builds a business from the templates and plans it", async () => {
    const b = businessFromCsv(ITEMS_TEMPLATE, USAGE_TEMPLATE, "Corner Bakery");
    expect(b.items.map((i) => i.sku)).toEqual(["FLOUR-25", "EGGS-30"]);
    expect(b.items[1]).toMatchObject({ critical: true, shelfLifeDays: 21, casePack: 5 });
    expect(b.suppliers.map((s) => s.name)).toEqual(["Mill & Co", "Farm Fresh"]);
    expect(b.asOf).toBe("2026-12-03");
    const r = await runPlan(b, { env: {} });
    expect(r.plans).toHaveLength(2);
    expect(r.issues.some((i) => /only 2 days of history/.test(i.message))).toBe(true);
  });
  it("lists problems with line numbers", () => {
    const items = "sku,name,unit,supplier,unit_cost,lead_time_days,on_hand\nA,Apple,kg,Farm,abc,2,10\nA,Again,kg,Farm,1,2,10\n";
    try {
      businessFromCsv(items, "date,sku,qty\n12/01/2026,A,3\n");
      throw new Error("should fail");
    } catch (e) {
      expect(e).toBeInstanceOf(CsvError);
      const p = (e as CsvError).problems.join(" | ");
      expect(p).toMatch(/Line 2: unit_cost must be a number/);
      expect(p).toMatch(/Line 3: sku "A" appears twice/);
      expect(p).toMatch(/Line 2 of the usage file: date must look like 2026-12-01/);
    }
  });
  it("explains missing columns", () => {
    expect(() => businessFromCsv("sku,name\nA,B\n", USAGE_TEMPLATE)).toThrow(/missing columns: unit, supplier, unit_cost, lead_time_days, on_hand/);
  });
});

describe("API", () => {
  beforeEach(() => resetRateLimits());
  const req = (body: unknown, ip = "203.0.113.9") => new Request("http://localhost/api/v1/plan", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) });
  it("plans a sample with what-if settings", async () => {
    const res = await plan(req({ sample: "northfield", asOf: AS_OF, settings: { budget: null } }));
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data.budget.cap).toBeNull();
    expect(data.budget.deferred).toBe(0);
    expect(data.steps.map((s: { agent: string }) => s.agent)).toEqual(["checker", "forecaster", "planner", "buyer", "reviewer", "briefer"]);
  });
  it("plans uploaded CSVs and reports CSV problems", async () => {
    expect((await plan(req({ itemsCsv: ITEMS_TEMPLATE, usageCsv: USAGE_TEMPLATE, name: "Bakery" }))).status).toBe(200);
    const bad = await plan(req({ itemsCsv: "sku\nA\n", usageCsv: USAGE_TEMPLATE }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe("invalid_csv");
  });
  it("validates the body", async () => {
    expect((await plan(req({}))).status).toBe(400);
    expect((await plan(req({ sample: "northfield", itemsCsv: "x", usageCsv: "y" }))).status).toBe(400);
    expect((await plan(req({ sample: "nope" }))).status).toBe(400);
    expect((await plan(req({ sample: "northfield", settings: { serviceLevel: 2 } }))).status).toBe(400);
  });
  it("rate-limits per IP", async () => {
    for (let i = 0; i < 30; i++) await plan(req({ sample: "st-aurelia" }, "198.51.100.1"));
    const res = await plan(req({ sample: "st-aurelia" }, "198.51.100.1"));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
  });
  it("serves templates, health and the OpenAPI document", async () => {
    const t = await template(new Request("http://localhost/api/v1/templates/items.csv"), { params: Promise.resolve({ file: "items.csv" }) });
    expect(t.headers.get("content-disposition")).toContain("items.csv");
    expect((await template(new Request("http://x"), { params: Promise.resolve({ file: "x.csv" }) })).status).toBe(404);
    expect((await (await health(new Request("http://x"))).json()).data.status).toBe("ok");
    expect((await openapi(new Request("https://sp.example/api/v1/openapi.json")).json()).info.title).toBe("StockPilot API");
  });
});
