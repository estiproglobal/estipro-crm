import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const preview =
  (process.env.CRM_PREVIEW_URL ?? "http://127.0.0.1:3287/crm") + "#companies";
for (const width of [1440, 1280])
  for (const theme of ["light"]) {
    test(
      "Company directory, duplicate and record review " + width + " " + theme,
      async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(preview);
        await expect(
          page.getByRole("heading", { name: "Company directory" }),
        ).toBeVisible();
        const shot = async (name: string) => {
          await page.evaluate(() => document.fonts.ready.then(() => true));
          expect(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          ).toBe(true);
          const audit = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(
            audit.violations.map((x) => [x.id, x.nodes.map((n) => n.target)]),
          ).toEqual([]);
          await page.screenshot({
            path:
              "design/qa/stage-3/" + name + "-" + theme + "-" + width + ".png",
          });
        };
        await shot("companies");
        await page.keyboard.press("n");
        await page
          .getByLabel("Company name", { exact: true })
          .fill("Northgate Glazing LLC");
        await expect(page.getByText("Existing company found")).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Create prospect" }),
        ).toBeDisabled();
        await shot("duplicate");
        await page.keyboard.press("Escape");
        await page
          .getByRole("link", { name: "Ridgeline Drywall & Acoustics" })
          .click();
        await expect(
          page.locator(".personRow").getByText("Riley Stone"),
        ).toBeVisible();
        await shot("record");
        await page.getByRole("button", { name: "Edit Riley Stone" }).click();
        await shot("edit-contact");
        await page.keyboard.press("Escape");
        await page.locator(".backLink").click();
        await page
          .getByRole("button", { name: "Filters", exact: true })
          .click();
        await page.getByLabel("Search companies").fill("No such fixture");
        await expect(page.getByText("No matching companies")).toBeVisible();
        await shot("filters");
      },
    );
  }
test("capture, contact editing, saved views, read-only ownership and pool claim", async ({
  page,
}) => {
  await page.goto(preview);
  await expect(page.getByText("Company directory")).toBeVisible();
  await page.keyboard.press("n");
  const form = page.getByRole("dialog", { name: "New prospect" });
  await form.getByLabel("Company name").fill("Review Builders");
  await form.getByLabel("First name").fill("Sam");
  await form.getByLabel("Last name").fill("Snow");
  await form.getByLabel("Email", { exact: true }).fill("sam@review.example");
  await form.getByRole("button", { name: /^State, / }).click();
  await page.getByRole("option", { name: "NY", exact: true }).click();
  await form
    .getByRole("group", { name: "Sample sets" })
    .getByRole("button")
    .first()
    .click();
  await form.getByRole("button", { name: "Create prospect" }).click();
  await expect(
    page.getByRole("heading", { name: "Review Builders", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".personRow").getByText("Sam Snow")).toBeVisible();
  await page.getByRole("button", { name: "Edit Sam Snow" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Owner");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".personRow")).toContainText("Owner");
  await page.reload();
  await expect(page.locator(".personRow")).toContainText("Owner");
  await page
    .getByRole("link", { name: "Companies", exact: true })
    .last()
    .click();
  await page.getByLabel("Search companies").fill("Review Builders");
  await page.getByRole("button", { name: "Save view", exact: true }).click();
  await page.getByLabel("View name").fill("Review prospects");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Save view" })
    .click();
  await expect(
    page.getByRole("button", { name: "Company view, Review prospects" }),
  ).toBeVisible();
  // Another BDE's company is not in any list (decision 109). The duplicate guard is the one
  // place it shows, by name and owner only, with "Ask for it".
  await expect(
    page.getByRole("link", { name: "Northgate Glazing" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: /^Company view, / }).click();
  await expect(
    page.getByRole("option", { name: "All companies", exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("n");
  await page
    .getByLabel("Company name", { exact: true })
    .fill("Northgate Glazing LLC");
  await expect(page.getByText("Existing company found")).toBeVisible();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Open record" })).toHaveCount(
    0,
  );
  await dialog.getByRole("button", { name: "Ask for it" }).click();
  await expect(
    page.getByText("Ownership request sent to management."),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Company view, / }).click();
  await page.getByRole("option", { name: "Pool", exact: true }).click();
  await page.getByRole("link", { name: "Fieldstone Concrete" }).click();
  await page.getByRole("button", { name: "Claim", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Edit company" }),
  ).toBeVisible();
  await expect(
    page.getByText("Call / Introduce estimating services"),
  ).toBeVisible();
  await page.getByLabel("Preview view").selectOption("manager");
  await page.getByRole("link", { name: "Inbox", exact: true }).click();
  await expect(
    page.getByText("Demo Rep requested Northgate Glazing"),
  ).toBeVisible();
});
