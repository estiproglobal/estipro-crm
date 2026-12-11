// Stage 7D (PLAN-7): Reports v1 for admins, clicked through in the demo.
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
const root = process.env.CRM_PREVIEW_URL ?? "http://127.0.0.1:3287/crm";
const folder = "design/qa/stage-7d";
mkdirSync(folder, { recursive: true });
async function open(page: Page) {
  await page.goto(root);
  await page.getByLabel("Preview view").selectOption("manager");
  await page.getByRole("link", { name: "Reports", exact: true }).click();
  await expect(page.getByRole("region", { name: "Funnel by BDE" })).toBeVisible();
}
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true }).click();

test("admin reads the six reports and they fit the screen", async ({ page }) => {
  await open(page);
  const funnel = page.getByRole("region", { name: "Funnel by BDE" });
  await expect(funnel.getByRole("row", { name: /Demo Rep/ })).toBeVisible();
  await expect(funnel.getByRole("row", { name: /Team/ })).toBeVisible();
  await page.screenshot({ path: folder + "/reports-funnel-1440.png" });
  const audit = await new AxeBuilder({ page }).analyze();
  expect(audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await tab(page, "Activity");
  await expect(page.getByRole("region", { name: "Activity by BDE" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Best calling hours" })).toBeVisible();
  await page.screenshot({ path: folder + "/reports-activity-1440.png" });

  await tab(page, "Follow-up discipline");
  await expect(page.getByRole("region", { name: "Follow-up discipline" }).getByRole("row", { name: /Demo Rep/ })).toBeVisible();
  await page.screenshot({ path: folder + "/reports-discipline-1440.png" });

  await tab(page, "Money");
  await expect(page.getByRole("region", { name: "Paid by month" }).getByRole("row")).toHaveCount(6);
  await expect(page.getByRole("region", { name: "Won, not paid yet" })).toContainText("Over 30 days");
  await page.screenshot({ path: folder + "/reports-money-1440.png" });

  await tab(page, "Time in stage");
  await expect(page.getByRole("region", { name: "Time in stage" })).toContainText("Plans received to Price sent");

  await tab(page, "Loss reasons");
  await expect(page.getByRole("region", { name: "Why jobs were lost" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Why companies were closed" })).toBeVisible();
});

test("admin filters by BDE, exports a report and finds it in the audit log", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /^BDE, / }).click();
  await page.getByRole("option", { name: "Demo Rep" }).click();
  const funnel = page.getByRole("region", { name: "Funnel by BDE" });
  await expect(funnel.getByRole("row", { name: /Second Rep/ })).toHaveCount(0);
  await expect(funnel.getByRole("row", { name: /Demo Rep/ })).toBeVisible();
  const down = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export this report" }).click();
  expect((await down).suggestedFilename()).toMatch(/^estipro-crm-report-funnel-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv$/);
  await expect(page.getByText("1 row exported.")).toBeVisible();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: "Audit log", exact: true }).click();
  await expect(page.getByRole("region", { name: "Audit log" })).toContainText("Funnel report exported");
});

test("a BDE has no Reports page", async ({ page }) => {
  await page.goto(root);
  await expect(page.getByRole("link", { name: "Reports", exact: true })).toHaveCount(0);
});
