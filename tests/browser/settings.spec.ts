// Stage 7C part 1 (PLAN-7): Settings for admins, clicked through in the demo.
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
const root = process.env.CRM_PREVIEW_URL ?? "http://127.0.0.1:3287/crm";
const folder = "design/qa/stage-7c";
mkdirSync(folder, { recursive: true });
async function open(page: Page) {
  await page.goto(root);
  await page.getByLabel("Preview view").selectOption("manager");
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("region", { name: "Users" })).toBeVisible();
}
const section = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name, exact: true })
    .click();

test("a BDE sees only personal settings", async ({ page }) => {
  await page.goto(root);
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Personal settings" }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Settings sections" }),
  ).toHaveCount(0);
});

test("admin sets the monthly target and the Command center shows it", async ({
  page,
}) => {
  await open(page);
  await section(page, "Targets");
  const money = page.getByRole("form", { name: "Money paid this month" });
  await money.getByLabel("Team total, USD").fill("6000");
  await page.screenshot({ path: folder + "/settings-targets-1440.png" });
  await money.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Monthly target saved.")).toBeVisible();
  const daily = page.getByRole("form", { name: "Each day, per BDE" });
  await daily.getByLabel("Calls").fill("many");
  await daily.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Type a whole number from 0 to 999 for each target",
  );
  await page.getByRole("link", { name: "Command center", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Numbers for the period" }),
  ).toContainText("of $6,000 target");
});

test("admin edits a person, then deactivates them and hands the work over", async ({
  page,
}) => {
  await open(page);
  const users = page.getByRole("region", { name: "Users" });
  await users
    .getByRole("row", { name: /Demo Rep/ })
    .getByRole("button", { name: "Edit" })
    .click();
  const form = page.getByRole("form", { name: "Edit Demo Rep" });
  await form.getByLabel("Calling name").fill("Donna Parker");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Demo Rep saved.")).toBeVisible();
  await expect(users.getByRole("row", { name: /Demo Rep/ })).toContainText(
    "Donna Parker",
  );
  await users
    .getByRole("row", { name: /Demo Rep/ })
    .getByRole("button", { name: "Edit" })
    .click();
  await page
    .getByRole("form", { name: "Edit Demo Rep" })
    .getByRole("button", { name: "Deactivate" })
    .click();
  const hand = page.getByRole("group", { name: "Deactivate Demo Rep" });
  await expect(
    hand.getByRole("button", { name: "Deactivate and hand over" }),
  ).toBeDisabled();
  await hand.getByRole("button", { name: "Second Rep", exact: true }).click();
  await expect(hand).toContainText("Second Rep gets");
  await hand.scrollIntoViewIfNeeded();
  await page.screenshot({ path: folder + "/settings-users-1440.png" });
  await hand.getByRole("button", { name: "Deactivate and hand over" }).click();
  await expect(
    page.getByText("Demo Rep is deactivated and the work is handed over."),
  ).toBeVisible();
  const row = users.getByRole("row", { name: /Demo Rep/ });
  await expect(row).toContainText("Deactivated");
  await expect(row.getByRole("cell").nth(5)).toHaveText("0");
  await expect(row.getByRole("button", { name: "Reactivate" })).toBeVisible();
});

test("admin changes commission, stage percentages, a list and a sample set", async ({
  page,
}) => {
  await open(page);
  await section(page, "Commission");
  const rule = page.getByRole("form", { name: "Commission rule" });
  await expect(rule).toContainText("A BDE earns PKR 20,000 once $1,000");
  await rule.getByLabel("At the line, PKR").fill("25000");
  await rule.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Commission rule saved.")).toBeVisible();
  await expect(
    page.getByRole("form", { name: "Commission rule" }),
  ).toContainText("PKR 25,000");
  await section(page, "Stage percentages");
  const stages = page.getByRole("form", {
    name: "Stage percentages and default job value",
  });
  await expect(stages.getByLabel("Price sent, percent")).toHaveValue("55");
  await stages.getByLabel("Price sent, percent").fill("60");
  await stages.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Stage percentages saved.")).toBeVisible();
  await section(page, "Lists");
  const add = page.getByRole("form", { name: "Add a choice" });
  await add.getByLabel("New choice").fill("A test choice");
  await add.getByRole("button", { name: "Add" }).click();
  await expect(page.getByText("A test choice added.")).toBeVisible();
  const item = page.getByRole("listitem").filter({ hasText: "A test choice" });
  await item.getByRole("button", { name: "Switch off" }).click();
  await expect(item).toContainText("Off");
  await section(page, "Sample sets");
  await expect(
    page
      .getByRole("region", { name: "Sample sets" })
      .getByRole("listitem")
      .first(),
  ).toBeVisible();
  await section(page, "Audit log");
  await expect(page.getByRole("region", { name: "Audit log" })).toContainText(
    "Commission rule",
  );
  await page.screenshot({ path: folder + "/settings-audit-1440.png" });
});
