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
  for (const theme of ["light"]) {
    test(
      "Queue, follow-up view and callback in " + theme + " at " + width,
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
        await shot(page, "today", theme, width);
        // Stage 6D (decision 52): J then L opens the one-at-a-time follow-up view from the queue.
        await page.keyboard.press("j");
        await page.keyboard.press("l");
        await expect(page.locator(".focusRecord")).toBeVisible();
        await shot(page, "focus", theme, width);
        await page.keyboard.press("Escape");
        await expect(queue(page)).toBeVisible();
        const mesa = page
          .locator(".queueRow")
          .filter({ hasText: "Mesa Panelworks" });
        await mesa.focus();
        await page.keyboard.press("Shift+s");
        const next = new Date(Date.now() + 5 * 60000),
          timeZone = "America/Phoenix";
        await page.getByLabel("When", { exact: true }).fill(
          new Intl.DateTimeFormat("en-CA", {
            timeZone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(next),
        );
        await page.getByLabel(/^Their time/).fill(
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
  await dialog.getByRole("button", { name: /^Company, / }).click();
  await page
    .getByRole("option", { name: "Cedar Sitework", exact: true })
    .click();
  await dialog.getByRole("button", { name: /^Call outcome, / }).click();
  await page.getByRole("listbox").getByRole("option").first().click();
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
  await page.getByRole("button", { name: /^Queue campaign, / }).click();
  await page.getByRole("option", { name: "Design", exact: true }).click();
  // A moving page closes an open list, so bring the button into view and let the page rest first.
  await page.getByRole("button", { name: /^Queue stage, / }).scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollBy(0, 200));
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /^Queue stage, / }).click();
  await page.getByRole("option", { name: "Samples sent", exact: true }).click();
  await expect(page.locator(".queueRow")).toHaveCount(0);
});
test("Today logs a follow-up from the queue with the keyboard and returns to the queue", async ({
  page,
}) => {
  await go(page);
  // The queue's own one-at-a-time view: J, L, 1, notes, Ctrl Enter.
  await expect(
    page.getByRole("button", { name: /Start focus mode/ }),
  ).toHaveCount(0);
  await page.keyboard.press("j");
  await page.keyboard.press("l");
  const title = page.locator(".focusRecord h2");
  await expect(title).toBeVisible();
  const first = await title.innerText();
  const start = Date.now();
  await page.locator('[data-work-tab="call"]').focus();
  await page.keyboard.press("1");
  await page.keyboard.type("Confirmed the review date.");
  await page.keyboard.press("Control+Enter");
  await expect(queue(page)).toBeVisible();
  const elapsed = Date.now() - start;
  expect(elapsed).toBeLessThan(10000);
  console.log(
    "Keyboard log from Today: " + (elapsed / 1000).toFixed(2) + " seconds.",
  );
  await expect(
    page
      .locator(".queueRow")
      .filter({ hasText: first })
      .filter({ hasText: "Log" }),
  ).toHaveCount(0);
});
// Change 6D-1 (decision 67): Focus mode is back as Follow-up mode, third in the sidebar, key U.
test("Follow-up mode saves the next step and advances from the keyboard", async ({
  page,
}) => {
  await go(page);
  const links = page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link");
  await expect(links.nth(2)).toHaveAccessibleName("Follow-up mode");
  await expect(
    page.getByRole("button", { name: /Start follow-up mode/ }),
  ).toBeVisible();
  await page.keyboard.press("u");
  await expect(
    page.getByRole("heading", { name: "Follow-up mode", exact: true }),
  ).toBeVisible();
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
    "Follow-up mode log and advance: " +
      (elapsed / 1000).toFixed(2) +
      " seconds.",
  );
  await page.keyboard.press("Escape");
  await expect(queue(page)).toBeVisible();
  await expect(page.getByText(/focus mode/i)).toHaveCount(0);
});
