import { addDays, today, weekday } from "./dates";
import { rng } from "./rng";
import type { Business, Industry, Item, Settings, Supplier, UsageRow } from "./types";

/**
 * Three fictional businesses with 16 weeks of usage history, generated from a fixed seed. Each has
 * realistic patterns and problems planted on purpose: weekly rhythms, trends, a stockout that hides
 * real demand, a one-off spike, perishables, long lead times, minimum order sizes and a budget cap.
 */

interface Spec {
  item: Omit<Item, "onOrder" | "maxStock" | "shelfLifeDays" | "critical"> & Partial<Pick<Item, "onOrder" | "maxStock" | "shelfLifeDays" | "critical">>;
  base: number;
  week: number[];
  /** Total growth over the last `trendDays` days, e.g. 0.3 = +30%. */
  trend?: number;
  trendDays?: number;
  cv?: number;
  stockoutDaysAgo?: [number, number];
  spikeDaysAgo?: number;
  integer?: boolean;
}

interface SampleDef {
  id: string;
  name: string;
  industry: Industry;
  location: string;
  blurb: string;
  seed: number;
  suppliers: Supplier[];
  specs: Spec[];
  settings: Omit<Settings, "demandChangePct" | "leadTimeDelayDays" | "horizonDays">;
  buyer: { name: string; email: string; address: string };
}

const WEEKEND_PEAK = [0.85, 0.85, 0.9, 1.0, 1.25, 1.45, 1.2];
const WEEKDAYS_ONLY = [1.05, 1.1, 1.1, 1.05, 0.95, 0, 0];
const HOSPITAL = [1.15, 1.15, 1.1, 1.1, 1.05, 0.75, 0.7];

const DEFS: SampleDef[] = [
  {
    id: "saffron-table",
    name: "Saffron Table",
    industry: "restaurant",
    location: "Chicago, Illinois",
    blurb: "Restaurant: perishable ingredients, next-day deliveries",
    seed: 11,
    buyer: { name: "Priya Raman", email: "kitchen@saffrontable.example", address: "100 Sample St, Chicago, IL 60601" },
    settings: { serviceLevel: 0.95, criticalServiceLevel: 0.98, reviewDays: 2, budget: null },
    suppliers: [
      { id: "valley", name: "Valley Poultry", email: "orders@valleypoultry.example", minOrderValue: 150 },
      { id: "greenbasket", name: "Green Basket Produce", email: "orders@greenbasket.example", minOrderValue: 80 },
      { id: "spiceroute", name: "Spice Route Wholesale", email: "sales@spiceroute.example", minOrderValue: 200 },
      { id: "dairylane", name: "Dairy Lane", email: "orders@dairylane.example", minOrderValue: 100 },
    ],
    specs: [
      { item: { sku: "CHK-THIGH", name: "Chicken thigh, boneless", unit: "kg", category: "Meat", supplierId: "valley", unitCost: 6.2, leadTimeDays: 1, moq: 20, casePack: 10, shelfLifeDays: 4, onHand: 34, critical: true }, base: 18, week: WEEKEND_PEAK, cv: 0.12, spikeDaysAgo: 23 },
      { item: { sku: "RICE-BAS", name: "Basmati rice", unit: "kg", category: "Dry goods", supplierId: "spiceroute", unitCost: 2.1, leadTimeDays: 3, moq: 40, casePack: 20, shelfLifeDays: 365, onHand: 120 }, base: 9, week: WEEKEND_PEAK, cv: 0.1 },
      { item: { sku: "TOM-FRESH", name: "Tomatoes", unit: "kg", category: "Produce", supplierId: "greenbasket", unitCost: 2.8, leadTimeDays: 1, moq: 10, casePack: 5, shelfLifeDays: 6, onHand: 9 }, base: 12, week: WEEKEND_PEAK, cv: 0.12, stockoutDaysAgo: [40, 43] },
      { item: { sku: "CREAM-HV", name: "Heavy cream", unit: "L", category: "Dairy", supplierId: "dairylane", unitCost: 4.5, leadTimeDays: 2, moq: 12, casePack: 6, shelfLifeDays: 10, onHand: 30 }, base: 6, week: WEEKEND_PEAK, cv: 0.15 },
      { item: { sku: "ONION-RED", name: "Red onions", unit: "kg", category: "Produce", supplierId: "greenbasket", unitCost: 1.2, leadTimeDays: 2, moq: 20, casePack: 10, shelfLifeDays: 30, onHand: 520 }, base: 15, week: WEEKEND_PEAK, cv: 0.1 },
      { item: { sku: "PANEER", name: "Paneer", unit: "kg", category: "Dairy", supplierId: "dairylane", unitCost: 9, leadTimeDays: 2, moq: 4, casePack: 2, shelfLifeDays: 7, onHand: 3 }, base: 3, week: WEEKEND_PEAK, cv: 0.15, trend: 0.6, trendDays: 28 },
      { item: { sku: "OIL-CANOLA", name: "Canola oil", unit: "L", category: "Dry goods", supplierId: "spiceroute", unitCost: 2.4, leadTimeDays: 5, moq: 20, casePack: 20, shelfLifeDays: 270, onHand: 70 }, base: 5, week: WEEKEND_PEAK, cv: 0.1 },
      { item: { sku: "CORIANDER", name: "Fresh coriander", unit: "bunch", category: "Produce", supplierId: "greenbasket", unitCost: 0.6, leadTimeDays: 1, moq: 25, casePack: 25, shelfLifeDays: 3, onHand: 40 }, base: 25, week: WEEKEND_PEAK, cv: 0.12, integer: true },
    ],
  },
  {
    id: "northfield",
    name: "Northfield Components",
    industry: "factory",
    location: "Cleveland, Ohio",
    blurb: "Factory: raw materials, long lead times, a budget cap",
    seed: 23,
    buyer: { name: "Dan Kowalski", email: "purchasing@northfield.example", address: "200 Sample Ave, Cleveland, OH 44101" },
    settings: { serviceLevel: 0.95, criticalServiceLevel: 0.99, reviewDays: 7, budget: 12000 },
    suppliers: [
      { id: "lakesteel", name: "Lake Erie Steel", email: "sales@lakeeriesteel.example", minOrderValue: 5000 },
      { id: "alumetal", name: "AluMetal Supply", email: "orders@alumetal.example", minOrderValue: 2000 },
      { id: "fastenall", name: "FastenPro", email: "orders@fastenpro.example", minOrderValue: 250 },
      { id: "coatech", name: "CoaTech Coatings", email: "orders@coatech.example", minOrderValue: 500 },
      { id: "bearingco", name: "Precision Bearing Co.", email: "sales@precisionbearing.example", minOrderValue: 300 },
      { id: "boxworks", name: "BoxWorks Packaging", email: "orders@boxworks.example", minOrderValue: 200 },
    ],
    specs: [
      { item: { sku: "STL-SHEET-16", name: "Cold-rolled steel sheet 16ga", unit: "sheet", category: "Raw material", supplierId: "lakesteel", unitCost: 38, leadTimeDays: 14, moq: 200, casePack: 50, onHand: 640, onOrder: 0, critical: true }, base: 40, week: WEEKDAYS_ONLY, cv: 0.1, trend: 0.35, trendDays: 35, integer: true },
      { item: { sku: "ALU-ROD-6061", name: "Aluminium rod 6061", unit: "m", category: "Raw material", supplierId: "alumetal", unitCost: 4.1, leadTimeDays: 21, moq: 500, casePack: 100, onHand: 1500, onOrder: 1000, onOrderEtaDays: 6 }, base: 120, week: WEEKDAYS_ONLY, cv: 0.12, integer: true },
      { item: { sku: "BOLT-M8", name: "M8 hex bolts", unit: "pcs", category: "Fasteners", supplierId: "fastenall", unitCost: 0.04, leadTimeDays: 7, moq: 5000, casePack: 1000, onHand: 21000 }, base: 2500, week: WEEKDAYS_ONLY, cv: 0.1, integer: true },
      { item: { sku: "PAINT-PC-GRY", name: "Powder coat paint, grey", unit: "kg", category: "Coatings", supplierId: "coatech", unitCost: 11, leadTimeDays: 10, moq: 50, casePack: 25, shelfLifeDays: 365, onHand: 260 }, base: 18, week: WEEKDAYS_ONLY, cv: 0.12 },
      { item: { sku: "BRG-6204", name: "Ball bearing 6204", unit: "pcs", category: "Components", supplierId: "bearingco", unitCost: 1.9, leadTimeDays: 30, moq: 500, casePack: 100, onHand: 3100, critical: true }, base: 160, week: WEEKDAYS_ONLY, cv: 0.1, integer: true },
      { item: { sku: "BOX-SHIP-L", name: "Shipping box, large", unit: "pcs", category: "Packaging", supplierId: "boxworks", unitCost: 0.55, leadTimeDays: 5, moq: 500, casePack: 250, onHand: 5800, maxStock: 6000 }, base: 150, week: WEEKDAYS_ONLY, cv: 0.1, integer: true },
    ],
  },
  {
    id: "st-aurelia",
    name: "St. Aurelia General Hospital",
    industry: "hospital",
    location: "Denver, Colorado",
    blurb: "Hospital central supply: critical items, flu-season demand",
    seed: 37,
    buyer: { name: "Grace Okafor", email: "supply@staurelia.example", address: "300 Sample Blvd, Denver, CO 80201" },
    settings: { serviceLevel: 0.97, criticalServiceLevel: 0.995, reviewDays: 3, budget: null },
    suppliers: [
      { id: "medline", name: "MedSupply Direct", email: "orders@medsupplydirect.example", minOrderValue: 500 },
      { id: "carewell", name: "CareWell Distributors", email: "orders@carewell.example", minOrderValue: 300 },
    ],
    specs: [
      { item: { sku: "GLV-NIT-M", name: "Nitrile gloves, medium (box of 100)", unit: "box", category: "PPE", supplierId: "medline", unitCost: 7.5, leadTimeDays: 3, moq: 50, casePack: 10, onHand: 520, critical: true }, base: 140, week: HOSPITAL, cv: 0.1, trend: 0.25, trendDays: 42, integer: true },
      { item: { sku: "SYR-10ML", name: "Syringe 10 mL, luer lock", unit: "pcs", category: "Injection", supplierId: "medline", unitCost: 0.18, leadTimeDays: 4, moq: 1000, casePack: 100, onHand: 6200, critical: true }, base: 900, week: HOSPITAL, cv: 0.08, integer: true },
      { item: { sku: "NACL-1L", name: "Sodium chloride 0.9% IV bag, 1 L", unit: "bag", category: "IV fluids", supplierId: "carewell", unitCost: 2.3, leadTimeDays: 2, moq: 120, casePack: 12, shelfLifeDays: 540, onHand: 380, critical: true }, base: 220, week: HOSPITAL, cv: 0.1, integer: true },
      { item: { sku: "MSK-SURG", name: "Surgical masks (box of 50)", unit: "box", category: "PPE", supplierId: "medline", unitCost: 6, leadTimeDays: 3, moq: 20, casePack: 20, onHand: 210 }, base: 60, week: HOSPITAL, cv: 0.12, trend: 0.4, trendDays: 42, integer: true },
      { item: { sku: "GAUZE-4X4", name: "Gauze pads 4x4 (pack of 10)", unit: "pack", category: "Wound care", supplierId: "carewell", unitCost: 1.1, leadTimeDays: 3, moq: 200, casePack: 50, onHand: 2900 }, base: 300, week: HOSPITAL, cv: 0.1, integer: true },
      { item: { sku: "SANI-500", name: "Hand sanitizer 500 mL", unit: "bottle", category: "Hygiene", supplierId: "carewell", unitCost: 3.4, leadTimeDays: 5, moq: 48, casePack: 24, shelfLifeDays: 730, onHand: 160 }, base: 45, week: HOSPITAL, cv: 0.12, integer: true },
    ],
  },
];

const DAYS = 112;

function history(spec: Spec, seed: number, asOf: string): UsageRow[] {
  const r = rng(seed);
  const rows: UsageRow[] = [];
  for (let i = DAYS; i >= 1; i--) {
    const date = addDays(asOf, -i);
    const trendDays = spec.trendDays ?? DAYS;
    const progress = spec.trend ? Math.max(0, Math.min(1, (trendDays - i) / trendDays)) : 0;
    const level = spec.base * (1 + (spec.trend ?? 0) * progress);
    let qty = Math.max(0, level * spec.week[weekday(date)] * (1 + (spec.cv ?? 0.1) * r.normal()));
    let stockout = false;
    if (spec.stockoutDaysAgo && i <= spec.stockoutDaysAgo[1] && i >= spec.stockoutDaysAgo[0]) {
      qty *= 0.25;
      stockout = true;
    }
    if (spec.spikeDaysAgo === i) qty *= 4;
    qty = spec.integer ? Math.round(qty) : Math.round(qty * 10) / 10;
    rows.push({ date, sku: spec.item.sku, qty, ...(stockout ? { stockout } : {}) });
  }
  return rows;
}

export const SAMPLES = DEFS.map(({ id, name, industry, location, blurb }) => ({ id, name, industry, location, blurb }));

export function sampleBusiness(id: string, asOf = today()): Business | null {
  const def = DEFS.find((d) => d.id === id);
  if (!def) return null;
  return {
    id: def.id,
    name: def.name,
    industry: def.industry,
    location: def.location,
    currency: "USD",
    asOf,
    suppliers: def.suppliers,
    items: def.specs.map((s) => ({ onOrder: 0, maxStock: null, shelfLifeDays: null, critical: false, onOrderEtaDays: null, ...s.item })),
    usage: def.specs.flatMap((s, i) => history(s, def.seed * 100 + i, asOf)),
    settings: { ...def.settings, horizonDays: 28, demandChangePct: 0, leadTimeDelayDays: 0 },
    buyer: def.buyer,
  };
}
