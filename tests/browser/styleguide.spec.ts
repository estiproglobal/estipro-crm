import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
for (const width of [1440, 1280, 390]) {
  for (const theme of ["paper", "night"]) {
    test(width + " " + theme, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(
        (t) => localStorage.setItem("guide-theme", t),
        theme,
      );
      await page.goto("/dev/styleguide");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.evaluate(() => document.fonts.ready);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      const audit = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        audit.violations.map((item) => [
          item.id,
          item.nodes.map((node) => node.target),
        ]),
      ).toEqual([]);
      await page.screenshot({
        path: "design/qa/stage-0/styleguide-" + theme + "-" + width + ".png",
        fullPage: true,
      });
    });
  }
}
test("keyboard navigation, editing, list states and theme persistence", async ({
  page,
}) => {
  await page.goto("/dev/styleguide");
  await page.keyboard.press("Tab");
  await expect(page.getByText("Skip to style guide")).toBeFocused();
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Save example" }),
  ).toBeDisabled();
  await page.getByLabel("Next step", { exact: true }).fill("Ask for drawings");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("Call saved");
  const state = page.getByLabel("Preview state");
  for (const [value, copy] of [
    ["Empty", "No follow-ups"],
    ["Loading", "Loading follow-ups"],
    ["Error", "Follow-ups could not load"],
  ]) {
    await state.selectOption(value);
    await expect(
      page.getByRole("status").filter({ hasText: copy }),
    ).toHaveCount(1);
  }
  await page.getByText("Try again").click();
  await expect(page.getByText("Northgate Glazing")).toBeVisible();
  await page.getByRole("button", { name: "Switch theme", exact: true }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
});
