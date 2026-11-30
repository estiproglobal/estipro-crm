// 1440 px screenshots of the mockups.
//   node design/reference-v2/shots.mjs [page ...]           Stage 6A: both themes, both fonts, to design/qa/stage-6a
//   node design/reference-v2/shots.mjs --clean [page ...]   decision 40 restyle: light only, to design/qa/design-v3
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const clean = args.includes("--clean");
const named = args.filter((a) => !a.startsWith("--"));
const dir = clean ? join(here, "..", "reference-v3") : here;
const out = join(here, "..", "qa", clean ? "design-v3" : "stage-6a");
mkdirSync(out, { recursive: true });
const pages = named.length ? named : clean ? ["record", "pipeline", "today"] : ["record", "pipeline", "today", "fonts", "index"];
// Uses CRM_BROWSER (like playwright.config.ts) or the Microsoft Edge already on the PC.
const browser = await chromium.launch(
  process.env.CRM_BROWSER ? { executablePath: process.env.CRM_BROWSER } : { channel: "msedge" },
);
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
for (const name of pages) {
  for (const theme of clean ? ["paper"] : ["paper", "night"]) {
    for (const font of clean || name === "fonts" ? ["a"] : ["a", "b"]) {
      const url = pathToFileURL(join(dir, `${name}.html`)).href + `?theme=${theme}&font=${font}&demo=off`;
      await page.goto(url, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      const file = join(out, clean ? `${name}-1440.png` : `${name}-${theme}${font === "b" ? "-fontb" : ""}-1440.png`);
      await page.screenshot({ path: file, fullPage: true });
      console.log("shot", file);
    }
  }
}
await browser.close();
