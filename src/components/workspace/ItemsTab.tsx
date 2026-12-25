"use client";

import { useState } from "react";
import { num } from "@/lib/format";
import type { PlanResult } from "@/lib/types";
import { Badge, card } from "../ui";
import { DemandChart, StockChart } from "./Charts";
import { STATUS } from "./status";

const LABEL: Record<string, string> = { "weekday-average": "Same-weekday average", "exponential-smoothing": "Exponential smoothing", trend: "Trend (damped Holt)", "weekly-pattern": "Weekly pattern + trend" };

export function ItemsTab({ r }: { r: PlanResult }) {
  const order = [...r.plans.keys()].sort((a, b) => STATUS[r.plans[a].status].rank - STATUS[r.plans[b].status].rank);
  const [open, setOpen] = useState<string | null>(r.plans[order[0]]?.sku ?? null);
  return (
    <div className={`${card} overflow-hidden`}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm" data-testid="items-table">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Item</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">On hand</th>
              <th className="px-4 py-3 text-right">Per day</th>
              <th className="px-4 py-3 text-right">Lasts</th>
              <th className="px-4 py-3 text-right">Order</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {order.map((k) => {
              const p = r.plans[k];
              const f = r.forecasts[k];
              const isOpen = open === p.sku;
              return [
                <tr key={p.sku} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(isOpen ? null : p.sku)} data-sku={p.sku} aria-expanded={isOpen}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">
                      {p.name} {p.critical && <Badge tone="red">critical</Badge>}
                    </div>
                    <div className="text-xs text-slate-500">{p.sku}</div>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {num(p.position)} {p.unit}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{num(p.avgDaily)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{p.daysOfCover === null ? "–" : `${p.daysOfCover} d`}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{p.suggestedQty ? `${num(p.suggestedQty)} ${p.unit}` : "–"}</td>
                </tr>,
                isOpen && (
                  <tr key={`${p.sku}-detail`}>
                    <td colSpan={6} className="bg-slate-50 px-4 py-5" data-testid="item-detail">
                      <p className="text-sm text-slate-800">{p.why}</p>
                      {p.constraints.length > 0 && (
                        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-slate-600">
                          {p.constraints.map((c) => (
                            <li key={c}>{c}</li>
                          ))}
                        </ul>
                      )}
                      <div className="mt-4 grid gap-4 lg:grid-cols-2">
                        <div className={`${card} p-3`}>
                          <div className="mb-1 text-xs font-semibold text-slate-500">Usage per day: last 6 weeks and forecast ({f.methodLabel})</div>
                          <DemandChart fc={f} unit={p.unit} />
                        </div>
                        <div className={`${card} p-3`}>
                          <div className="mb-1 text-xs font-semibold text-slate-500">Stock if nothing new is ordered</div>
                          <StockChart plan={p} />
                        </div>
                      </div>
                      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                        <dt className="text-slate-500">Safety stock</dt>
                        <dd className="tabular-nums">{num(p.safetyStock)} {p.unit}</dd>
                        <dt className="text-slate-500">Reorder point</dt>
                        <dd className="tabular-nums">{num(p.reorderPoint)} {p.unit}</dd>
                        <dt className="text-slate-500">Lead time</dt>
                        <dd>{p.leadTimeDays} days</dd>
                        <dt className="text-slate-500">Target</dt>
                        <dd>{Math.round(p.serviceLevel * 1000) / 10}% no stockout</dd>
                      </dl>
                      {f.tried.some((t) => t.wape !== null) && (
                        <div className="mt-4 text-xs text-slate-600">
                          <span className="font-semibold">Methods tested on the last 14 days (error, lower is better): </span>
                          {f.tried
                            .filter((t) => t.wape !== null)
                            .map((t) => `${LABEL[t.method]} ${Math.round(t.wape! * 100)}%${t.method === f.method ? " ✓" : ""}`)
                            .join(" · ")}
                        </div>
                      )}
                    </td>
                  </tr>
                ),
              ];
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
