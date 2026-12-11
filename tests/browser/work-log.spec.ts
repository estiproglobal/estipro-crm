import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, writeFileSync } from "node:fs";
const root = process.env.CRM_PREVIEW_URL ?? "http://127.0.0.1:3287/crm";
const record = root + "#companies/30000000-0000-4000-8000-000000000005";
const folder = "design/qa/stage-4";
for (const width of [1440, 1280])
  for (const theme of ["light"]) {
    test("Stage 4 design " + width + " " + theme, async ({ page }) => {
      await page.setViewportSize({ width, height: 960 });
      await page.goto(record);
      await expect(
        page.getByRole("form", { name: "Log activity and schedule" }),
      ).toBeVisible();
      const shot = async (name: string, full = false) => {
        await page.evaluate(() => document.fonts.ready.then(() => true));
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        const a = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(
          a.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
        ).toEqual([]);
        await page.screenshot({
          path: folder + "/" + name + "-" + theme + "-" + width + ".png",
          fullPage: full,
        });
      };
      await page.keyboard.press("l");
      await page.keyboard.press("1");
      await page
        .getByLabel("Activity notes")
        .fill("Riley confirmed the scope and will review the price.");
      await shot("composer");
      await page.locator(".timeline").scrollIntoViewIfNeeded();
      await shot("timeline");
      await page.getByRole("link", { name: "Templates", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "Message templates" }),
      ).toBeVisible();
      await shot("templates");
    });
  }
test("keyboard-only completed call and new follow-up in under ten seconds", async ({
  browser,
}) => {
  mkdirSync(folder, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 960 },
    recordVideo: {
      dir: folder + "/recording",
      size: { width: 1440, height: 960 },
    },
  });
  const p = await context.newPage();
  const video = p.video()!;
  try {
    await p.goto(record);
    await expect(
      p.getByRole("button", { name: /Log and schedule/ }),
    ).toBeVisible();
    const t = performance.now();
    await p.keyboard.press("l");
    await p.keyboard.press("1");
    await p.keyboard.type("Price received. Call after bid review.", {
      delay: 45,
    });
    await p.keyboard.press("Control+Enter");
    await expect(
      p.getByText("Logged. Next step set.", { exact: true }),
    ).toBeVisible();
    await expect(
      p
        .locator(".timeline")
        .getByText("Price received. Call after bid review.", { exact: true }),
    ).toBeVisible();
    const seconds = (performance.now() - t) / 1000;
    expect(seconds).toBeLessThan(10);
    writeFileSync(
      folder + "/timing.json",
      JSON.stringify(
        {
          seconds: Number(seconds.toFixed(2)),
          input: "Keyboard only",
          measured: "From L to saved activity and replacement follow-up",
        },
        null,
        2,
      ),
    );
  } finally {
    await context.close();
  }
  await video.saveAs(folder + "/keyboard-call.webm");
  await video.delete();
});
test("snooze, sample selection and editable email drafts", async ({ page }) => {
  await page.goto(record);
  await page.getByRole("button", { name: "Snooze", exact: true }).click();
  await page.getByRole("button", { name: "In 3 days" }).click();
  await page.getByRole("button", { name: /Save snooze/ }).click();
  await expect(page.getByText("Follow-up snoozed.")).toBeVisible();
  await page.getByRole("button", { name: "Samples", exact: true }).click();
  await page
    .getByRole("group", { name: "Sample sets sent" })
    .getByRole("button")
    .first()
    .click();
  await page.getByRole("button", { name: /Log and schedule/ }).click();
  await expect(page.getByText("Logged. Next step set.")).toBeVisible();
  await page.getByRole("button", { name: "Email", exact: true }).click();
  await page.getByRole("button", { name: /^Message template/ }).click();
  await page.getByRole("option", { name: "Price chase (day 3)" }).click();
  await expect(page.getByLabel("Activity notes")).toHaveValue(/Hi Riley/);
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await expect(
    page
      .getByText("No matching activity.")
      .or(page.locator(".entry.redline"))
      .first(),
  ).toBeVisible();
});
// R1 (3 Dec re-check): the log box on a company page froze after a save that kept the
// follow-up. Two logs in a row, without a reload, must both save.
test("the log box takes a second log right after the first", async ({
  page,
}) => {
  await page.goto(record);
  const form = page.getByRole("form", { name: "Log activity and schedule" });
  for (const note of [
    "First try, no answer.",
    "Second try, left a voicemail.",
  ]) {
    await form.getByRole("button", { name: "Call", exact: true }).click();
    await form.getByRole("button", { name: /Voicemail/ }).click();
    await form.getByLabel("Activity notes").fill(note);
    await form.getByRole("button", { name: /Log and schedule/ }).click();
    await expect(
      page.locator(".timeline").getByText(note, { exact: true }),
    ).toBeVisible();
    await expect(form.getByLabel("Activity notes")).toBeEnabled();
    await expect(form.getByLabel("Activity notes")).toHaveValue("");
  }
});
test("phone layout keeps logging and scheduling reachable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(record);
  const form = page.getByRole("form", { name: "Log activity and schedule" });
  await expect(form).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  // The card offers Call, Email, Text and Samples only; Note and Meeting are gone (decision 81).
  await expect(
    form.getByRole("button", { name: "Note", exact: true }),
  ).toHaveCount(0);
  await expect(
    form.getByRole("button", { name: "Meeting", exact: true }),
  ).toHaveCount(0);
  // The When box opens a calendar on a click; the time stays "Any time" unless one is typed.
  await form.getByLabel("When").click();
  const cal = form.getByRole("dialog", { name: "Pick a date" });
  await expect(cal).toBeVisible();
  await cal.locator("button[data-day]:not([disabled])").last().click();
  await expect(cal).toHaveCount(0);
  await expect(form.getByLabel(/^Their time/)).toHaveValue("");
  await form.getByRole("button", { name: /Voicemail/ }).click();
  await form.getByLabel("Activity notes").fill("Scope received.");
  await form.getByRole("button", { name: /Log and schedule/ }).click();
  await expect(
    page.locator(".timeline").getByText("Scope received.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/^Logged\./)).toBeVisible();
});
