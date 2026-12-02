// Training manual screenshots from the local demo (fictional data). Each shot gets a fresh browser.
// Usage: node shots.mjs <project root> <out dir> [names...]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const [root, out, ...only] = process.argv.slice(2);
const require = createRequire(root + "/package.json");
const { chromium } = require("@playwright/test");
mkdirSync(out, { recursive: true });
const base = "http://localhost:4186/crm";
const RIDGE = "#companies/30000000-0000-4000-8000-000000000005";
const browser = await chromium.launch({ channel: "msedge" });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(hash, { banner = false, height = 900 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(base + hash, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  // Hide the demo-only "Local preview / View" bar so shots look like the real app.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll("body *")) {
      if (el.children.length < 6 && /^Local preview/.test(el.textContent?.trim() ?? "") && el.getBoundingClientRect().top < 5 && el.getBoundingClientRect().height < 60) {
        el.style.display = "none";
        break;
      }
    }
  });
  // The manual leaves commission out: hide the commission line, the estimate and the line total.
  await page.addStyleTag({ content: ".commissionLine, .monthLedger > p:last-of-type { display: none !important; }" });
  await page.evaluate(() => {
    for (const el of document.querySelectorAll(".ledgerLine"))
      if (/toward the line/i.test(el.textContent ?? "")) el.style.display = "none";
  });
  if (!banner) {
    const b = page.getByRole("button", { name: "Use in-app only" });
    if (await b.count()) await b.first().click();
  }
  await wait(400);
  return { ctx, page };
}
const shots = {
  async "today"() {
    const { page } = await open("#today", { banner: true });
    await page.getByRole("heading", { name: /Your queue/ }).waitFor();
    return page;
  },
  async "today-hours"() {
    const { page } = await open("#today");
    await page.getByText("Show the calling hours chart").click();
    await wait(400);
    return page;
  },
  async "today-filters"() {
    const { page } = await open("#today");
    await page.getByText("Filters", { exact: true }).click();
    await wait(300);
    return page;
  },
  // Follow-up mode (the old Focus mode, decision 67) opens with U.
  async "followup"() {
    const { page } = await open("#today");
    await page.getByRole("heading", { name: /Your queue/ }).waitFor();
    await page.keyboard.press("u");
    await page.locator(".focusRecord h2").waitFor();
    await wait(800);
    return page;
  },
  // Dialer mode (decision 52): the list, and a capture being typed that matches a company in the CRM.
  async "dialer"() {
    const { page } = await open("#today");
    await page.getByRole("heading", { name: /Your queue/ }).waitFor();
    await page.keyboard.press("f");
    await page.getByText("Rick Alvarez").first().waitFor();
    const bar = page.getByRole("form", { name: "New capture" });
    await bar.getByLabel("Name", { exact: true }).fill("Steve Hale");
    await bar.getByLabel("Company", { exact: true }).fill("Hale Roofing");
    await bar.getByLabel("Phone", { exact: true }).fill("615 555 0142");
    await bar.getByLabel("Note").fill("has 3 bids out, call Thu");
    await page.locator(".capMatch").waitFor();
    await wait(500);
    return page;
  },
  async "dialer-convert"() {
    const { page } = await open("#dialer-mode", { height: 1500 });
    await page.getByText("Rick Alvarez").first().waitFor();
    await page.getByRole("button", { name: "Create prospect from Rick Alvarez" }).click();
    const dialog = page.getByRole("dialog", { name: "New prospect" });
    await dialog.waitFor();
    await wait(500);
    return { page, el: dialog };
  },
  async "record"() {
    const { page } = await open(RIDGE);
    await page.getByRole("form", { name: "Log activity and schedule" }).waitFor();
    return page;
  },
  async "record-full"() {
    const { page } = await open(RIDGE);
    await page.getByRole("form", { name: "Log activity and schedule" }).waitFor();
    return { page, full: true };
  },
  async "composer-connected"() {
    const { page } = await open("#companies");
    await page.getByRole("link", { name: "Cobalt Mechanical" }).first().click();
    const form = page.getByRole("form", { name: "Log activity and schedule" });
    await form.waitFor();
    await page.keyboard.press("l");
    await page.keyboard.press("1");
    await wait(300);
    await form.getByLabel("Activity notes").fill("Spoke to Robin. They are bidding Fire Station 12 next week. Will send plans Monday.");
    await wait(300);
    return { page, el: form };
  },
  async "composer-typed-date"() {
    const { page } = await open(RIDGE);
    const form = page.getByRole("form", { name: "Log activity and schedule" });
    await form.waitFor();
    await form.getByLabel("When", { exact: true }).fill("mon 9pm");
    await form.getByLabel("When", { exact: true }).press("Tab");
    await wait(400);
    return { page, el: form };
  },
  async "composer-email"() {
    const { page } = await open(RIDGE);
    const form = page.getByRole("form", { name: "Log activity and schedule" });
    await form.waitFor();
    await form.getByRole("button", { name: "Email", exact: true }).click();
    await page.getByRole("button", { name: /^Message template/ }).click();
    await page.getByRole("option", { name: "Price chase (day 3)" }).click();
    await wait(400);
    return { page, el: form };
  },
  async "composer-samples"() {
    const { page } = await open(RIDGE);
    const form = page.getByRole("form", { name: "Log activity and schedule" });
    await form.waitFor();
    await form.getByRole("button", { name: "Samples", exact: true }).click();
    await wait(400);
    return { page, el: form };
  },
  async "ladder"() {
    const { page } = await open(RIDGE);
    await page.getByRole("form", { name: "Log activity and schedule" }).waitFor();
    const el = page.locator("text=NEXT JOB, ON THE COMPANY").locator("xpath=ancestor::*[self::section or self::div][1]");
    return { page, el: (await el.count()) ? el.first() : null, clip: { x: 240, y: 300, width: 1190, height: 150 } };
  },
  async "record-plans"() {
    const { page } = await open(RIDGE);
    await page.getByRole("form", { name: "Log activity and schedule" }).waitFor();
    await page.keyboard.press("d");
    await wait(500);
    return page;
  },
  async "send-price"() {
    const { page } = await open(RIDGE);
    await page.getByRole("form", { name: "Log activity and schedule" }).waitFor();
    await page.getByRole("button", { name: "Send price" }).first().click();
    await wait(500);
    return page;
  },
  async "mark-won"() {
    const { page } = await open(RIDGE);
    await page.getByRole("form", { name: "Log activity and schedule" }).waitFor();
    await page.keyboard.press("m");
    await wait(500);
    return page;
  },
  async "mark-lost"() {
    const { page } = await open(RIDGE);
    await page.getByRole("form", { name: "Log activity and schedule" }).waitFor();
    await page.getByRole("button", { name: "Mark lost" }).last().click();
    await wait(500);
    return page;
  },
  async "record-payment"() {
    const { page } = await open(RIDGE);
    await page.getByRole("form", { name: "Log activity and schedule" }).waitFor();
    await page.keyboard.press("m");
    await wait(400);
    await page.getByRole("dialog").getByRole("button", { name: "Mark won" }).click();
    await wait(800);
    await page.keyboard.press("m");
    await wait(400);
    await page.getByRole("dialog").getByRole("button", { name: "Mark delivered" }).click();
    await wait(800);
    await page.keyboard.press("m");
    await wait(500);
    return page;
  },
  async "pipeline"() {
    const { page } = await open("#pipeline");
    await wait(800);
    return page;
  },
  async "deals"() {
    const { page } = await open("#deals");
    await wait(800);
    return page;
  },
  async "companies"() {
    const { page } = await open("#companies");
    await page.getByRole("heading", { name: "Company directory" }).waitFor();
    return page;
  },
  async "new-prospect"() {
    const { page } = await open("#companies");
    await page.getByRole("heading", { name: "Company directory" }).waitFor();
    await page.keyboard.press("n");
    await wait(500);
    return page;
  },
  async "duplicate"() {
    const { page } = await open("#companies");
    await page.getByRole("heading", { name: "Company directory" }).waitFor();
    await page.keyboard.press("n");
    await page.getByRole("dialog", { name: "New prospect" }).getByLabel("Company name", { exact: true }).fill("Northgate Glazing");
    await page.getByText("Existing company found").waitFor();
    await wait(300);
    return page;
  },
  async "read-only"() {
    const { page } = await open("#companies");
    await page.getByRole("heading", { name: "Company directory" }).waitFor();
    await page.getByLabel("Company view").selectOption("All companies");
    await page.getByRole("link", { name: "Northgate Glazing" }).click();
    await page.getByText("Read-only", { exact: true }).waitFor();
    return page;
  },
  async "pool"() {
    const { page } = await open("#companies");
    await page.getByRole("heading", { name: "Company directory" }).waitFor();
    await page.getByLabel("Company view").selectOption("Pool");
    await wait(500);
    return page;
  },
  async "templates"() {
    const { page } = await open("#templates");
    await page.getByRole("heading", { name: "Message templates" }).waitFor();
    return page;
  },
  async "palette"() {
    const { page } = await open("#today");
    await page.getByRole("heading", { name: /Your queue/ }).waitFor();
    await page.keyboard.press("Control+k");
    await page.getByLabel("Find a record or page").fill("Riley");
    await page.getByRole("button", { name: /Riley Stone/ }).waitFor();
    await wait(300);
    return page;
  },
  async "shortcuts"() {
    const { page } = await open("#today");
    await page.getByRole("heading", { name: /Your queue/ }).waitFor();
    await page.keyboard.press("?");
    await wait(400);
    return page;
  },
  async "settings"() {
    const { page } = await open("#settings");
    await wait(600);
    return page;
  },
  async "inbox"() {
    const { page } = await open("#inbox");
    await wait(600);
    return page;
  },
  async "calls-to-tag"() {
    const { page } = await open("#today");
    await page.getByRole("heading", { name: /Your queue/ }).waitFor();
    await page.getByRole("button", { name: "Tag", exact: true }).first().click();
    await wait(500);
    return page;
  },
  async "dlg-record-plans"() {
    const { page } = await open(RIDGE, { height: 1500 });
    await page.getByRole("form", { name: "Log activity and schedule" }).waitFor();
    await page.keyboard.press("d");
    await wait(500);
    return { page, el: page.getByRole("dialog").last() };
  },
  async "dlg-send-price"() {
    const { page } = await open(RIDGE);
    await page.getByRole("form", { name: "Log activity and schedule" }).waitFor();
    await page.getByRole("button", { name: "Send price" }).first().click();
    await wait(500);
    return { page, el: page.getByRole("dialog").last() };
  },
  async "dlg-mark-won"() {
    const { page } = await open(RIDGE);
    await page.getByRole("form", { name: "Log activity and schedule" }).waitFor();
    await page.keyboard.press("m");
    await wait(500);
    return { page, el: page.getByRole("dialog").last() };
  },
  async "dlg-mark-lost"() {
    const { page } = await open(RIDGE);
    await page.getByRole("form", { name: "Log activity and schedule" }).waitFor();
    await page.getByRole("button", { name: "Mark lost" }).last().click();
    await wait(500);
    return { page, el: page.getByRole("dialog").last() };
  },
  async "dlg-mark-delivered"() {
    const { page } = await open(RIDGE);
    await page.getByRole("form", { name: "Log activity and schedule" }).waitFor();
    await page.keyboard.press("m");
    await wait(400);
    await page.getByRole("dialog").getByRole("button", { name: "Mark won" }).click();
    await wait(800);
    await page.keyboard.press("m");
    await wait(500);
    return { page, el: page.getByRole("dialog").last() };
  },
  async "dlg-record-payment"() {
    const { page } = await open(RIDGE);
    await page.getByRole("form", { name: "Log activity and schedule" }).waitFor();
    await page.keyboard.press("m");
    await wait(400);
    await page.getByRole("dialog").getByRole("button", { name: "Mark won" }).click();
    await wait(800);
    await page.keyboard.press("m");
    await wait(400);
    await page.getByRole("dialog").getByRole("button", { name: "Mark delivered" }).click();
    await wait(800);
    await page.keyboard.press("m");
    await wait(500);
    return { page, el: page.getByRole("dialog").last() };
  },
  async "dlg-new-prospect"() {
    const { page } = await open("#companies", { height: 1500 });
    await page.getByRole("heading", { name: "Company directory" }).waitFor();
    await page.keyboard.press("n");
    await wait(500);
    return { page, el: page.getByRole("dialog", { name: "New prospect" }) };
  },
  async "dlg-duplicate"() {
    const { page } = await open("#companies");
    await page.getByRole("heading", { name: "Company directory" }).waitFor();
    await page.keyboard.press("n");
    await page.getByRole("dialog", { name: "New prospect" }).getByLabel("Company name", { exact: true }).fill("Northgate Glazing");
    await page.getByText("Existing company found").waitFor();
    await wait(300);
    return { page, clip: { x: 942, y: 70, width: 498, height: 225 } };
  },
  async "dlg-next-step"() {
    const { page } = await open("#today");
    await page.getByRole("heading", { name: /Your queue/ }).waitFor();
    await page.getByRole("button", { name: "Set next step" }).first().click();
    await wait(500);
    return { page, el: page.getByRole("dialog").last() };
  },
  async "dlg-palette"() {
    const { page } = await open("#today");
    await page.getByRole("heading", { name: /Your queue/ }).waitFor();
    await page.keyboard.press("Control+k");
    await page.getByLabel("Find a record or page").fill("Riley");
    await page.getByRole("button", { name: /Riley Stone/ }).waitFor();
    await wait(300);
    return { page, el: page.getByRole("dialog").last() };
  },
  async "dlg-snooze"() {
    const { page } = await open(RIDGE);
    const form = page.getByRole("form", { name: "Log activity and schedule" });
    await form.waitFor();
    await form.getByRole("button", { name: "Snooze", exact: true }).click();
    await wait(400);
    return { page, el: form };
  },
  async "composer-plain"() {
    const { page } = await open(RIDGE);
    const form = page.getByRole("form", { name: "Log activity and schedule" });
    await form.waitFor();
    return { page, el: form };
  },
  async "crop-ladder"() {
    const { page } = await open(RIDGE);
    await page.getByRole("form", { name: "Log activity and schedule" }).waitFor();
    return { page, clip: { x: 250, y: 298, width: 1170, height: 140 } };
  },
  async "crop-awaiting"() {
    const { page } = await open("#companies");
    await page.getByRole("link", { name: "Cobalt Mechanical" }).first().click();
    const form = page.getByRole("form", { name: "Log activity and schedule" });
    await form.waitFor();
    await page.keyboard.press("l");
    await page.keyboard.press("1");
    await wait(300);
    await page.getByRole("button", { name: "Awaiting project" }).last().click();
    await wait(400);
    return { page, el: form };
  },
  async "needs-next-step"() {
    const { page } = await open("#today");
    await page.getByRole("heading", { name: /Your queue/ }).waitFor();
    await page.getByRole("button", { name: "Set next step" }).first().click();
    await wait(500);
    return page;
  },
};
for (const [name, fn] of Object.entries(shots)) {
  if (only.length && !only.includes(name)) continue;
  try {
    const r = await fn();
    const page = r.page ?? r;
    const file = `${out}/${name}.png`;
    await page.evaluate(() => {
      for (const el of document.querySelectorAll(".ledgerLine"))
        if (/toward the line/i.test(el.textContent ?? "")) el.style.display = "none";
    });
    if (r.el) await r.el.screenshot({ path: file });
    else if (r.clip) await page.screenshot({ path: file, clip: r.clip });
    else await page.screenshot({ path: file, fullPage: !!r.full });
    console.log("ok  ", name);
    await page.context().close();
  } catch (e) {
    console.log("FAIL", name, String(e.message).split("\n")[0]);
  }
}
await browser.close();
