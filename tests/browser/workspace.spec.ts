import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const preview = (process.env.CRM_PREVIEW_URL??"http://127.0.0.1:3287/crm");
test("private entry redirects to sign in, and a missing link can be retried", async ({
  page,
}) => {
  await page.goto("/crm");
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/auth/callback");
  await expect(page.getByRole("status")).toContainText("expired");
  await page.getByRole("button", { name: "Email link", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Send sign-in link" }),
  ).toBeVisible();
});
test("record search, shortcut keys, notifications, settings and role navigation", async ({
  page,
}) => {
  await page.goto(preview);
  await expect(
    page.getByRole("heading", { name: "Today", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByLabel("Find a record or page").fill("Riley");
  await expect(page.getByRole("button", { name: /Riley Stone/ })).toBeVisible();
  await page.getByLabel("Find a record or page").press("Enter");
  await expect(page.getByRole("dialog", { name: "Riley Stone" })).toContainText(
    "Demo Rep",
  );
  await page.keyboard.press("Escape");
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog")).toHaveAccessibleName(
    "Keyboard shortcuts",
  );
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Notifications", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("No new notifications");
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByLabel("Calling name").fill("Alex");
  await page.getByLabel("Row spacing").selectOption("comfortable");
  await page.getByRole("button", { name: "Save settings" }).click();
  await page.reload();
  await expect(page.getByLabel("Calling name")).toHaveValue("Alex");
  await expect(page.getByLabel("Row spacing")).toHaveValue("comfortable");
  await page.getByLabel("Preview view").selectOption("manager");
  await expect(
    page.getByRole("heading", { name: "Command center", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Live floor" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Focus mode", exact: true }),
  ).toHaveCount(0);
});
for (const width of [1440, 1280])
  for (const theme of ["paper", "night"]) {
    test("Stage 2 review " + width + " " + theme, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(preview);
      const shot = async (name: string) => {
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.allSettled(
            document.getAnimations().map((a) => a.finished),
          );
        });
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        const audit = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(
          audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
        ).toEqual([]);
        await page.screenshot({
          path:
            "design/qa/stage-2/" + name + "-" + theme + "-" + width + ".png",
        });
      };
      for (const role of ["signin", "bde", "manager"]) {
        await page.getByLabel("Preview view").selectOption(role);
        if ((await page.locator("html").getAttribute("data-theme")) !== theme)
          await page.getByRole("button", { name: "Switch theme" }).click();
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await shot(role);
      }
      await page.keyboard.press("Control+k");
      await page.getByLabel("Find a record or page").fill("Ridgeline");
      await expect(
        page.getByRole("button", { name: /Company.*EP-0001/ }),
      ).toBeVisible();
      await shot("search");
      await page.keyboard.press("Escape");
      await page.getByRole("link", { name: "Settings", exact: true }).click();
      await shot("settings");
    });
  }
