"use client";

import { useState } from "react";
import { approvals, linesCsv, useApprovals } from "@/lib/approvals";
import { money, num } from "@/lib/format";
import type { PlanResult, PurchaseOrder } from "@/lib/types";
import { Badge, btnPrimary, btnSecondary, card } from "../ui";

function download(name: string, text: string, type = "text/csv;charset=utf-8") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

function Order({ o, r, approvedIds }: { o: PurchaseOrder; r: PlanResult; approvedIds: string[] }) {
  const key = `${r.business.id}:${o.id}`;
  const approved = approvedIds.includes(key);
  const [showEmail, setShowEmail] = useState(false);
  const [copied, setCopied] = useState(false);
  const active = o.lines.filter((l) => !l.deferred);
  const deferred = o.lines.filter((l) => l.deferred);
  const failing = o.checks.filter((c) => !c.ok);
  return (
    <li className={`${card} p-5`} data-testid="purchase-order" data-approved={approved}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-slate-900">{o.supplier.name}</h3>
        <span className="text-xs text-slate-500">{o.id}</span>
        <span className="ml-auto text-lg font-bold tabular-nums text-slate-900">{money(o.total, r.business.currency, 2)}</span>
      </div>
      <p className="text-xs text-slate-500">
        {active.length ? `Deliver by ${o.deliverBy}` : "Held back this round"}
        {o.supplier.email ? ` · ${o.supplier.email}` : ""}
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="py-2">Item</th>
              <th className="py-2 text-right">Qty</th>
              <th className="py-2 text-right">Unit price</th>
              <th className="py-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {o.lines.map((l) => (
              <tr key={l.sku} className={l.deferred ? "text-slate-400 line-through" : ""} title={l.checks.map((c) => `${c.ok ? "✓" : "✗"} ${c.message}`).join("\n")}>
                <td className="py-2">
                  {l.name} {l.critical && <Badge tone="red">critical</Badge>} {l.deferred && <Badge tone="amber">held back: budget</Badge>}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {num(l.qty)} {l.unit}
                </td>
                <td className="py-2 text-right tabular-nums">{money(l.unitCost, r.business.currency, 2)}</td>
                <td className="py-2 text-right tabular-nums">{money(l.total, r.business.currency, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="mt-3 grid gap-1 text-xs sm:grid-cols-2" aria-label="Reviewer checks">
        {o.checks.map((c) => (
          <li key={c.id} className={c.ok ? "text-emerald-700" : "font-semibold text-rose-700"} data-check={c.id} data-ok={c.ok}>
            {c.ok ? "✓" : "✗"} {c.message}
          </li>
        ))}
      </ul>
      {showEmail && (
        <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-[inherit] text-sm text-slate-700" data-testid="po-email">
          <strong>Subject: {o.email.subject}</strong>
          {"\n\n"}
          {o.email.body}
        </pre>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {active.length > 0 && (
          <button type="button" className={btnPrimary} disabled={approved || failing.length > 0} onClick={() => approvals.approve(key)}>
            {approved ? "Approved ✓" : "Approve order"}
          </button>
        )}
        {approved && (
          <button type="button" className={btnSecondary} onClick={() => approvals.undo(key)}>
            Undo
          </button>
        )}
        <button type="button" className={btnSecondary} onClick={() => setShowEmail(!showEmail)} aria-expanded={showEmail}>
          {showEmail ? "Hide email" : "Show email to supplier"}
        </button>
        <button
          type="button"
          className={btnSecondary}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(`Subject: ${o.email.subject}\n\n${o.email.body}`);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? "Copied" : "Copy email"}
        </button>
        {failing.length > 0 && <span className="text-xs text-rose-700">Resolve the failed check before approving.</span>}
        {deferred.length > 0 && <span className="text-xs text-amber-700">{deferred.length} line{deferred.length > 1 ? "s" : ""} held back to stay within budget.</span>}
      </div>
    </li>
  );
}

export function OrdersTab({ r }: { r: PlanResult }) {
  const approvedIds = useApprovals();
  if (!r.orders.length)
    return (
      <div className={`${card} p-6 text-sm text-slate-600`} data-testid="no-orders">
        Nothing needs ordering today. Everything has enough stock until the next order round.
      </div>
    );
  const exportAll = () => {
    const rows = [["po", "supplier", "sku", "item", "qty", "unit", "unit_price", "total", "status"]];
    for (const o of r.orders) for (const l of o.lines) rows.push([o.id, o.supplier.name, l.sku, l.name, String(l.qty), l.unit, l.unitCost.toFixed(2), l.total.toFixed(2), l.deferred ? "held back" : approvedIds.includes(`${r.business.id}:${o.id}`) ? "approved" : "draft"]);
    download(`purchase-orders-${r.business.asOf}.csv`, linesCsv(rows));
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="mr-auto text-sm text-slate-600">
          Draft orders grouped by supplier. Hover a line to see its checks. Approving marks the order as ready; send it yourself with the email text.
        </p>
        <button type="button" className={btnSecondary} onClick={exportAll}>
          Export CSV
        </button>
      </div>
      <ul className="space-y-4">
        {r.orders.map((o) => (
          <Order key={o.id} o={o} r={r} approvedIds={approvedIds} />
        ))}
      </ul>
    </div>
  );
}
