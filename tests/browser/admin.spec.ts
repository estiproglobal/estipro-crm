// Stage 7B (PLAN-7 section 2a): the admin actions, clicked through in the demo.
// A BDE wins a job and records the money; the admin checks it, or removes it and reopens the job.
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
const root = process.env.CRM_PREVIEW_URL ?? "http://127.0.0.1:3287/crm";
const key = (n: number) =>
  "30000000-0000-4000-8000-" + String(n).padStart(12, "0");
const record = (n: number) => root + "#companies/" + key(n);
const folder = "design/qa/stage-7b";
mkdirSync(folder, { recursive: true });

// Ridgeline Drywall (company 5, owned by the demo BDE) has "Harbor Point Medical Office" at Price sent, $450.
const job = (page: Page) =>
  page.locator(".dealSlab", { hasText: "Harbor Point Medical Office" });
async function winWithPayment(page: Page) {
  await page.goto(record(5));
  await job(page).getByRole("button", { name: "Mark won" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Payment already received").check();
  await dialog.getByLabel("Amount received, USD").fill("450");
  await dialog.getByRole("button", { name: "Mark won" }).click();
  await expect(job(page).getByText("Waiting for a check")).toBeVisible();
  // A BDE sees the payment but cannot check or remove it.
  await expect(job(page).getByRole("button", { name: "Check" })).toHaveCount(0);
  await expect(job(page).getByRole("button", { name: "Remove" })).toHaveCount(
    0,
  );
}
const asAdmin = (page: Page) =>
  page.getByLabel("Preview view").selectOption("manager");

test("admin checks a payment from the Command center and the job shows Paid", async ({
  page,
}) => {
  await winWithPayment(page);
  await asAdmin(page);
  await page.getByRole("link", { name: "Command center", exact: true }).click();
  const home = page.locator(".adminHome");
  // The home loads in one call and shows the six numbers and every block.
  await expect(
    home.getByRole("region", { name: "Numbers for the period" }),
  ).toContainText("Won, not paid yet");
  await expect(
    home.getByRole("region", { name: "Numbers for the period" }),
  ).toContainText("No target set");
  for (const name of [
    "This shift by BDE",
    "Pipeline by BDE",
    "Closest to close",
    "Funnel by BDE",
  ])
    await expect(home.getByRole("region", { name })).toBeVisible();
  const box = home.getByRole("group", { name: "Payments to check" });
  await expect(box).toContainText("Harbor Point Medical Office");
  await expect(box).toContainText("$450.00");
  await page.screenshot({
    path: folder + "/admin-home-1440.png",
    fullPage: true,
  });
  // A number opens the list of records behind it.
  const strip = home.getByRole("region", { name: "Numbers for the period" });
  await strip.getByRole("button", { name: "$450" }).click();
  let list = page.getByRole("dialog", { name: "Won, not paid yet" });
  await expect(
    list.getByRole("row", { name: /Harbor Point Medical Office/ }),
  ).toContainText("$450.00");
  await page.screenshot({ path: folder + "/admin-home-list-1440.png" });
  await list.getByRole("button", { name: "Close" }).click();
  // A BDE's name opens their follow-ups for this shift.
  await home
    .getByRole("region", { name: "This shift by BDE" })
    .getByRole("button", { name: /Demo Rep/ })
    .click();
  list = page.getByRole("dialog", { name: "Demo Rep: follow-ups this shift" });
  await expect(list.getByRole("row").nth(1)).toBeVisible();
  await list.getByRole("button", { name: "Close" }).click();
  await box.getByRole("button", { name: "Check" }).click();
  await expect(
    home.getByText(
      "Payment checked. $450.00 on Harbor Point Medical Office now counts as paid.",
    ),
  ).toBeVisible();
  await expect(box.getByRole("button", { name: "Check" })).toHaveCount(0);
  await expect(
    home.getByRole("region", { name: "Numbers for the period" }),
  ).toContainText("$450");
  // The filters reload the page's numbers: the second BDE has no jobs.
  await page.evaluate(() => scrollTo(0, 0));
  await home.getByRole("button", { name: "BDE, All 2" }).click();
  await page.getByRole("option", { name: "Second Rep" }).click();
  await expect(
    home.getByRole("region", { name: "Closest to close" }),
  ).toContainText("No open jobs.");
  await page.goto(record(5));
  await expect(job(page).getByText("Checked", { exact: true })).toBeVisible();
  await expect(job(page).getByText("Paid", { exact: true })).toBeVisible();
  // A paid job stays won: no reopen button.
  await expect(
    job(page).getByRole("button", { name: "Reopen job" }),
  ).toHaveCount(0);
});

test("admin removes a mistaken payment, reopens the job and moves it back", async ({
  page,
}) => {
  await winWithPayment(page);
  await asAdmin(page);
  await page.goto(record(5));
  await expect(job(page).getByRole("button", { name: "Check" })).toBeVisible();
  await page.screenshot({
    path: folder + "/job-payment-1440.png",
    fullPage: true,
  });
  // A won job with a payment on it cannot be reopened yet.
  await expect(
    job(page).getByRole("button", { name: "Reopen job" }),
  ).toHaveCount(0);
  await job(page).getByRole("button", { name: "Remove" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Remove payment" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Reason is needed.");
  await dialog.getByLabel("Reason").fill("Recorded on the wrong job");
  await dialog.getByRole("button", { name: "Remove payment" }).click();
  await expect(
    page.getByText("Payment removed. The BDE has been told."),
  ).toBeVisible();
  await expect(job(page).getByText("Waiting for a check")).toHaveCount(0);
  await expect(
    page
      .locator(".timeline")
      .getByText(
        /\$450\.00 removed by Demo Manager: Recorded on the wrong job/,
      ),
  ).toBeVisible();

  await job(page).getByRole("button", { name: "Reopen job" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Next step on this job")).toBeVisible();
  await dialog.getByLabel("Purpose").fill("Ask if they still want the price");
  await page.screenshot({ path: folder + "/reopen-job-1440.png" });
  await dialog.getByRole("button", { name: "Reopen", exact: true }).click();
  await expect(
    page.getByText("Job reopened with its next step."),
  ).toBeVisible();
  await expect(
    job(page).getByText("Price sent", { exact: true }),
  ).toBeVisible();

  await job(page)
    .getByRole("button", { name: "Move back to Plans received" })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Move back", exact: true })
    .click();
  await expect(
    page.getByText("Job moved back to Plans received."),
  ).toBeVisible();
  await expect(
    job(page).getByText("Plans received", { exact: true }),
  ).toBeVisible();
});

test("admin reopens a company closed as not a fit, with its next step", async ({
  page,
}) => {
  // Cobalt Mechanical (company 7) is the demo BDE's and has no job.
  await page.goto(record(7));
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Not a fit" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Outside our services" }).click();
  await dialog
    .getByRole("button", { name: /not a fit/i })
    .last()
    .click();
  await expect(
    page.getByRole("button", { name: "Reopen company" }),
  ).toHaveCount(0);
  await asAdmin(page);
  await page.goto(record(7));
  await page.getByRole("button", { name: "Reopen company" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Next step for the company")).toBeVisible();
  await dialog.getByRole("button", { name: "Reopen", exact: true }).click();
  await expect(
    page.getByText("Company reopened with its next step."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Reopen company" }),
  ).toHaveCount(0);
  await expect(
    page.locator(".timeline").getByText("Company reopened"),
  ).toBeVisible();
  await expect(page.locator(".nextFollow")).toContainText(
    "Ask what they are bidding next",
  );
});

test("admin posts a redline, the owner sees it pinned and resolves it", async ({
  page,
}) => {
  await page.goto(record(5));
  // A BDE has no redline button.
  await expect(page.getByRole("button", { name: /Add redline/ })).toHaveCount(
    0,
  );
  await asAdmin(page);
  await page.goto(record(5));
  await expect(page.locator(".coHeading h2")).toBeVisible();
  await page.keyboard.press("r");
  const box = page.getByRole("form", { name: "New redline" });
  await box.getByRole("button", { name: /Post redline/ }).click();
  await expect(box.getByRole("alert")).toHaveText("Write the redline first.");
  await box
    .getByLabel("Redline", { exact: true })
    .fill("Ask for the very next job this week, not sometime.");
  await page.screenshot({ path: folder + "/redline-new-1440.png" });
  await page.keyboard.press("Control+Enter");
  await expect(
    page.getByText("Redline posted. Demo has been told."),
  ).toBeVisible();
  const entry = page.locator(".entry.redline", {
    hasText: "Ask for the very next job this week",
  });
  await expect(entry).toBeVisible();
  await expect(
    entry.getByRole("button", { name: "Mark resolved" }),
  ).toBeVisible();
  // The owner sees it pinned and resolves it.
  await page.getByLabel("Preview view").selectOption("bde");
  await page.goto(record(5));
  await expect(entry).toBeVisible();
  await page.screenshot({
    path: folder + "/redline-pinned-1440.png",
    fullPage: true,
  });
  await entry.getByRole("button", { name: "Mark resolved" }).click();
  await expect(page.getByText("Redline resolved.")).toBeVisible();
  await expect(entry).toContainText("Resolved by Demo");
  await expect(
    entry.getByRole("button", { name: "Mark resolved" }),
  ).toHaveCount(0);
});

test("admin gets an Inbox notice for a reported payment and can pick custom dates", async ({
  page,
}) => {
  await winWithPayment(page);
  await asAdmin(page);
  await page.getByRole("link", { name: "Inbox", exact: true }).click();
  const notice = page.locator(".historyRow", { hasText: "Payment to check" });
  await expect(notice).toContainText("$450.00 on Harbor Point Medical Office");
  await expect(notice).toContainText("reported by Demo Rep");
  await expect(
    notice.getByRole("link", { name: "Open company record" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Command center", exact: true }).click();
  const home = page.locator(".adminHome");
  await home.getByRole("button", { name: "Period, This month" }).click();
  await page.getByRole("option", { name: "Custom dates" }).click();
  await home
    .getByRole("textbox", { name: "From", exact: true })
    .fill("1 Jan 2026");
  await home
    .getByRole("textbox", { name: "To", exact: true })
    .fill("31 Jan 2026");
  await home.getByRole("textbox", { name: "To", exact: true }).press("Tab");
  await expect(home.locator(".ahWhen")).toHaveText("1 Jan 2026 to 31 Jan 2026");
  await expect(
    home.getByRole("region", { name: "Funnel by BDE" }),
  ).toContainText("None yet");
});
