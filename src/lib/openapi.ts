export function openapi(serverUrl: string) {
  const err = { $ref: "#/components/schemas/Error" };
  return {
    openapi: "3.1.0",
    info: {
      title: "StockPilot API",
      version: "1.0.0",
      description: "AI inventory agent for restaurants, factories and hospitals. It checks usage data, forecasts demand (four methods, backtested), plans safety stock and reorder points, and drafts purchase orders that a reviewer checks against case packs, minimum orders, shelf life, storage and budget. Nothing is sent to suppliers automatically. Requests are rate-limited per IP; bodies up to about 4 MB.",
    },
    servers: [{ url: serverUrl }],
    paths: {
      "/api/v1/plan": {
        post: {
          summary: "Plan stock and draft purchase orders",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    sample: { type: "string", enum: ["saffron-table", "northfield", "st-aurelia"] },
                    itemsCsv: { type: "string", description: "Items CSV (see /api/v1/templates/items.csv)" },
                    usageCsv: { type: "string", description: "Daily usage CSV (see /api/v1/templates/usage.csv)" },
                    name: { type: "string" },
                    asOf: { type: "string", format: "date", description: "Plan date for samples (default today)" },
                    settings: {
                      type: "object",
                      properties: {
                        horizonDays: { type: "integer", minimum: 14, maximum: 90 },
                        serviceLevel: { type: "number", example: 0.95 },
                        criticalServiceLevel: { type: "number", example: 0.99 },
                        reviewDays: { type: "integer", description: "Days between order rounds" },
                        budget: { type: ["number", "null"] },
                        demandChangePct: { type: "number", description: "What-if: change all forecasts by this %" },
                        leadTimeDelayDays: { type: "integer", description: "What-if: add days to every lead time" },
                      },
                    },
                  },
                },
                example: { sample: "st-aurelia", settings: { demandChangePct: 20 } },
              },
            },
          },
          responses: {
            "200": { description: "Data issues, forecasts, item plans, purchase orders, briefing and agent trace" },
            "400": { description: "Invalid body or CSV (problems listed with line numbers)", content: { "application/json": { schema: err } } },
            "429": { description: "Rate limited", content: { "application/json": { schema: err } } },
          },
        },
      },
      "/api/v1/samples": { get: { summary: "List sample businesses", responses: { "200": { description: "Samples" } } } },
      "/api/v1/templates/{file}": { get: { summary: "Download a CSV template", parameters: [{ name: "file", in: "path", required: true, schema: { type: "string", enum: ["items.csv", "usage.csv"] } }], responses: { "200": { description: "CSV" } } } },
      "/api/v1/health": { get: { summary: "Status", responses: { "200": { description: "Status" } } } },
    },
    components: { schemas: { Error: { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" }, requestId: { type: "string" }, details: {} } } } } } },
  };
}
