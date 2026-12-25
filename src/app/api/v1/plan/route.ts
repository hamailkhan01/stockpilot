import { runPlan } from "@/lib/agents/orchestrator";
import { ApiError, api, preflight, readJson } from "@/lib/api";
import { businessFromCsv } from "@/lib/csv";
import { sampleBusiness } from "@/lib/samples";
import { PlanSchema } from "@/lib/schemas";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Forecasts usage, plans stock and drafts purchase orders for a sample business or uploaded CSVs. */
export const POST = api(
  async (req) => {
    const body = PlanSchema.parse(await readJson(req, 4_400_000));
    const business = body.sample ? sampleBusiness(body.sample, body.asOf) : businessFromCsv(body.itemsCsv!, body.usageCsv!, body.name || "My business");
    if (!business) throw new ApiError(400, "unknown_sample", `Unknown sample "${body.sample}".`);
    business.settings = { ...business.settings, ...body.settings };
    return runPlan(business);
  },
  { limit: 30, bucket: "plan" },
);
export const OPTIONS = preflight;
