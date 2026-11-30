import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const url = process.env.CRM_PREVIEW_URL ?? "http://127.0.0.1:3287/crm";
const queue = (page: Page) => page.getByRole("heading", { name: /Your queue/ });
async function go(page: Page) {
  await page.goto(url + "#today");
  await expect(queue(page)).toBeVisible({ timeout: 20000 });
}
async function shot(page: Page, screen: string, theme: string, width: number) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    await Promise.allSettled(document.getAnimations().map((a) => a.finished));
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "design/qa/stage-5/" + screen + "-" + theme + "-" + width + ".png",
  });
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
}
for (const width of [1440, 1280])
  for (const theme of ["paper", "night"]) {
    test(
      "Queue, focus and callback in " + theme + " at " + width,
      async ({ page }) => {
        test.setTimeout(90000);
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript(() => {
          Object.defineProperty(window, "Notification", {
            value: class {
              static permission = "granted";
              constructor(t: string) {
                document.documentElement.dataset.desktopNotice = t;
              }
            },
          });
        });
        await go(page);
        if ((await page.locator("html").getAttribute("data-theme")) !== theme)
          await page.getByRole("button", { name: "Switch theme" }).click();
        await shot(page, "today", theme, width);
        await page.keyboard.press("f");
        await expect(page.locator(".focusRecord")).toBeVisible();
        await shot(page, "focus", theme, width);
        await page.keyboard.press("Escape");
        await expect(queue(page)).toBeVisible();
        const mesa = page
          .locator(".queueRow")
          .filter({ hasText: "Mesa Panelworks" });
        await mesa.focus();
        await page.keyboard.press("Shift+s");
        await page.getByRole("button", { name: "Pick date" }).click();
        const next = new Date(Date.now() + 5 * 60000),
          timeZone = "America/Phoenix";
        await page.getByLabel("Due date", { exact: true }).fill(
          new Intl.DateTimeFormat("en-CA", {
            timeZone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(next),
        );
        await page.getByLabel("Local callback time").fill(
          new Intl.DateTimeFormat("en-GB", {
            timeZone,
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
          }).format(next),
        );
        await page.getByRole("button", { name: /Save snooze/ }).click();
        await expect(page.locator(".callbackAlert")).toContainText(
          "Upcoming callback",
          { timeout: 20000 },
        );
        await expect(page.locator("html")).toHaveAttribute(
          "data-desktop-notice",
          "Upcoming callback",
        );
        await shot(page, "callback", theme, width);
        await page.getByRole("button", { name: "Open callback" }).click();
        await expect(page.locator(".focusRecord h2")).toHaveText(
          "Mesa Panelworks",
        );
      },
    );
  }
test("Rep clears triage, files a call and logs a follow-up with the keyboard", async ({
  page,
}) => {
  await go(page);
  await page
    .locator(".railLine")
    .filter({ hasText: "Cedar Sitework" })
    .getByRole("button")
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Purpose").fill("Confirm the next bid date");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.locator(".railLine").filter({ hasText: "Cedar Sitework" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "File", exact: true }).click();
  await dialog.getByLabel("Company").selectOption({ label: "Cedar Sitework" });
  await dialog.getByLabel("Call outcome").selectOption({ index: 1 });
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "File", exact: true }),
  ).toHaveCount(0);
  const row = page.locator(".queueRow").filter({ hasText: "Mesa Panelworks" });
  await row.focus();
  await page.keyboard.press("l");
  await expect(page.locator(".focusRecord h2")).toHaveText("Mesa Panelworks");
  await page.locator('[data-work-tab="call"]').focus();
  await page.keyboard.press("1");
  await page.keyboard.press("Control+Enter");
  await expect(queue(page)).toBeVisible();
  await page.getByRole("button", { name: /Done today/ }).click();
  await expect(
    page
      .locator(".queueGroup")
      .filter({ has: page.getByRole("button", { name: /Done today/ }) }),
  ).toContainText("Mesa Panelworks");
});
test("Small screen fits and filters can show an empty queue", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await go(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByText("Filters", { exact: true }).click();
  await page.getByLabel("Queue campaign").selectOption("design");
  await page.getByLabel("Queue stage").selectOption("samples_sent");
  await expect(page.locator(".queueRow")).toHaveCount(0);
});
test("Focus saves the next step and advances from the keyboard", async ({
  page,
}) => {
  await go(page);
  await page.keyboard.press("f");
  const title = page.locator(".focusRecord h2");
  await expect(title).toBeVisible();
  const first = await title.innerText();
  await expect(page.locator('[data-work-tab="call"]')).toBeFocused();
  const start = Date.now();
  await page.keyboard.press("1");
  await page.keyboard.type("Confirmed the review date.");
  await page.keyboard.press("Control+Enter");
  await expect(page.locator(".focusToolbar")).toContainText("1 of");
  await expect(title.filter({ hasText: first })).toHaveCount(0);
  const elapsed = Date.now() - start;
  expect(elapsed).toBeLessThan(10000);
  console.log(
    "Keyboard log and advance: " + (elapsed / 1000).toFixed(2) + " seconds.",
  );
  await page.keyboard.press("Escape");
  await expect(queue(page)).toBeVisible();
});
