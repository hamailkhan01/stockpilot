import { addDays } from "../dates";
import type { Business, Check, ItemPlan, POLine, PurchaseOrder } from "../types";

const money = (n: number, c = "USD") => new Intl.NumberFormat("en-US", { style: "currency", currency: c, maximumFractionDigits: 2 }).format(n);
const check = (id: string, ok: boolean, message: string): Check => ({ id, ok, message });
const PRIORITY: Record<string, number> = { "stockout-risk": 0, "order-now": 1 };

/**
 * The Buyer agent: groups suggested orders by supplier into purchase orders. When there's a budget cap,
 * it funds critical items and the soonest stockouts first and defers the rest, never a critical item.
 */
export function buildOrders(b: Business, plans: ItemPlan[]): { orders: PurchaseOrder[]; planned: number; deferred: number } {
  const items = new Map(b.items.map((i) => [i.sku, i]));
  const wanted = plans
    .filter((p) => p.suggestedQty > 0)
    .sort((a, c) => Number(c.critical) - Number(a.critical) || (PRIORITY[a.status] ?? 2) - (PRIORITY[c.status] ?? 2) || (a.stockoutInDays ?? 999) - (c.stockoutInDays ?? 999));
  let spent = 0;
  let deferredTotal = 0;
  const cap = b.settings.budget;
  const lines = new Map<string, POLine[]>();
  for (const p of wanted) {
    const item = items.get(p.sku)!;
    const total = Math.round(p.suggestedQty * item.unitCost * 100) / 100;
    const deferred = cap !== null && !p.critical && spent + total > cap;
    if (deferred) deferredTotal += total;
    else spent += total;
    const pack = Math.max(1, item.casePack);
    const lineChecks: Check[] = [
      check("case-pack", p.suggestedQty % pack === 0, p.suggestedQty % pack === 0 ? `${p.suggestedQty / pack} full case${p.suggestedQty / pack > 1 ? "s" : ""} of ${pack}` : `Not a whole number of cases of ${pack}`),
      check("moq", p.suggestedQty >= item.moq, p.suggestedQty >= item.moq ? `Meets the minimum order (${item.moq})` : `Below the minimum order of ${item.moq}`),
      check("shelf-life", p.shelfLifeCap === null || p.suggestedQty <= p.shelfLifeCap + pack, p.shelfLifeCap === null ? "No shelf-life limit" : p.suggestedQty <= p.shelfLifeCap + pack ? "Can be used before it expires" : "Some of it will expire before use"),
      check("storage", item.maxStock === null || p.position + p.suggestedQty <= item.maxStock, item.maxStock === null ? "No storage limit" : p.position + p.suggestedQty <= item.maxStock ? `Fits storage (max ${item.maxStock})` : `Exceeds storage (max ${item.maxStock})`),
      check("price", true, `Catalog price ${money(item.unitCost, b.currency)} per ${item.unit}`),
    ];
    const list = lines.get(item.supplierId) ?? [];
    list.push({ sku: p.sku, name: p.name, unit: p.unit, qty: p.suggestedQty, unitCost: item.unitCost, total, critical: p.critical, deferred, checks: lineChecks });
    lines.set(item.supplierId, list);
  }

  const orders: PurchaseOrder[] = [];
  let n = 1;
  const stamp = b.asOf.replace(/-/g, "");
  for (const supplier of b.suppliers) {
    const list = lines.get(supplier.id);
    if (!list?.length) continue;
    const active = list.filter((l) => !l.deferred);
    const total = Math.round(active.reduce((a, l) => a + l.total, 0) * 100) / 100;
    const lead = Math.max(...active.map((l) => items.get(l.sku)!.leadTimeDays + b.settings.leadTimeDelayDays), 0);
    const deliverBy = addDays(b.asOf, lead || 1);
    const id = `PO-${stamp}-${String(n++).padStart(2, "0")}`;
    const checks: Check[] = [
      check("lines", list.every((l) => l.checks.every((c) => c.ok)), list.every((l) => l.checks.every((c) => c.ok)) ? "Every line passes the item checks" : "A line fails an item check"),
      check("min-order", !active.length || total >= supplier.minOrderValue, !active.length ? "All lines deferred" : total >= supplier.minOrderValue ? `Above the supplier's minimum order (${money(supplier.minOrderValue, b.currency)})` : `Below the supplier's minimum order of ${money(supplier.minOrderValue, b.currency)}: add items or combine with the next order`),
      check("budget", cap === null || spent <= cap || active.every((l) => l.critical), cap === null ? "No budget cap" : spent <= cap ? `Within the budget of ${money(cap, b.currency)}` : "Over budget only because of critical items"),
      check("critical", list.every((l) => !l.critical || !l.deferred), "No critical item deferred"),
    ];
    const buyer = b.buyer;
    const body = `Hello ${supplier.name} team,

Please supply the following for ${b.name}${b.location ? ` (${b.location})` : ""}, delivered by ${deliverBy}:

${active.map((l) => `- ${l.name} (${l.sku}): ${l.qty} ${l.unit} at ${money(l.unitCost, b.currency)} = ${money(l.total, b.currency)}`).join("\n")}

Order total: ${money(total, b.currency)}
Purchase order: ${id}

Please confirm quantities, price and delivery date by reply.

Thank you,
${buyer?.name ?? "[Your name]"}
${b.name}
${buyer?.address ?? "[Delivery address]"}`;
    orders.push({ id, supplier, lines: list, total, deliverBy, checks, approvedByReviewer: checks.every((c) => c.ok) && active.length > 0, email: { subject: `Purchase order ${id} from ${b.name}`, body } });
  }
  return { orders, planned: Math.round(spent * 100) / 100, deferred: Math.round(deferredTotal * 100) / 100 };
}
