import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";

// Stage 6D: Dialer mode replaces Focus mode (decisions 52 to 54, PLAN-6D section 1.7).
const url = process.env.CRM_PREVIEW_URL ?? "http://127.0.0.1:3287/crm";
const folder = "design/qa/stage-6d";
mkdirSync(folder, { recursive: true });
const bar = (page: Page) => page.getByRole("form", { name: "New capture" });
async function open(page: Page) {
  await page.goto(url + "#today");
  await expect(page.getByRole("heading", { name: /Your queue/ })).toBeVisible({
    timeout: 20000,
  });
  await page.keyboard.press("f");
  await expect(
    page.getByRole("heading", { name: "Dialer mode", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Rick Alvarez")).toBeVisible();
}
async function audit(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
}

test("F opens Dialer mode; a phone-only capture saves in seconds and can be undone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await expect(bar(page).getByLabel("Name", { exact: true })).toBeFocused();
  // Name, Company, Phone: two tabs to the phone box, the number, Enter.
  const start = Date.now();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.type("602 555 0199");
  await page.keyboard.press("Enter");
  await expect(page.locator(".dlRow").first()).toContainText("(602) 555-0199");
  const elapsed = Date.now() - start;
  console.log(
    "Phone-only capture by keyboard: " +
      (elapsed / 1000).toFixed(2) +
      " seconds.",
  );
  expect(elapsed).toBeLessThan(5000);
  await expect(
    page.getByRole("status").filter({ hasText: "Saved." }),
  ).toBeVisible();
  await expect(bar(page).getByLabel("Name", { exact: true })).toBeFocused();
  await expect(bar(page).getByLabel("Phone", { exact: true })).toHaveValue("");
  // The capture survives a reload. (The offline demo writes its browser copy of the database a
  // moment after each save; the live CRM saves in Supabase.)
  await expect(page.locator(".dlRow.saving")).toHaveCount(0);
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(page.locator(".dlRow").first()).toContainText("(602) 555-0199");
  // Undo within 8 seconds.
  await page.keyboard.type("Tess");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.type("tess@undo.example");
  await page.keyboard.press("Enter");
  await expect(page.locator(".dlRow").first()).toContainText(
    "tess@undo.example",
  );
  await expect(page.locator(".dlRow.saving")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("tess@undo.example")).toHaveCount(0);
  // Neither phone nor email: refused in the screen.
  await bar(page).getByLabel("Name", { exact: true }).fill("Only a name");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText(
    "Type a phone number or an email",
  );
  await page.keyboard.press("Escape");
  await expect(bar(page).getByLabel("Name", { exact: true })).toHaveValue("");
});

test("a full capture warns about a company already in the CRM and a colleague's capture", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const start = Date.now();
  await page.keyboard.type("Steve Hale");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Hale Roofing");
  await page.keyboard.press("Tab");
  await page.keyboard.type("615 555 0142");
  await expect(page.locator(".capMatch")).toContainText(
    "Already in the CRM: Ridgeline Drywall & Acoustics",
    {
      timeout: 1500,
    },
  );
  await page.keyboard.press("Tab");
  await page.keyboard.type("steve@haleroofing.example");
  await page.keyboard.press("Tab");
  await page.keyboard.type("has 3 bids out, call Thu");
  await page.screenshot({ path: folder + "/dialer-capture-1440.png" });
  await page.keyboard.press("Enter");
  await expect(page.locator(".dlRow").first()).toContainText("Steve Hale");
  console.log(
    "Full capture by keyboard: " +
      ((Date.now() - start) / 1000).toFixed(2) +
      " seconds.",
  );
  expect(Date.now() - start).toBeLessThan(20000);
  // Another BDE's open capture with the same number: who and when, never the details.
  await bar(page).getByLabel("Phone", { exact: true }).fill("704-555-0177");
  await expect(page.locator(".capMatch")).toContainText(
    "Captured by Second Rep",
  );
  await expect(page.locator(".capMatch")).not.toContainText("Park Masonry");
});

test("Create prospect from a capture, then drop one with a reason", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  // J moves, Enter opens New prospect already filled in.
  await page.locator("#main-content").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("j");
  await expect(page.locator(".dlRow.picked")).toContainText("Rick Alvarez");
  await page.keyboard.press("Enter");
  const form = page.getByRole("dialog", { name: "New prospect" });
  await expect(form.getByLabel("Company name")).toHaveValue(
    "Sunbelt Framing LLC",
  );
  await expect(form.getByLabel("First name")).toHaveValue("Rick");
  await expect(form.getByLabel("Last name")).toHaveValue("Alvarez");
  await expect(form.getByLabel("Phone", { exact: true })).toHaveValue(
    "(813) 555-0164",
  );
  await expect(form.getByLabel("Email", { exact: true })).toHaveValue(
    "rick@sunbeltframing.example",
  );
  await expect(
    form.getByRole("button", { name: "Company time zone, America/New_York" }),
  ).toBeVisible();
  await expect(
    form.getByRole("button", {
      name: /^Source, Cold call, predictive dialer$/i,
    }),
  ).toBeVisible();
  await expect(form.getByLabel("Samples sent now?")).toBeChecked();
  await expect(form.getByText("From Dialer mode, captured")).toBeVisible();
  await page.screenshot({ path: folder + "/dialer-convert-1440.png" });
  await form
    .getByRole("group", { name: "Sample sets" })
    .getByRole("button")
    .first()
    .click();
  await form.getByRole("button", { name: "Create prospect" }).click();
  await expect(form).toHaveCount(0);
  await page.getByRole("tab", { name: /Converted/ }).click();
  const converted = page.locator(".dlRow").filter({ hasText: "Rick Alvarez" });
  await expect(
    converted.getByRole("link", { name: /Converted: EP-/ }),
  ).toBeVisible();
  await converted.getByRole("link", { name: /Converted: EP-/ }).click();
  await expect(
    page.getByRole("heading", { name: "Sunbelt Framing LLC" }),
  ).toBeVisible();
  const oldest = page.locator(".timeline .entry").last();
  await expect(oldest).toContainText("Captured in Dialer mode");
  await expect(oldest).toContainText(
    "Wants framing samples, call back after 3",
  );
  // Drop with a reason.
  await page.keyboard.press("f");
  const denise = page.locator(".dlRow").filter({ hasText: "Denise Cole" });
  await denise.getByRole("button", { name: /Drop/ }).click();
  const drop = page.getByRole("dialog", { name: "Drop capture" });
  await drop.getByRole("button", { name: "Wrong number" }).click();
  await drop.getByRole("button", { name: "Drop", exact: true }).click();
  await expect(
    page.locator(".dlRow").filter({ hasText: "Denise Cole" }),
  ).toHaveCount(0);
  await page.getByRole("tab", { name: /Dropped/ }).click();
  await expect(
    page.locator(".dlRow").filter({ hasText: "Denise Cole" }),
  ).toContainText("Dropped: Wrong number");
});

test("Today shows the captures to sort, amber once they are 2 shift days old", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url + "#today");
  const block = page.getByRole("region", { name: "Dialer leads to sort" });
  await expect(block).toBeVisible({ timeout: 20000 });
  await expect(block).toHaveClass(/railAlert/);
  await expect(block).toContainText("or more shift days old");
  await expect(
    page
      .getByRole("link", { name: /Dialer mode/ })
      .first()
      .locator("small"),
  ).toHaveClass(/hot/);
  await page.screenshot({
    path: folder + "/today-dialer-1440.png",
    fullPage: true,
  });
});

for (const width of [1440, 480])
  test("Dialer mode works at " + width + " px", async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(bar(page).getByLabel("Phone", { exact: true })).toBeVisible();
    await expect(
      page
        .locator(".dlRow")
        .first()
        .getByRole("button", { name: /Create prospect/ }),
    ).toBeVisible();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(requestAnimationFrame);
    });
    await page.screenshot({
      path: folder + "/dialer-" + width + ".png",
      fullPage: width > 760,
    });
    await audit(page);
  });
