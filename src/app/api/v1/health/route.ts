import { aiMode } from "@/lib/agents/briefing";
import { api, preflight } from "@/lib/api";

export const dynamic = "force-dynamic";
export const GET = api(async () => ({ status: "ok", briefing: aiMode(process.env) }));
export const OPTIONS = preflight;
