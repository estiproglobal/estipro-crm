// Screenshots of the Stage 6A mockups at 1440 px in both themes (and font option B for the font page).
// Run from the project root: node design/reference-v2/shots.mjs [page ...]
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "qa", "stage-6a");
mkdirSync(out, { recursive: true });
const pages = process.argv.slice(2).length ? process.argv.slice(2) : ["record", "pipeline", "today", "fonts", "index"];
// Uses CRM_BROWSER (like playwright.config.ts) or the Microsoft Edge already on the PC.
const browser = await chromium.launch(
  process.env.CRM_BROWSER ? { executablePath: process.env.CRM_BROWSER } : { channel: "msedge" },
);
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
for (const name of pages) {
  for (const theme of ["paper", "night"]) {
    for (const font of name === "fonts" ? ["a"] : ["a", "b"]) {
      const url = pathToFileURL(join(here, `${name}.html`)).href + `?theme=${theme}&font=${font}&demo=off`;
      await page.goto(url, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      const file = join(out, `${name}-${theme}${font === "b" ? "-fontb" : ""}-1440.png`);
      await page.screenshot({ path: file, fullPage: true });
      console.log("shot", file);
    }
  }
}
await browser.close();
