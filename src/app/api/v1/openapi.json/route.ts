import { openapi } from "@/lib/openapi";

export const dynamic = "force-dynamic";
export function GET(req: Request) {
  return Response.json(openapi(new URL(req.url).origin), { headers: { "access-control-allow-origin": "*" } });
}
