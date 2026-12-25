import type { Forecast, Item, ItemPlan, Settings } from "../types";

/** Inverse of the standard normal distribution (Acklam's approximation), for safety-stock z-scores. */
export const inDays = (n: number) => (n <= 0 ? "today" : n === 1 ? "tomorrow" : `in about ${n} days`);

export function zScore(p: number): number {
  const q = Math.min(0.9999, Math.max(0.5, p));
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425;
  if (q > 1 - plow) {
    const r = Math.sqrt(-2 * Math.log(1 - q));
    return -(((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1);
  }
  const r = q - 0.5;
  const t = r * r;
  return ((((((a[0] * t + a[1]) * t + a[2]) * t + a[3]) * t + a[4]) * t + a[5]) * r) / (((((b[0] * t + b[1]) * t + b[2]) * t + b[3]) * t + b[4]) * t + 1);
}

const sum = (xs: number[], from: number, to: number) => {
  let s = 0;
  for (let i = from; i < to; i++) s += xs[Math.min(i, xs.length - 1)] ?? 0;
  return s;
};
const r1 = (n: number) => Math.round(n * 10) / 10;
const fmt = (n: number) => (Number.isInteger(r1(n)) ? String(r1(n)) : r1(n).toFixed(1));

/**
 * The Planner agent: a periodic-review (order-up-to) policy per item. Safety stock covers the real
 * forecast error over the lead time plus the time until the next order; the order is rounded to full
 * cases and the minimum order, and capped by shelf life and storage space.
 */
export function planItem(item: Item, fc: Forecast, s: Settings): ItemPlan {
  const change = 1 + s.demandChangePct / 100;
  const daily = fc.daily.map((d) => d * change);
  const sigma = fc.sigma * change;
  const lt = item.leadTimeDays + s.leadTimeDelayDays;
  const R = Math.max(1, s.reviewDays);
  const service = item.critical ? s.criticalServiceLevel : s.serviceLevel;
  const z = zScore(service);
  const avgDaily = daily.length ? sum(daily, 0, 14) / 14 : 0;
  const position = item.onHand + item.onOrder;
  const base = { sku: item.sku, name: item.name, unit: item.unit, supplierId: item.supplierId, critical: item.critical, leadTimeDays: lt, serviceLevel: service, position };

  if (fc.methodLabel === "No history") {
    return { ...base, status: "no-data", avgDaily: 0, daysOfCover: null, stockoutInDays: null, safetyStock: 0, reorderPoint: 0, orderUpTo: 0, suggestedQty: 0, rawQty: 0, cost: 0, shelfLifeCap: null, constraints: [], why: "No usage history yet, so there's nothing to plan from. Add at least two weeks of usage.", projectedStock: [] };
  }

  const safety = z * sigma * Math.sqrt(lt + R);
  const reorderPoint = sum(daily, 0, lt) + z * sigma * Math.sqrt(Math.max(lt, 1));
  const orderUpTo = sum(daily, 0, lt + R) + safety;

  // Projected stock with no new order, including the open order arriving.
  const eta = item.onOrder > 0 ? (item.onOrderEtaDays ?? lt) : null;
  const projectedStock: number[] = [];
  let stock = item.onHand;
  let stockoutInDays: number | null = null;
  for (let day = 0; day < daily.length; day++) {
    if (eta !== null && day === eta) stock += item.onOrder;
    stock -= daily[day];
    projectedStock.push(r1(stock));
    if (stock < 0 && stockoutInDays === null) stockoutInDays = day;
  }

  const needsOrder = position - sum(daily, 0, R) <= reorderPoint;
  const rawQty = needsOrder ? Math.max(0, orderUpTo - position) : 0;
  const constraints: string[] = [];
  let qty = 0;
  let shelfLifeCap: number | null = null;
  if (rawQty > 0) {
    const pack = Math.max(1, item.casePack);
    qty = Math.max(Math.ceil(item.moq / pack) * pack, Math.ceil(rawQty / pack) * pack);
    if (qty > rawQty + 0.0001) constraints.push(qty === Math.ceil(item.moq / pack) * pack && rawQty < item.moq ? `Raised to the minimum order of ${item.moq} ${item.unit}.` : `Rounded up to ${qty / pack} full case${qty / pack > 1 ? "s" : ""} of ${pack} ${item.unit}.`);
    if (item.shelfLifeDays) {
      const atArrival = Math.max(0, position - sum(daily, 0, lt));
      shelfLifeCap = Math.max(0, sum(daily, lt, lt + item.shelfLifeDays) - atArrival);
      if (qty > shelfLifeCap) {
        const capped = Math.floor(shelfLifeCap / pack) * pack;
        if (capped >= item.moq && capped > 0) {
          constraints.push(`Cut to ${capped} ${item.unit}: more would expire before it's used (shelf life ${item.shelfLifeDays} days).`);
          qty = capped;
        } else constraints.push(`The minimum order (${qty} ${item.unit}) is more than you can use in its ${item.shelfLifeDays}-day shelf life; expect about ${fmt(qty - shelfLifeCap)} ${item.unit} of waste or ask the supplier for a smaller pack.`);
      }
    }
    if (item.maxStock !== null) {
      const room = Math.floor((item.maxStock - position) / pack) * pack;
      if (qty > room) {
        qty = Math.max(0, room);
        constraints.push(`Cut to ${qty} ${item.unit} to fit storage (max ${item.maxStock}).`);
      }
    }
  }

  const daysOfCover = avgDaily > 0 ? item.onHand / avgDaily : null;
  const lateRisk = stockoutInDays !== null && stockoutInDays < lt;
  let status: ItemPlan["status"] = "ok";
  if (lateRisk) status = "stockout-risk";
  else if (qty > 0) status = "order-now";
  else if (position - sum(daily, 0, R + 3) <= reorderPoint) status = "reorder-soon";
  else if (!item.critical && daysOfCover !== null && daysOfCover > Math.max(3 * (lt + R), 30)) status = "overstock";

  const rhythm = fc.weekdayFactors.some((f) => f > 1.2) ? ` (busiest ${["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"][fc.weekdayFactors.indexOf(Math.max(...fc.weekdayFactors))]})` : "";
  const trend = Math.abs(fc.trendPerWeekPct) >= 3 ? ` Usage is ${fc.trendPerWeekPct > 0 ? "rising" : "falling"} about ${Math.abs(fc.trendPerWeekPct)}% a week.` : "";
  const cover = daysOfCover !== null ? ` Stock on hand lasts about ${fmt(daysOfCover)} days.` : "";
  let why = `Uses about ${fmt(avgDaily)} ${item.unit} a day${rhythm}.${trend}${cover} Delivery takes ${lt} day${lt === 1 ? "" : "s"}.`;
  if (status === "stockout-risk") why += ` It will run out ${inDays(stockoutInDays ?? 0)}, before a normal delivery can arrive: order now and ask for express delivery.`;
  if (qty > 0) why += ` Order ${fmt(qty)} ${item.unit} to cover the next ${lt + R} days plus ${fmt(safety)} ${item.unit} of safety stock (${Math.round(service * 1000) / 10}% chance of not running out).`;
  else if (status === "reorder-soon") why += " No order needed today, but it will need one within a few days.";
  else if (status === "overstock") why += ` That's far more than needed: skip ordering until stock falls below ${fmt(reorderPoint)} ${item.unit}.`;
  else why += " Enough stock until the next order round.";

  return { ...base, status, avgDaily: r1(avgDaily), daysOfCover: daysOfCover === null ? null : r1(daysOfCover), stockoutInDays, safetyStock: r1(safety), reorderPoint: r1(reorderPoint), orderUpTo: r1(orderUpTo), suggestedQty: qty, rawQty: r1(rawQty), cost: Math.round(qty * item.unitCost * 100) / 100, shelfLifeCap: shelfLifeCap === null ? null : r1(shelfLifeCap), constraints, why, projectedStock };
}
