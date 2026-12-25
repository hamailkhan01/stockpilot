import { addDays, daysBetween } from "../dates";
import type { Business, CleanSeries, DataIssue } from "../types";

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * The Data checker agent: turns raw usage rows into one clean daily series per item and reports
 * everything it changed. Missing days become zero usage, duplicate rows are added up, negative rows
 * are dropped, one-off spikes are capped so a catering order doesn't inflate every forecast, and
 * stockout days are excluded from fitting because the recorded usage understates real demand.
 */
export function checkData(b: Business): { series: CleanSeries[]; issues: DataIssue[] } {
  const issues: DataIssue[] = [];
  const known = new Set(b.items.map((i) => i.sku));
  const suppliers = new Set(b.suppliers.map((s) => s.id));
  for (const i of b.items) {
    if (!suppliers.has(i.supplierId)) issues.push({ severity: "error", sku: i.sku, message: `${i.name}: supplier "${i.supplierId}" isn't in the supplier list, so it can't be ordered.` });
    if (i.casePack > 1 && i.moq % i.casePack !== 0) issues.push({ severity: "info", sku: i.sku, message: `${i.name}: minimum order ${i.moq} isn't a whole number of cases of ${i.casePack}; orders are rounded up to full cases.` });
  }
  const unknown = new Set(b.usage.filter((u) => !known.has(u.sku)).map((u) => u.sku));
  for (const sku of unknown) issues.push({ severity: "warning", sku, message: `Usage rows for "${sku}" were ignored: there's no item with that SKU.` });

  const end = addDays(b.asOf, -1);
  const series: CleanSeries[] = [];
  for (const item of b.items) {
    const rows = b.usage.filter((u) => u.sku === item.sku);
    const negative = rows.filter((u) => u.qty < 0).length;
    if (negative) issues.push({ severity: "warning", sku: item.sku, message: `${item.name}: ${negative} row${negative > 1 ? "s" : ""} with negative usage were dropped (returns or corrections should be adjusted in stock, not usage).` });
    const byDate = new Map<string, { qty: number; stockout: boolean; n: number }>();
    for (const u of rows) {
      if (u.qty < 0 || u.date > end) continue;
      const cur = byDate.get(u.date) ?? { qty: 0, stockout: false, n: 0 };
      byDate.set(u.date, { qty: cur.qty + u.qty, stockout: cur.stockout || Boolean(u.stockout), n: cur.n + 1 });
    }
    const dupes = [...byDate.values()].filter((v) => v.n > 1).length;
    if (dupes) issues.push({ severity: "info", sku: item.sku, message: `${item.name}: ${dupes} day${dupes > 1 ? "s" : ""} had more than one row; they were added together.` });
    if (!byDate.size) {
      issues.push({ severity: "warning", sku: item.sku, message: `${item.name}: no usage history, so no forecast can be made. Add at least 2 weeks of usage.` });
      series.push({ sku: item.sku, dates: [], values: [], censored: [], outliers: 0 });
      continue;
    }
    const first = [...byDate.keys()].sort()[0];
    const n = Math.min(daysBetween(first, end) + 1, 365);
    const dates = Array.from({ length: n }, (_, k) => addDays(end, k - n + 1));
    const values = dates.map((d) => byDate.get(d)?.qty ?? 0);
    const censored = dates.map((d) => byDate.get(d)?.stockout ?? false);
    const missing = dates.filter((d) => !byDate.has(d)).length;
    if (missing > n * 0.2 && missing > 3) issues.push({ severity: "info", sku: item.sku, message: `${item.name}: ${missing} of ${n} days have no row; they're counted as zero usage (closed days or no sales).` });
    const stockouts = censored.filter(Boolean).length;
    if (stockouts) issues.push({ severity: "warning", sku: item.sku, message: `${item.name}: ran out on ${stockouts} day${stockouts > 1 ? "s" : ""}. Those days understate real demand, so they're left out of the forecast.` });

    // Cap one-off spikes: more than 6 robust deviations above the median for that weekday pattern.
    const positive = values.filter((v, k) => v > 0 && !censored[k]);
    const med = median(positive);
    const mad = median(positive.map((v) => Math.abs(v - med))) || med * 0.1;
    const cap = med + 6 * 1.4826 * mad;
    let outliers = 0;
    const capped = values.map((v) => {
      if (v > cap && med > 0) {
        outliers++;
        return cap;
      }
      return v;
    });
    if (outliers) issues.push({ severity: "info", sku: item.sku, message: `${item.name}: ${outliers} unusually high day${outliers > 1 ? "s were" : " was"} capped at ${Math.round(cap * 10) / 10} ${item.unit} (a one-off event shouldn't raise every future order).` });
    if (n < 14) issues.push({ severity: "warning", sku: item.sku, message: `${item.name}: only ${n} days of history. The forecast uses a simple average until there are 2 weeks.` });
    series.push({ sku: item.sku, dates, values: capped, censored, outliers });
  }
  return { series, issues };
}
