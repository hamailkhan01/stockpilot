import { describe, expect, it } from "vitest";
import { checkData } from "@/lib/agents/checker";
import { forecastSeries, impute, weekdayFactors } from "@/lib/agents/forecaster";
import { planItem, zScore } from "@/lib/agents/planner";
import { addDays, daysBetween, isIsoDate, weekday } from "@/lib/dates";
import { rng } from "@/lib/rng";
import type { Business, CleanSeries, Forecast, Item, Settings } from "@/lib/types";

const S: Settings = { horizonDays: 28, serviceLevel: 0.95, criticalServiceLevel: 0.99, reviewDays: 7, budget: null, demandChangePct: 0, leadTimeDelayDays: 0 };
const item = (o: Partial<Item> = {}): Item => ({ sku: "A", name: "Widget", unit: "pcs", category: "", supplierId: "s1", unitCost: 2, leadTimeDays: 5, moq: 0, casePack: 1, shelfLifeDays: null, onHand: 100, onOrder: 0, critical: false, maxStock: null, ...o });
const flatForecast = (perDay: number, sigma = 0, days = 60): Forecast => ({ sku: "A", method: "weekday-average", methodLabel: "test", wape: 0, tried: [], daily: Array(days).fill(perDay), sigma, weekdayFactors: Array(7).fill(1), trendPerWeekPct: 0, historyTail: [] });
const series = (values: number[], end = "2026-12-20", censored?: boolean[]): CleanSeries => ({ sku: "A", dates: values.map((_, i) => addDays(end, i - values.length + 1)), values, censored: censored ?? values.map(() => false), outliers: 0 });

describe("dates and randomness", () => {
  it("works in UTC calendar days", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysBetween("2026-02-27", "2026-03-01")).toBe(2);
    expect(weekday("2026-12-28")).toBe(0);
    expect(isIsoDate("2026-02-30")).toBe(false);
  });
  it("seeded randomness repeats", () => expect(rng(7).next()).toBe(rng(7).next()));
});

describe("data checker", () => {
  const b = (usage: Business["usage"]): Business => ({ id: "t", name: "T", industry: "other", location: "", currency: "USD", asOf: "2026-12-21", items: [item()], suppliers: [{ id: "s1", name: "S", email: "", minOrderValue: 0 }], usage, settings: S });
  it("fills missing days, adds duplicates, drops negatives and ignores unknown SKUs", () => {
    const { series: [s], issues } = checkData(b([
      { date: "2026-12-17", sku: "A", qty: 5 },
      { date: "2026-12-17", sku: "A", qty: 2 },
      { date: "2026-12-19", sku: "A", qty: -3 },
      { date: "2026-12-20", sku: "A", qty: 4 },
      { date: "2026-12-20", sku: "ZZZ", qty: 9 },
    ]));
    expect(s.dates).toEqual(["2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]);
    expect(s.values).toEqual([7, 0, 0, 4]);
    expect(issues.map((i) => i.message).join(" ")).toMatch(/negative usage.*added together|added together.*negative/s);
    expect(issues.some((i) => i.sku === "ZZZ")).toBe(true);
  });
  it("caps one-off spikes and flags stockout days", () => {
    const usage = Array.from({ length: 30 }, (_, i) => ({ date: addDays("2026-11-21", i), sku: "A", qty: i === 10 ? 200 : 10 + (i % 3), stockout: i === 20 }));
    const { series: [s], issues } = checkData(b(usage));
    expect(Math.max(...s.values)).toBeLessThan(40);
    expect(s.outliers).toBe(1);
    expect(s.censored.filter(Boolean)).toHaveLength(1);
    expect(issues.find((i) => /ran out/.test(i.message))).toBeTruthy();
  });
  it("reports an item whose supplier is missing", () => {
    const bad = { ...b([]), items: [item({ supplierId: "nope" })] };
    expect(checkData(bad).issues.find((i) => i.severity === "error")?.message).toMatch(/supplier "nope"/);
  });
});

describe("forecaster", () => {
  const weekly = (weeks: number, pattern = [10, 10, 10, 10, 14, 20, 16], end = "2026-12-20") => {
    const n = weeks * 7;
    const dates = Array.from({ length: n }, (_, i) => addDays(end, i - n + 1));
    return series(dates.map((d, i) => pattern[weekday(d)] * (1 + 0.03 * Math.sin(i))), end);
  };
  const future = Array.from({ length: 28 }, (_, i) => addDays("2026-12-21", i));
  it("learns the weekly rhythm and forecasts busy days higher", () => {
    const f = forecastSeries(weekly(12), 28, future);
    expect(["weekly-pattern", "weekday-average"]).toContain(f.method);
    const sat = future.findIndex((d) => weekday(d) === 5);
    const mon = future.findIndex((d) => weekday(d) === 0);
    expect(f.daily[sat]).toBeGreaterThan(f.daily[mon] * 1.6);
    expect(f.wape).toBeLessThan(0.08);
    expect(f.tried).toHaveLength(4);
  });
  it("forecasts zero on closed days for a weekday-only factory", () => {
    const f = forecastSeries(weekly(12, [50, 50, 50, 50, 50, 0, 0]), 28, future);
    const sun = future.findIndex((d) => weekday(d) === 6);
    expect(f.daily[sun]).toBeLessThan(1);
  });
  it("follows a rising trend", () => {
    const n = 84;
    const s = series(Array.from({ length: n }, (_, i) => 20 + i * 0.4));
    const f = forecastSeries(s, 28, future);
    expect(f.daily[27]).toBeGreaterThan(s.values.at(-1)!);
    expect(f.trendPerWeekPct).toBeGreaterThan(0);
  });
  it("handles empty and short histories", () => {
    expect(forecastSeries(series([]), 28, future).methodLabel).toBe("No history");
    const short = forecastSeries(series([5, 6, 5, 7, 6]), 28, future);
    expect(short.methodLabel).toMatch(/short history/);
    expect(short.daily[0]).toBeCloseTo(5.8, 1);
  });
  it("replaces stockout days and measures weekday factors", () => {
    const dates = Array.from({ length: 21 }, (_, i) => addDays("2026-12-01", i));
    const vals = dates.map(() => 10);
    const cens = dates.map((_, i) => i === 14);
    vals[14] = 1;
    expect(impute(vals, cens)[14]).toBe(10);
    expect(weekdayFactors(impute(vals, cens), dates).every((f) => Math.abs(f - 1) < 1e-9)).toBe(true);
  });
});

describe("planner", () => {
  it("uses standard z-scores", () => {
    expect(zScore(0.95)).toBeCloseTo(1.645, 2);
    expect(zScore(0.99)).toBeCloseTo(2.326, 2);
    expect(zScore(0.5)).toBeCloseTo(0, 5);
  });
  it("computes safety stock, reorder point and order size for steady demand", () => {
    const p = planItem(item({ onHand: 60, leadTimeDays: 5 }), flatForecast(10, 2), S);
    expect(p.safetyStock).toBeCloseTo(1.645 * 2 * Math.sqrt(12), 0);
    expect(p.reorderPoint).toBeCloseTo(50 + 1.645 * 2 * Math.sqrt(5), 0);
    expect(p.suggestedQty).toBe(Math.ceil(120 + p.safetyStock - 60));
    expect(p.status).toBe("order-now");
  });
  it("rounds to full cases and the minimum order", () => {
    expect(planItem(item({ onHand: 60, casePack: 25 }), flatForecast(10), S).suggestedQty % 25).toBe(0);
    expect(planItem(item({ onHand: 115, moq: 200, casePack: 50, reviewDays: undefined } as Partial<Item>), flatForecast(10), S).suggestedQty).toBe(200);
  });
  it("caps perishables at what can be used before they expire", () => {
    const p = planItem(item({ onHand: 10, leadTimeDays: 1, shelfLifeDays: 3, casePack: 5 }), flatForecast(10, 1), { ...S, reviewDays: 7 });
    expect(p.suggestedQty).toBeLessThanOrEqual(30);
    expect(p.constraints.join(" ")).toMatch(/expire/);
  });
  it("warns about waste when the minimum order is more than can be used", () => {
    const p = planItem(item({ onHand: 0, leadTimeDays: 1, shelfLifeDays: 2, moq: 100, casePack: 50 }), flatForecast(5), S);
    expect(p.suggestedQty).toBe(100);
    expect(p.constraints.join(" ")).toMatch(/waste/);
  });
  it("respects storage space", () => {
    const p = planItem(item({ onHand: 50, maxStock: 100, casePack: 10 }), flatForecast(10), S);
    expect(p.position + p.suggestedQty).toBeLessThanOrEqual(100);
  });
  it("flags items that run out before a delivery can arrive", () => {
    const p = planItem(item({ onHand: 15, leadTimeDays: 5 }), flatForecast(10), S);
    expect(p.status).toBe("stockout-risk");
    expect(p.stockoutInDays).toBe(1);
    expect(p.why).toMatch(/express delivery/);
  });
  it("counts an open order arriving in time", () => {
    const p = planItem(item({ onHand: 15, onOrder: 200, onOrderEtaDays: 1, leadTimeDays: 5 }), flatForecast(10), S);
    expect(p.status).not.toBe("stockout-risk");
  });
  it("spots overstock and never calls a critical item overstocked", () => {
    expect(planItem(item({ onHand: 1000 }), flatForecast(5), S).status).toBe("overstock");
    expect(planItem(item({ onHand: 1000, critical: true }), flatForecast(5), S).status).toBe("ok");
  });
  it("orders more for critical items, higher demand and late suppliers", () => {
    const base = planItem(item({ onHand: 40 }), flatForecast(10, 3), S).suggestedQty;
    expect(planItem(item({ onHand: 40, critical: true }), flatForecast(10, 3), S).suggestedQty).toBeGreaterThan(base);
    expect(planItem(item({ onHand: 40 }), flatForecast(10, 3), { ...S, demandChangePct: 20 }).suggestedQty).toBeGreaterThan(base);
    expect(planItem(item({ onHand: 40 }), flatForecast(10, 3), { ...S, leadTimeDelayDays: 3 }).suggestedQty).toBeGreaterThan(base);
  });
});
