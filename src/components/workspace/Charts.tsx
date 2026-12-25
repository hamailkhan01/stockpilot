import type { Forecast, ItemPlan } from "@/lib/types";

const W = 640;
const H = 200;
const PAD = { l: 44, r: 12, t: 12, b: 24 };

function scale(max: number) {
  const nice = max <= 0 ? 1 : Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / nice) * nice;
  return { top, ticks: [0, top / 2, top] };
}
const fmt = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 100 ? String(Math.round(n)) : String(Math.round(n * 10) / 10));

/** Usage history (last 6 weeks), then the forecast with an uncertainty band. Stockout days are marked. */
export function DemandChart({ fc, days = 28, unit }: { fc: Forecast; days?: number; unit: string }) {
  const hist = fc.historyTail;
  const pred = fc.daily.slice(0, days);
  const band = 1.28 * fc.sigma;
  const n = hist.length + pred.length;
  const max = Math.max(1, ...hist.map((h) => h.qty), ...pred.map((p) => p + band));
  const { top, ticks } = scale(max);
  const x = (i: number) => PAD.l + (i / Math.max(1, n - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v / top) * (H - PAD.t - PAD.b);
  const histPath = hist.map((h, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(h.qty).toFixed(1)}`).join(" ");
  const off = hist.length - 1;
  const predPath = [`M${x(off).toFixed(1)},${y(hist.at(-1)?.qty ?? pred[0]).toFixed(1)}`, ...pred.map((p, i) => `L${x(off + i + 1).toFixed(1)},${y(p).toFixed(1)}`)].join(" ");
  const bandPath = `${pred.map((p, i) => `${i ? "L" : "M"}${x(off + i + 1).toFixed(1)},${y(p + band).toFixed(1)}`).join(" ")} ${[...pred].reverse().map((p, i) => `L${x(off + pred.length - i).toFixed(1)},${y(Math.max(0, p - band)).toFixed(1)}`).join(" ")} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Usage history and ${days}-day forecast in ${unit}`}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="#e2e8f0" />
          <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="#64748b">
            {fmt(t)}
          </text>
        </g>
      ))}
      <line x1={x(off)} x2={x(off)} y1={PAD.t} y2={H - PAD.b} stroke="#94a3b8" strokeDasharray="3 3" />
      <text x={x(off) + 4} y={PAD.t + 10} fontSize="10" fill="#64748b">
        today
      </text>
      <path d={bandPath} fill="#0369a1" opacity="0.12" />
      <path d={histPath} fill="none" stroke="#334155" strokeWidth="1.6" />
      <path d={predPath} fill="none" stroke="#0369a1" strokeWidth="2" strokeDasharray="5 3" />
      {hist.map((h, i) => (h.stockout ? <circle key={h.date} cx={x(i)} cy={y(h.qty)} r="3.5" fill="#e11d48" /> : null))}
      <text x={PAD.l} y={H - 6} fontSize="10" fill="#64748b">
        {hist[0]?.date ?? ""}
      </text>
      <text x={W - PAD.r} y={H - 6} fontSize="10" fill="#64748b" textAnchor="end">
        +{days} days
      </text>
    </svg>
  );
}

/** Projected stock if nothing new is ordered, against the reorder point and safety stock. */
export function StockChart({ plan }: { plan: ItemPlan }) {
  const s = plan.projectedStock.slice(0, 28);
  if (!s.length) return null;
  const hi = Math.max(plan.reorderPoint, ...s, 1);
  // Show the shortfall below zero, but don't let a deep shortfall squash the rest of the chart.
  const lo = Math.max(Math.min(0, ...s), -hi * 0.6);
  const x = (i: number) => PAD.l + (i / Math.max(1, s.length - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (Math.max(lo, v) - lo) / (hi - lo || 1)) * (H - PAD.t - PAD.b);
  const path = s.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const out = s.findIndex((v) => v < 0);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Projected stock of ${plan.name} for 28 days without a new order`}>
      <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} stroke="#94a3b8" />
      <line x1={PAD.l} x2={W - PAD.r} y1={y(plan.reorderPoint)} y2={y(plan.reorderPoint)} stroke="#d97706" strokeDasharray="4 3" />
      <text x={W - PAD.r} y={y(plan.reorderPoint) - 4} textAnchor="end" fontSize="10" fill="#b45309">
        reorder point {fmt(plan.reorderPoint)}
      </text>
      <line x1={PAD.l} x2={W - PAD.r} y1={y(plan.safetyStock)} y2={y(plan.safetyStock)} stroke="#0369a1" strokeDasharray="2 3" opacity="0.6" />
      <text x={W - PAD.r} y={y(plan.safetyStock) + 12} textAnchor="end" fontSize="10" fill="#0369a1">
        safety stock {fmt(plan.safetyStock)}
      </text>
      <path d={path} fill="none" stroke="#334155" strokeWidth="2" />
      {out >= 0 && (
        <g>
          <circle cx={x(out)} cy={y(s[out])} r="4" fill="#e11d48" />
          <text x={x(out) + 6} y={y(s[out]) + 14} fontSize="10" fill="#be123c">
            runs out
          </text>
        </g>
      )}
      <text x={PAD.l - 6} y={y(0) + 4} textAnchor="end" fontSize="10" fill="#64748b">
        0
      </text>
      <text x={PAD.l} y={H - 6} fontSize="10" fill="#64748b">
        today
      </text>
      <text x={W - PAD.r} y={H - 6} fontSize="10" fill="#64748b" textAnchor="end">
        +28 days
      </text>
    </svg>
  );
}
