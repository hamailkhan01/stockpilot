import type { Status } from "@/lib/types";
import type { Tone } from "../ui";

export const STATUS: Record<Status, { label: string; tone: Tone; rank: number }> = {
  "stockout-risk": { label: "Runs out before delivery", tone: "red", rank: 0 },
  "order-now": { label: "Order now", tone: "orange", rank: 1 },
  "reorder-soon": { label: "Order soon", tone: "amber", rank: 2 },
  ok: { label: "OK", tone: "green", rank: 3 },
  overstock: { label: "Overstocked", tone: "violet", rank: 4 },
  "no-data": { label: "No data", tone: "slate", rank: 5 },
};
