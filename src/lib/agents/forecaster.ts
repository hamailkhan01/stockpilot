import { weekday } from "../dates";
import type { CleanSeries, Forecast, Method } from "../types";

const HOLDOUT = 14;
const LABEL: Record<Method, string> = {
  "weekday-average": "Same-weekday average",
  "exponential-smoothing": "Exponential smoothing",
  trend: "Trend (damped Holt)",
  "weekly-pattern": "Weekly pattern + trend",
};

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Replaces stockout days with the average of the same weekday nearby, so they don't drag the forecast down. */
export function impute(values: number[], censored: boolean[]): number[] {
  return values.map((v, i) => {
    if (!censored[i]) return v;
    const same: number[] = [];
    for (let k = i - 28; k <= i + 28; k += 7) if (k !== i && k >= 0 && k < values.length && !censored[k]) same.push(values[k]);
    return same.length ? mean(same) : v;
  });
}

/** Average usage per weekday divided by the overall average, from the last 8 weeks. */
export function weekdayFactors(values: number[], dates: string[]): number[] {
  const n = Math.min(values.length, 56);
  const sums = Array(7).fill(0);
  const counts = Array(7).fill(0);
  for (let i = values.length - n; i < values.length; i++) {
    sums[weekday(dates[i])] += values[i];
    counts[weekday(dates[i])]++;
  }
  const avg = sums.map((s, d) => (counts[d] ? s / counts[d] : 0));
  const overall = mean(avg.filter((_, d) => counts[d]));
  return avg.map((a, d) => (overall > 0 && counts[d] ? a / overall : 1));
}

interface Fit {
  predict: (h: number, startDates: string[]) => number[];
  trend: number;
  level: number;
}

function holt(xs: number[], alpha: number, beta: number, phi = 0.9) {
  let level = xs[0];
  let trend = xs.length > 1 ? xs[1] - xs[0] : 0;
  for (let i = 1; i < xs.length; i++) {
    const prevLevel = level;
    level = alpha * xs[i] + (1 - alpha) * (level + phi * trend);
    trend = beta * (level - prevLevel) + (1 - beta) * phi * trend;
  }
  return { level, trend, phi };
}

function sse(xs: number[], alpha: number, beta: number | null) {
  let level = xs[0];
  let trend = beta === null ? 0 : xs.length > 1 ? xs[1] - xs[0] : 0;
  let err = 0;
  for (let i = 1; i < xs.length; i++) {
    const f = level + (beta === null ? 0 : 0.9 * trend);
    err += (xs[i] - f) ** 2;
    const prev = level;
    level = alpha * xs[i] + (1 - alpha) * f;
    if (beta !== null) trend = beta * (level - prev) + (1 - beta) * 0.9 * trend;
  }
  return err;
}

function bestParams(xs: number[], withTrend: boolean) {
  let best = { alpha: 0.3, beta: 0.1, err: Infinity };
  for (const alpha of [0.05, 0.1, 0.2, 0.3, 0.45, 0.6]) {
    for (const beta of withTrend ? [0.02, 0.05, 0.1, 0.2] : [0]) {
      const err = sse(xs, alpha, withTrend ? beta : null);
      if (err < best.err) best = { alpha, beta, err };
    }
  }
  return best;
}

const dampedSum = (trend: number, phi: number, h: number) => {
  let s = 0;
  let p = 1;
  for (let k = 1; k <= h; k++) {
    p *= phi;
    s += p;
  }
  return trend * s;
};

function fitMethod(method: Method, values: number[], dates: string[]): Fit {
  if (method === "weekday-average") {
    const byDay: number[][] = Array.from({ length: 7 }, () => []);
    for (let i = Math.max(0, values.length - 42); i < values.length; i++) byDay[weekday(dates[i])].push(values[i]);
    const avg = byDay.map((d) => mean(d));
    return { predict: (h, future) => future.slice(0, h).map((d) => avg[weekday(d)]), trend: 0, level: mean(avg) };
  }
  if (method === "exponential-smoothing" || method === "trend") {
    const withTrend = method === "trend";
    const p = bestParams(values, withTrend);
    const s = holt(values, p.alpha, withTrend ? p.beta : 0, withTrend ? 0.9 : 0);
    return { predict: (h) => Array.from({ length: h }, (_, k) => Math.max(0, s.level + (withTrend ? dampedSum(s.trend, 0.9, k + 1) : 0))), trend: withTrend ? s.trend : 0, level: s.level };
  }
  // weekly-pattern: remove the weekday rhythm, smooth level and trend, then put the rhythm back.
  const f = weekdayFactors(values, dates);
  const de = values.map((v, i) => (f[weekday(dates[i])] > 0.05 ? v / f[weekday(dates[i])] : NaN));
  const clean = de.filter((v) => Number.isFinite(v));
  const p = bestParams(clean, true);
  const s = holt(clean, p.alpha, p.beta);
  return {
    predict: (h, future) => future.slice(0, h).map((d, k) => Math.max(0, (s.level + dampedSum(s.trend, 0.9, k + 1)) * f[weekday(d)])),
    trend: s.trend,
    level: s.level,
  };
}

const METHODS: Method[] = ["weekly-pattern", "weekday-average", "trend", "exponential-smoothing"];

/**
 * The Forecaster agent: tries four methods on everything except the last 14 days, scores each on
 * those 14 days (WAPE), and keeps the best. Uncertainty comes from the real errors on the held-out
 * days, which is what sizes the safety stock.
 */
export function forecastSeries(s: CleanSeries, horizon: number, futureDates: string[]): Forecast {
  const tail = s.dates.slice(-42).map((date, i, arr) => {
    const k = s.dates.length - arr.length + i;
    return { date, qty: s.values[k], stockout: s.censored[k] };
  });
  const base = { sku: s.sku, weekdayFactors: Array(7).fill(1), trendPerWeekPct: 0, historyTail: tail };
  if (s.values.length === 0) return { ...base, method: "weekday-average", methodLabel: "No history", wape: null, tried: [], daily: Array(horizon).fill(0), sigma: 0 };
  const values = impute(s.values, s.censored);
  if (values.length < 14) {
    const m = mean(values);
    const sd = Math.sqrt(mean(values.map((v) => (v - m) ** 2)));
    return { ...base, method: "exponential-smoothing", methodLabel: "Simple average (short history)", wape: null, tried: [], daily: Array(horizon).fill(m), sigma: Math.max(sd, m * 0.25) };
  }
  const canTest = values.length >= HOLDOUT + 21;
  const tried = METHODS.map((method) => {
    if (!canTest) return { method, wape: null as number | null, errors: [] as number[] };
    const train = values.slice(0, -HOLDOUT);
    const fit = fitMethod(method, train, s.dates.slice(0, -HOLDOUT));
    const pred = fit.predict(HOLDOUT, s.dates.slice(-HOLDOUT));
    const actual = values.slice(-HOLDOUT);
    const errors = actual.map((a, i) => a - pred[i]);
    const total = actual.reduce((a, b) => a + b, 0);
    return { method, wape: total > 0 ? errors.reduce((a, e) => a + Math.abs(e), 0) / total : null, errors };
  });
  const best = canTest ? tried.filter((t) => t.wape !== null).sort((a, b) => a.wape! - b.wape!)[0] ?? tried[0] : tried[1];
  const fit = fitMethod(best.method, values, s.dates);
  const daily = fit.predict(horizon, futureDates);
  const avg = mean(values.slice(-28));
  const errs = best.errors.length ? best.errors : values.slice(-28).map((v) => v - avg);
  const sigma = Math.max(Math.sqrt(mean(errs.map((e) => e * e))), avg * 0.05);
  return {
    ...base,
    method: best.method,
    methodLabel: LABEL[best.method],
    wape: best.wape,
    tried: tried.map((t) => ({ method: t.method, wape: t.wape })),
    daily,
    sigma,
    weekdayFactors: weekdayFactors(values, s.dates),
    trendPerWeekPct: fit.level > 0 ? Math.round(((fit.trend * 7) / fit.level) * 1000) / 10 : 0,
  };
}
