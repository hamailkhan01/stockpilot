import { api, preflight } from "@/lib/api";
import { SAMPLES } from "@/lib/samples";

export const GET = api(async () => SAMPLES);
export const OPTIONS = preflight;
