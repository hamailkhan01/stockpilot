# StockPilot: AI inventory agent for restaurants, factories and hospitals

Running out costs sales, patients and production time. Over-ordering ties up cash and fills the bin with spoiled stock. StockPilot is a team of agents that reads a business's usage history, forecasts what it will need and warns before anything runs out. It drafts purchase orders that respect case packs, minimum orders, shelf life, storage space and the budget. **The manager approves every order. Nothing is sent to a supplier automatically.**

**Live demo:** https://stockpilot-sve6.vercel.app

![Restaurant overview with the morning briefing](docs/screenshots/overview.png)

## Three industries, one planner

| Sample (fictional) | What makes it hard |
|---|---|
| 🍽️ **Saffron Table** (restaurant) | Perishables with 3–10 day shelf lives, weekend rushes, next-day deliveries, a stockout that hides real demand, a one-off catering spike |
| 🏭 **Northfield Components** (factory) | Raw materials with 2–4 week lead times, no weekend usage, a new contract pushing steel demand up, minimum orders, a purchasing budget |
| 🏥 **St. Aurelia General** (hospital supply room) | Critical supplies with a 99.5% target, flu-season trends, fixed case packs |

Businesses can also upload their own data as two CSV files (items and daily usage). Templates are included, and every error is reported with its line number.

## The agents

| # | Agent | What it does |
|---|---|---|
| 1 | **Data checker** | Builds one clean daily series per item. It fills missing days, adds up duplicate rows, drops negative rows and caps one-off spikes using a robust median rule. Stockout days are excluded from fitting, because recorded usage on those days understates real demand. It reports everything it changed. |
| 2 | **Forecaster** | Tries four methods per item: weekly pattern + damped trend, same-weekday average, damped Holt and exponential smoothing. It backtests each on the last 14 days (WAPE) and keeps the best. Uncertainty comes from the real errors on those held-out days. |
| 3 | **Planner** | Uses a periodic-review, order-up-to policy. Safety stock is z × σ × √(lead time + review period), with a higher target for critical items. It works out reorder points and order sizes, projects stock day by day (including open orders) and flags items that will run out before a delivery can arrive. |
| 4 | **Buyer** | Rounds orders to full cases and minimum orders, caps perishables at what can be used before they expire, and stays within storage limits. Lines are grouped into one purchase order per supplier. Under a budget cap it funds critical items and the soonest stockouts first, and never defers a critical item. |
| 5 | **Reviewer** | Checks every line (case pack, minimum order, shelf life, storage, catalog price) and every order (the supplier's minimum order value, budget, no critical item deferred) before it can be approved. |
| 6 | **Briefer** | Writes a plain-English morning summary. With an AI key the model writes it, and **every number must match the plan** or the rule-based summary is used instead. |

**What-if:** move the demand slider (−30% to +50%), add supplier delays, or change the target and budget, and every forecast, order and warning updates.

## Screenshots

| Items with forecast and stock charts | Factory orders under a budget cap |
|---|---|
| ![Items](docs/screenshots/items.png) | ![Orders](docs/screenshots/orders-budget.png) |

| Hospital item: why this order | Data checks | Mobile |
|---|---|---|
| ![Hospital item](docs/screenshots/hospital-item.png) | ![Data checks](docs/screenshots/data-checks.png) | ![Mobile](docs/screenshots/mobile.png) |

## API

Documented at `/docs` and in OpenAPI 3.1 at `/api/v1/openapi.json`.

```bash
curl -X POST https://YOUR-DEPLOYMENT/api/v1/plan -H "content-type: application/json" \
  -d '{"sample":"st-aurelia","settings":{"demandChangePct":20,"leadTimeDelayDays":2}}'
```

You can also send your own `itemsCsv` and `usageCsv` as strings. Errors share one shape (`{ "error": { "code", "message", "requestId", "details" } }`), and CSV problems come back as a list with line numbers.

## Tech stack

Next.js 15, React 19, TypeScript, Tailwind CSS 4, Zod, Vitest, Playwright, GitHub Actions. The forecasting and planning maths is written from scratch in TypeScript (no data-science libraries). The charts are hand-drawn SVG.

```
src/lib/agents/   checker, forecaster, planner, purchasing (buyer + reviewer), briefing, orchestrator
src/lib/          samples (seeded generator), csv (parser + templates), dates (UTC), api, schemas, openapi
src/app/api/v1/   plan, samples, templates/[file], health, openapi.json
src/components/   workspace: overview, items with charts, purchase orders, data checks, what-if
```

## Tests

```bash
npm run lint && npm run typecheck
npm test                              # 40 unit and API tests
npm run build && npm run test:e2e     # 9 browser tests
```

The tests cover:
- **Data cleaning:** missing days, duplicates, negative rows, spike capping and stockout days left out of the fit.
- **Forecasting:** the weekly rhythm, zero usage on closed days, trends, and short or empty histories.
- **Planning maths:** z-scores, safety stock, reorder point, case packs, minimum orders, shelf-life caps, the waste warning, storage limits, stockout-before-delivery, open orders and overstock.
- **Ordering:** budget prioritisation and the supplier's minimum order value.
- **Guards and input:** the AI number guard and its fallback, the CSV parser with line-numbered errors, and the API (validation, rate limits, templates).
- **Every day of the week:** the planted problems are checked to appear on any date, because the demo plans from today's date.

## Deploy

Import the repo in Vercel. No settings are needed. To have an AI write the briefing, optionally add `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`.

## Known limits

- The forecasts are statistical: they learn from history. They can't know about a promotion, a new menu or a hospital ward opening unless you use the demand slider.
- Supplier lead times are fixed numbers. Late deliveries can be tested with the delay slider but aren't learned from history.
- Approvals are saved in the browser, and uploads are processed for one plan and not stored. A production version would connect to the business's POS, ERP or hospital inventory system.

> Portfolio project by Hamail Khan. The sample businesses and their data are fictional.
