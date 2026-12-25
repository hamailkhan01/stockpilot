import { addDays, isIsoDate } from "./dates";
import type { Business, Item, Supplier, UsageRow } from "./types";

export class CsvError extends Error {
  constructor(public problems: string[]) {
    super(problems[0] ?? "Invalid CSV");
  }
}

/** RFC 4180 CSV parser: quoted fields, escaped quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== "")) rows.push(row);
  return rows;
}

const norm = (h: string) => h.trim().toLowerCase().replace(/[\s-]+/g, "_");
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "supplier";

export const ITEM_COLUMNS = ["sku", "name", "unit", "category", "supplier", "supplier_email", "unit_cost", "lead_time_days", "moq", "case_pack", "shelf_life_days", "on_hand", "on_order", "critical", "max_stock"];
export const USAGE_COLUMNS = ["date", "sku", "qty", "stockout"];

export const ITEMS_TEMPLATE = `${ITEM_COLUMNS.join(",")}
FLOUR-25,Bread flour 25 kg,bag,Dry goods,Mill & Co,orders@millco.example,18.50,3,2,1,180,12,0,no,
EGGS-30,Eggs (tray of 30),tray,Dairy,Farm Fresh,orders@farmfresh.example,7.20,1,5,5,21,8,0,yes,
`;
export const USAGE_TEMPLATE = `${USAGE_COLUMNS.join(",")}
2026-12-01,FLOUR-25,2,
2026-12-01,EGGS-30,6,
2026-12-02,FLOUR-25,3,
2026-12-02,EGGS-30,7,no
`;

function table(text: string, required: string[], label: string) {
  const rows = parseCsv(text);
  if (!rows.length) throw new CsvError([`${label} is empty.`]);
  const header = rows[0].map(norm);
  const missing = required.filter((c) => !header.includes(c));
  if (missing.length) throw new CsvError([`${label} is missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. Download the template to see the format.`]);
  return { rows: rows.slice(1), col: (r: string[], name: string) => (header.indexOf(name) >= 0 ? (r[header.indexOf(name)] ?? "").trim() : "") };
}

const num = (v: string, line: number, name: string, problems: string[], opts: { min?: number; optional?: boolean; int?: boolean } = {}) => {
  if (v === "") {
    if (opts.optional) return null;
    problems.push(`Line ${line}: ${name} is required.`);
    return 0;
  }
  const n = Number(v.replace(/[$,]/g, ""));
  if (!Number.isFinite(n) || n < (opts.min ?? 0)) {
    problems.push(`Line ${line}: ${name} must be a number${opts.min !== undefined ? ` of at least ${opts.min}` : ""} (got "${v}").`);
    return 0;
  }
  return opts.int ? Math.round(n) : n;
};
const yes = (v: string) => /^(y|yes|true|1|critical)$/i.test(v);

/** Builds a Business from the two uploaded CSVs, collecting every problem with its line number. */
export function businessFromCsv(itemsCsv: string, usageCsv: string, name = "My business"): Business {
  const problems: string[] = [];
  const it = table(itemsCsv, ["sku", "name", "unit", "supplier", "unit_cost", "lead_time_days", "on_hand"], "Items file");
  const suppliers = new Map<string, Supplier>();
  const items: Item[] = [];
  const seen = new Set<string>();
  it.rows.forEach((r, k) => {
    const line = k + 2;
    const sku = it.col(r, "sku");
    if (!sku) return problems.push(`Line ${line}: sku is required.`);
    if (seen.has(sku)) return problems.push(`Line ${line}: sku "${sku}" appears twice.`);
    seen.add(sku);
    const supplierName = it.col(r, "supplier") || "Unknown supplier";
    const id = slug(supplierName);
    if (!suppliers.has(id)) suppliers.set(id, { id, name: supplierName, email: it.col(r, "supplier_email"), minOrderValue: 0 });
    const casePack = num(it.col(r, "case_pack") || "1", line, "case_pack", problems, { min: 1 }) ?? 1;
    items.push({
      sku,
      name: it.col(r, "name") || sku,
      unit: it.col(r, "unit") || "unit",
      category: it.col(r, "category"),
      supplierId: id,
      unitCost: num(it.col(r, "unit_cost"), line, "unit_cost", problems) ?? 0,
      leadTimeDays: num(it.col(r, "lead_time_days"), line, "lead_time_days", problems, { int: true }) ?? 0,
      moq: num(it.col(r, "moq") || "0", line, "moq", problems) ?? 0,
      casePack,
      shelfLifeDays: num(it.col(r, "shelf_life_days"), line, "shelf_life_days", problems, { optional: true, min: 1, int: true }),
      onHand: num(it.col(r, "on_hand"), line, "on_hand", problems) ?? 0,
      onOrder: num(it.col(r, "on_order") || "0", line, "on_order", problems) ?? 0,
      critical: yes(it.col(r, "critical")),
      maxStock: num(it.col(r, "max_stock"), line, "max_stock", problems, { optional: true }),
    });
  });
  if (!items.length) problems.push("The items file has no items.");
  if (items.length > 300) problems.push("Up to 300 items per upload.");

  const us = table(usageCsv, ["date", "sku", "qty"], "Usage file");
  const usage: UsageRow[] = [];
  us.rows.forEach((r, k) => {
    const line = k + 2;
    const date = us.col(r, "date");
    if (!isIsoDate(date)) return problems.push(`Line ${line} of the usage file: date must look like 2026-12-01 (got "${date}").`);
    const qty = Number(us.col(r, "qty").replace(/,/g, ""));
    if (!Number.isFinite(qty)) return problems.push(`Line ${line} of the usage file: qty must be a number.`);
    usage.push({ date, sku: us.col(r, "sku"), qty, stockout: yes(us.col(r, "stockout")) });
  });
  if (usage.length > 200_000) problems.push("Up to 200,000 usage rows per upload.");
  if (problems.length) throw new CsvError(problems.slice(0, 20));
  const last = usage.reduce((m, u) => (u.date > m ? u.date : m), "0000-00-00");
  return {
    id: "upload",
    name,
    industry: "other",
    location: "",
    currency: "USD",
    asOf: addDays(last, 1),
    items,
    suppliers: [...suppliers.values()],
    usage,
    settings: { horizonDays: 28, serviceLevel: 0.95, criticalServiceLevel: 0.99, reviewDays: 7, budget: null, demandChangePct: 0, leadTimeDelayDays: 0 },
  };
}
