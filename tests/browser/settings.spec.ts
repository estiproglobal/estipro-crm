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
  await expect(page.getByText(/^Target for \w+ \d{4} saved\.$/)).toBeVisible();
  // Next month can be set ahead (QA 11 Dec), and the choice stays after saving.
  await page.getByRole("button", { name: /^Target month, / }).click();
  await page.getByRole("listbox").getByRole("option").nth(1).click();
  const nextName = (await page
    .getByRole("button", { name: /^Target month, / })
    .getAttribute("aria-label"))!.replace("Target month, ", "");
  await expect(
    money.getByRole("heading", { name: nextName + ", money paid" }),
  ).toBeVisible();
  await money.getByLabel("Team total, USD").fill("7000");
  await money.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByText("Target for " + nextName + " saved."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Target month, " + nextName }),
  ).toBeVisible();
  await expect(money.getByLabel("Team total, USD")).toHaveValue("7000");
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

test("admin writes a call script, changes a timing and sets a target for one BDE", async ({
  page,
}) => {
  await open(page);
  await section(page, "Templates and call scripts");
  const editor = page.getByRole("region", {
    name: "Templates and call scripts",
  });
  await editor.getByRole("button", { name: "New script or template" }).click();
  const form = page.getByRole("form", { name: "New script or template" });
  await form.getByLabel("Name", { exact: true }).fill("Samples call");
  await form.getByRole("button", { name: "Stage, Any stage" }).click();
  await page.getByRole("option", { name: "Samples sent" }).click();
  await form
    .getByRole("textbox", { name: "Script" })
    .fill("Hi {first_name}, this is {calling_name}. Did the samples arrive?");
  await page.screenshot({ path: folder + "/settings-templates-1440.png" });
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Samples call saved.")).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Samples call" }),
  ).toContainText("Samples sent");
  // A long dash is refused with the reason.
  await page.getByRole("button", { name: "Edit Samples call" }).click();
  await page
    .getByRole("form", { name: "Edit Samples call" })
    .getByRole("textbox", { name: "Script" })
    .fill("Hi \u2014 there");
  await page
    .getByRole("form", { name: "Edit Samples call" })
    .getByRole("button", { name: "Save" })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Take out the long dashes",
  );

  await section(page, "Follow-up timings");
  const price = page.getByRole("group", { name: "Price chase" });
  const day = price.getByLabel("Step 2, Follow up on the price: day");
  await expect(day).toHaveValue("3");
  await day.fill("9");
  await price
    .getByRole("button", { name: "Save Step 2, Follow up on the price" })
    .click();
  await expect(page.getByRole("alert")).toHaveText(
    "This step cannot come after the step below it",
  );
  await price.getByLabel("Step 2, Follow up on the price: day").fill("4");
  await page.screenshot({ path: folder + "/settings-timings-1440.png" });
  await price
    .getByRole("button", { name: "Save Step 2, Follow up on the price" })
    .click();
  await expect(page.getByText("Timing saved.")).toBeVisible();
  await expect(
    page
      .getByRole("group", { name: "Price chase" })
      .getByLabel("Step 2, Follow up on the price: day"),
  ).toHaveValue("4");

  await section(page, "Targets");
  const reps = page.getByRole("group", { name: "Money paid, per BDE" });
  await reps.getByLabel("Target for Demo Rep, USD").fill("2500");
  await reps
    .getByRole("listitem")
    .filter({ hasText: "Demo Rep" })
    .getByRole("button", { name: "Save" })
    .click();
  await expect(page.getByText("Target for Demo Rep saved.")).toBeVisible();
  await page.getByRole("link", { name: "Command center", exact: true }).click();
  await page.getByRole("button", { name: /^BDE, / }).click();
  await page.getByRole("option", { name: "Demo Rep" }).click();
  await expect(
    page.getByRole("region", { name: "Numbers for the period" }),
  ).toContainText("of $2,500 target");
});

test("admin exports a list, sees it in the audit log, and sees the backup line", async ({
  page,
}) => {
  await open(page);
  await expect(
    page
      .getByRole("region", { name: "Users" })
      .getByRole("button", { name: "Invite a person" }),
  ).toBeVisible();
  await section(page, "Export");
  const down = page.waitForEvent("download");
  await page
    .getByRole("region", { name: "Export" })
    .getByRole("button", { name: "Companies", exact: true })
    .click();
  const file = await down;
  expect(file.suggestedFilename()).toMatch(
    /^estipro-crm-companies-\d{4}-\d{2}-\d{2}\.csv$/,
  );
  await expect(page.getByRole("region", { name: "Export" })).toContainText(
    /Companies: \d+ rows exported\./,
  );
  await page.screenshot({ path: folder + "/settings-export-1440.png" });
  await section(page, "Audit log");
  await expect(page.getByRole("region", { name: "Audit log" })).toContainText(
    "Companies exported",
  );
  await section(page, "Backups");
  await expect(page.getByRole("region", { name: "Backups" })).toContainText(
    "Last backup: none recorded yet",
  );
});
