import { z } from "zod";

export const SettingsSchema = z
  .object({
    horizonDays: z.number().int().min(14).max(90),
    serviceLevel: z.number().min(0.5).max(0.999),
    criticalServiceLevel: z.number().min(0.5).max(0.9999),
    reviewDays: z.number().int().min(1).max(30),
    budget: z.number().min(0).max(100_000_000).nullable(),
    demandChangePct: z.number().min(-90).max(300),
    leadTimeDelayDays: z.number().int().min(0).max(60),
  })
  .partial();

export const PlanSchema = z
  .object({
    sample: z.string().max(40).optional(),
    itemsCsv: z.string().max(1_000_000).optional(),
    usageCsv: z.string().max(4_000_000).optional(),
    name: z.string().trim().max(80).optional(),
    asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    settings: SettingsSchema.optional(),
  })
  .refine((b) => Boolean(b.sample) !== Boolean(b.itemsCsv && b.usageCsv), { message: "Send either a sample id, or both itemsCsv and usageCsv", path: ["sample"] });
