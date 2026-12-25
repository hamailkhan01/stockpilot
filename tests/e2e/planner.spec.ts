import { expect, test, type Page } from "@playwright/test";
import { ITEMS_TEMPLATE, USAGE_TEMPLATE } from "../../src/lib/csv";

async function open(page: Page, sample: string) {
  await page.goto(`/app?sample=${sample}`);
  await expect(page.getByTestId("results")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-ready", "1");
}

test.beforeEach(async ({ page }) => {
  await page.goto("/app");
  await page.evaluate(() => localStorage.clear());
});

test("landing page opens the restaurant sample with an urgent briefing", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Try it with a sample business" }).click();
  await expect(page.getByTestId("results")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Saffron Table" })).toBeVisible();
  await expect(page.getByTestId("briefing")).toContainText("Urgent");
  await expect(page.getByTestId("agent-trace").locator("li")).toHaveCount(6);
});

test("item detail explains the order with charts and tested methods", async ({ page }) => {
  await open(page, "saffron-table");
  await page.getByRole("tab", { name: /Items/ }).click();
  const detail = page.getByTestId("item-detail");
  await expect(detail).toContainText("express delivery");
  await expect(detail.getByRole("img", { name: /Usage history and 28-day forecast/ })).toBeVisible();
  await expect(detail.getByRole("img", { name: /Projected stock/ })).toBeVisible();
  await expect(detail).toContainText("Methods tested on the last 14 days");
  await page.locator("tr[data-sku=CORIANDER]").click();
  await expect(page.getByTestId("item-detail")).toContainText("full case");
});

test("approve a purchase order and keep it approved after a reload", async ({ page }) => {
  await open(page, "st-aurelia");
  await page.getByRole("tab", { name: /Purchase orders/ }).click();
  const po = page.getByTestId("purchase-order").first();
  await po.getByRole("button", { name: "Show email to supplier" }).click();
  await expect(po.getByTestId("po-email")).toContainText("Please confirm quantities");
  await po.getByRole("button", { name: "Approve order" }).click();
  await expect(po).toHaveAttribute("data-approved", "true");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect((await download).suggestedFilename()).toMatch(/^purchase-orders-\d{4}-\d{2}-\d{2}\.csv$/);
  await page.reload();
  await page.getByRole("tab", { name: /Purchase orders/ }).click();
  await expect(page.getByTestId("purchase-order").first()).toHaveAttribute("data-approved", "true");
});

test("the factory's budget cap holds back non-critical lines", async ({ page }) => {
  await open(page, "northfield");
  await expect(page.getByTestId("briefing")).toContainText("held back");
  await page.getByRole("tab", { name: /Purchase orders/ }).click();
  await expect(page.getByText("held back: budget").first()).toBeVisible();
  await page.getByLabel("Budget").fill("");
  await page.getByLabel("Budget").blur();
  await expect(page.getByTestId("briefing")).not.toContainText("held back");
});

test("what-if: more demand raises planned spend", async ({ page }) => {
  await open(page, "st-aurelia");
  const before = await page.locator("text=Spend this round").locator("..").locator("div").nth(1).innerText();
  await page.getByLabel("Demand change percent").fill("40");
  await expect(page.getByText("Demand change: +40%")).toBeVisible();
  await expect(page.locator("text=Spend this round").locator("..").locator("div").nth(1)).not.toHaveText(before);
});

test("upload your own CSVs, and see line-numbered errors for bad ones", async ({ page }) => {
  await page.goto("/app");
  await page.getByText("Upload your own data").click();
  await page.getByLabel("Business name").fill("Corner Bakery");
  await page.getByLabel("Items CSV").setInputFiles({ name: "items.csv", mimeType: "text/csv", buffer: Buffer.from(ITEMS_TEMPLATE) });
  await page.getByLabel("Usage CSV").setInputFiles({ name: "usage.csv", mimeType: "text/csv", buffer: Buffer.from(USAGE_TEMPLATE) });
  await page.getByRole("button", { name: "Plan my stock" }).click();
  await expect(page.getByRole("heading", { name: "Corner Bakery" })).toBeVisible();
  await expect(page.getByText("Your business")).toBeVisible();
  await page.getByLabel("Items CSV").setInputFiles({ name: "bad.csv", mimeType: "text/csv", buffer: Buffer.from("sku,name,unit,supplier,unit_cost,lead_time_days,on_hand\nA,Apple,kg,Farm,abc,2,10\n") });
  await page.getByRole("button", { name: "Plan my stock" }).click();
  await expect(page.getByTestId("plan-error")).toContainText("Line 2: unit_cost must be a number");
});

test("data checks list what was cleaned", async ({ page }) => {
  await open(page, "saffron-table");
  await page.getByRole("tab", { name: /Data checks/ }).click();
  await expect(page.getByTestId("issues")).toContainText("ran out on 4 days");
  await expect(page.getByTestId("issues")).toContainText("capped");
});

test("works on a phone-sized screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "northfield");
  await page.getByRole("tab", { name: /Purchase orders/ }).click();
  await expect(page.getByTestId("purchase-order").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("docs link to the OpenAPI schema and templates", async ({ page, request }) => {
  await page.goto("/docs");
  await expect(page.getByRole("heading", { name: "POST /api/v1/plan" })).toBeVisible();
  expect((await (await request.get("/api/v1/openapi.json")).json()).info.title).toBe("StockPilot API");
  expect(await (await request.get("/api/v1/templates/usage.csv")).text()).toContain("date,sku,qty");
});
