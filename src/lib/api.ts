import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { CsvError } from "./csv";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

const windows = new Map<string, number[]>();
/** Sliding one-minute window per client IP and bucket. Per server instance, which is fine for a demo. */
export function take(bucket: string, limit: number, now = Date.now()) {
  const list = (windows.get(bucket) ?? []).filter((t) => now - t < 60_000);
  const allowed = list.length < limit;
  if (allowed) list.push(now);
  windows.set(bucket, list);
  if (windows.size > 10_000) windows.clear();
  const resetIn = list.length ? Math.max(1, Math.ceil((60_000 - (now - list[0])) / 1000)) : 60;
  return { allowed, remaining: Math.max(0, limit - list.length), resetIn };
}
export const resetRateLimits = () => windows.clear();

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-expose-headers": "x-request-id, x-ratelimit-limit, x-ratelimit-remaining, retry-after",
};

type Handler = (req: Request, ctx: { requestId: string }) => Promise<unknown>;

/**
 * Wraps a route: request id, CORS, per-IP rate limit, and one JSON shape for success ({ data }) and
 * errors ({ error: { code, message, requestId } }).
 */
export function api(handler: Handler, opts: { limit?: number; bucket?: string } = {}) {
  return async (req: Request): Promise<Response> => {
    const requestId = req.headers.get("x-request-id")?.slice(0, 64) || `req_${randomUUID().slice(0, 12)}`;
    const headers: Record<string, string> = { ...CORS, "x-request-id": requestId, "cache-control": "no-store" };
    const err = (status: number, code: string, message: string, details?: unknown) => NextResponse.json({ error: { code, message, requestId, ...(details ? { details } : {}) } }, { status, headers });
    try {
      if (opts.limit) {
        const limit = Number(process.env.RATE_LIMIT_PER_MINUTE) || opts.limit;
        const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
        const r = take(`${opts.bucket ?? "api"}:${ip}`, limit);
        headers["x-ratelimit-limit"] = String(limit);
        headers["x-ratelimit-remaining"] = String(r.remaining);
        if (!r.allowed) {
          headers["retry-after"] = String(r.resetIn);
          return err(429, "rate_limited", `Too many requests: the limit is ${limit} per minute. Try again in ${r.resetIn}s.`);
        }
      }
      const data = await handler(req, { requestId });
      return NextResponse.json({ data }, { headers });
    } catch (e) {
      if (e instanceof ApiError) return err(e.status, e.code, e.message, e.details);
      if (e instanceof CsvError) return err(400, "invalid_csv", e.message, e.problems);
      if (e instanceof ZodError) return err(400, "validation_error", "The request body is invalid.", e.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
      console.error(`[${requestId}]`, e);
      return err(500, "internal_error", "Something went wrong. Quote the request id if you report it.");
    }
  };
}

export const preflight = () => new Response(null, { status: 204, headers: CORS });

export async function readJson(req: Request, maxBytes = 20_000): Promise<unknown> {
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) throw new ApiError(415, "unsupported_media_type", "Send JSON with Content-Type: application/json.");
  const raw = await req.text();
  if (raw.length > maxBytes) throw new ApiError(413, "payload_too_large", "The request body is too large.");
  try {
    return JSON.parse(raw);
  } catch {
    throw new ApiError(400, "invalid_json", "The body isn't valid JSON.");
  }
}
