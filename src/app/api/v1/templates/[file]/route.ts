import { ITEMS_TEMPLATE, USAGE_TEMPLATE } from "@/lib/csv";

export function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  return params.then(({ file }) => {
    const body = file === "items.csv" ? ITEMS_TEMPLATE : file === "usage.csv" ? USAGE_TEMPLATE : null;
    if (!body) return new Response("Not found", { status: 404 });
    return new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${file}"` } });
  });
}
