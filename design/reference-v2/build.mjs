// Assembles the Stage 6A mockups: inlines the shared head, icon sprite, sidebar and mockup switcher
// into each page in src/pages, writing the finished pages next to this file.
// Run from the project root: node design/reference-v2/build.mjs
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(here, "src", p), "utf8");
const sprite = read("sprite.svg");
const demo = read("demo.html");

const head = (title) => `<!DOCTYPE html>
<html lang="en" data-theme="paper">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Estipro CRM mockup v2</title>
<link rel="icon" href="../reference/assets/brand/favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Barlow+Semi+Condensed:wght@500;600&family=JetBrains+Mono:wght@400;500&display=swap">
<link rel="stylesheet" href="../reference/css/drawing-set.css">
<link rel="stylesheet" href="css/v2.css">
</head>
<body>`;

const nav = [
  ["today", "i-calendar-check", "Today", '<span class="ct hot">18</span>'],
  ["focus", "i-crosshair", "Focus mode", ""],
  ["pipeline", "i-kanban", "Pipeline", ""],
  ["companies", "i-buildings", "Companies", ""],
  ["deals", "i-file-text", "Deals", ""],
  ["inbox", "i-tray", "Inbox", '<span class="ct">3</span>'],
];
const links = { today: "today.html", pipeline: "pipeline.html", companies: "record.html" };
const side = (active) => `<aside class="side"><div class="side-in">
  <div class="brand"><img class="logo-primary" src="../reference/assets/brand/estipro-logo-primary.svg" alt="Estipro Global"><img class="logo-reverse" src="../reference/assets/brand/estipro-logo-reverse.svg" alt="Estipro Global"><span class="tag">CRM</span></div>
  <nav class="nav">
${nav
  .map(
    ([key, icon, label, ct]) =>
      `<a${key === active ? ' class="on"' : ""}${links[key] ? ` href="${links[key]}"` : ""}><svg class="i"><use href="#${icon}"/></svg>${label}${ct}</a>`,
  )
  .join("\n")}
<div class="grp">Workspace</div>
<a><svg class="i"><use href="#i-note-pencil"/></svg>Templates</a>
<a><svg class="i"><use href="#i-gear-six"/></svg>Settings</a>
  </nav>
  <div class="side-foot">
    <div class="shift"><span class="lbl">Shift</span><span class="mono muted">5 PM to 2 AM</span></div>
    <div class="me"><span class="ini">ZA</span><div class="who"><b>Zainab Ali</b><span>BDE</span></div><a class="icon-btn" style="margin-left:auto"><svg class="i"><use href="#i-moon"/></svg></a></div>
  </div>
</div></aside>`;

for (const file of readdirSync(join(here, "src", "pages"))) {
  let html = read(join("pages", file));
  const title = html.match(/<!--@title (.+?)-->/)[1];
  html = html
    .replace(/<!--@title .+?-->\n?/, head(title) + "\n" + sprite)
    .replace(/<!--@side (\w+)-->/, (_, a) => side(a))
    .replace("<!--@demo-->", demo)
    .replaceAll("<!--SPECIMEN-->", read("specimen.html"));
  writeFileSync(join(here, file), html + "\n</body>\n</html>\n");
  console.log("built", file);
}
