export type Industry = "restaurant" | "factory" | "hospital" | "other";

export interface Item {
  sku: string;
  name: string;
  unit: string;
  category: string;
  supplierId: string;
  unitCost: number;
  leadTimeDays: number;
  moq: number;
  casePack: number;
  shelfLifeDays: number | null;
  onHand: number;
  onOrder: number;
  /** Days until the open order arrives (defaults to the lead time). */
  onOrderEtaDays?: number | null;
  critical: boolean;
  maxStock: number | null;
}

export interface Supplier {
  id: string;
  name: string;
  email: string;
  minOrderValue: number;
}

export interface UsageRow {
  date: string;
  sku: string;
  qty: number;
  /** True when the item ran out that day, so recorded usage understates real demand. */
  stockout?: boolean;
}

export interface Settings {
  horizonDays: number;
  /** Target chance of not running out during a lead time, e.g. 0.95. */
  serviceLevel: number;
  criticalServiceLevel: number;
  /** How often orders are placed, in days (1 = daily). */
  reviewDays: number;
  /** Spending cap for this ordering round, or null for no cap. */
  budget: number | null;
  /** What-if: change all forecasts by this percentage. */
  demandChangePct: number;
  /** What-if: add this many days to every lead time. */
  leadTimeDelayDays: number;
}

export interface Business {
  id: string;
  name: string;
  industry: Industry;
  location: string;
  currency: string;
  asOf: string;
  items: Item[];
  suppliers: Supplier[];
  usage: UsageRow[];
  settings: Settings;
  buyer?: { name: string; email: string; address: string };
}

export type Severity = "error" | "warning" | "info";
export interface DataIssue {
  severity: Severity;
  sku: string | null;
  message: string;
}

export interface CleanSeries {
  sku: string;
  dates: string[];
  /** Usage per day, with outliers capped. */
  values: number[];
  /** Days excluded from model fitting (stockouts). */
  censored: boolean[];
  outliers: number;
}

export type Method = "weekday-average" | "exponential-smoothing" | "trend" | "weekly-pattern";

export interface Forecast {
  sku: string;
  method: Method;
  methodLabel: string;
  /** Weighted absolute percentage error on the last 14 days (lower is better). */
  wape: number | null;
  tried: { method: Method; wape: number | null }[];
  daily: number[];
  sigma: number;
  weekdayFactors: number[];
  trendPerWeekPct: number;
  historyTail: { date: string; qty: number; stockout: boolean }[];
}

export type Status = "stockout-risk" | "order-now" | "reorder-soon" | "ok" | "overstock" | "no-data";

export interface ItemPlan {
  sku: string;
  name: string;
  unit: string;
  supplierId: string;
  critical: boolean;
  status: Status;
  avgDaily: number;
  daysOfCover: number | null;
  stockoutInDays: number | null;
  leadTimeDays: number;
  safetyStock: number;
  reorderPoint: number;
  orderUpTo: number;
  position: number;
  suggestedQty: number;
  rawQty: number;
  cost: number;
  serviceLevel: number;
  /** Largest quantity that can be used before it expires, if the item has a shelf life. */
  shelfLifeCap: number | null;
  constraints: string[];
  why: string;
  projectedStock: number[];
}

export interface Check {
  id: string;
  ok: boolean;
  message: string;
}

export interface POLine {
  sku: string;
  name: string;
  unit: string;
  qty: number;
  unitCost: number;
  total: number;
  critical: boolean;
  deferred: boolean;
  checks: Check[];
}

export interface PurchaseOrder {
  id: string;
  supplier: Supplier;
  lines: POLine[];
  total: number;
  deliverBy: string;
  checks: Check[];
  approvedByReviewer: boolean;
  email: { subject: string; body: string };
}

export interface AgentStep {
  agent: "checker" | "forecaster" | "planner" | "buyer" | "reviewer" | "briefer";
  label: string;
  detail: string;
  ms: number;
  mode: "rules" | "ai";
}

export interface PlanResult {
  business: { id: string; name: string; industry: Industry; location: string; currency: string; asOf: string; itemCount: number; supplierCount: number; days: number };
  settings: Settings;
  issues: DataIssue[];
  forecasts: Forecast[];
  plans: ItemPlan[];
  orders: PurchaseOrder[];
  budget: { cap: number | null; planned: number; deferred: number };
  briefing: { text: string; mode: "rules" | "ai" };
  steps: AgentStep[];
}
