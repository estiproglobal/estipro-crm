// Assembles the mockups: inlines the shared head, icon sprite, sidebar and mockup switcher
// into each page in src/pages.
//   node design/reference-v2/build.mjs           Stage 6A pages, next to this file (Drawing Set, both themes)
//   node design/reference-v2/build.mjs --clean   decision 40 restyle, into design/reference-v3 (light only)
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const clean = process.argv.includes("--clean");
const out = clean ? join(here, "..", "reference-v3") : here;
const read = (p) => readFileSync(join(here, "src", p), "utf8");
const sprite = read("sprite.svg");
const demo = clean ? "" : read("demo.html");
const styles = clean
  ? '<link rel="stylesheet" href="../reference-v2/css/v2.css">\n<link rel="stylesheet" href="css/clean.css">'
  : '<link rel="stylesheet" href="css/v2.css">';

const head = (title) => `<!DOCTYPE html>
<html lang="en" data-theme="paper">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Estipro CRM mockup ${clean ? "v3" : "v2"}</title>
<link rel="icon" href="../reference/assets/brand/favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Barlow+Semi+Condensed:wght@500;600&family=JetBrains+Mono:wght@400;500&display=swap">
<link rel="stylesheet" href="../reference/css/drawing-set.css">
${styles}
</head>
<body>`;

// Stage 6D (decision 52): pages marked "<!--@side today dialer-->" show Dialer mode in place of Focus mode.
const focusNav = ["focus", "i-crosshair", "Focus mode", ""];
const dialerNav = ["dialer", "i-headset", "Dialer mode", '<span class="ct hot">7</span>'];
const nav = [
  ["today", "i-calendar-check", "Today", '<span class="ct hot">18</span>'],
  focusNav,
  ["pipeline", "i-kanban", "Pipeline", ""],
  ["companies", "i-buildings", "Companies", ""],
  ["deals", "i-file-text", "Deals", ""],
  ["inbox", "i-tray", "Inbox", '<span class="ct">3</span>'],
];
// Stage 7 (decision 92): pages marked "<!--@side command admin-->" show the admin portal sidebar.
const adminNav = [
  ["command", "i-chart-line", "Command center", ""],
  ["reports", "i-target", "Reports", ""],
  ["pipeline", "i-kanban", "Pipeline", ""],
  ["companies", "i-buildings", "Companies", ""],
  ["deals", "i-file-text", "Deals", ""],
  ["inbox", "i-tray", "Inbox", '<span class="ct hot">1</span>'],
];
const links = { command: "command.html", settings: "settings.html", today: "today.html", pipeline: "pipeline.html", companies: "record.html" };
const side = (active, dialer, admin) => `<aside class="side"><div class="side-in">
  <div class="brand"><img class="logo-primary" src="../reference/assets/brand/estipro-logo-primary.svg" alt="Estipro Global"><img class="logo-reverse" src="../reference/assets/brand/estipro-logo-reverse.svg" alt="Estipro Global"><span class="tag">CRM</span></div>
  <nav class="nav">
${(admin ? adminNav : dialer ? nav.map((n) => (n === focusNav ? dialerNav : n)) : nav)
  .map(
    ([key, icon, label, ct]) =>
      `<a${key === active ? ' class="on"' : ""}${links[key] ? ` href="${links[key]}"` : ""}><svg class="i"><use href="#${icon}"/></svg>${label}${ct}</a>`,
  )
  .join("\n")}
<div class="grp">Workspace</div>
<a><svg class="i"><use href="#i-note-pencil"/></svg>Templates</a>
<a${active === "settings" ? ' class="on"' : ""} href="settings.html"><svg class="i"><use href="#i-gear-six"/></svg>Settings</a>
  </nav>
  <div class="side-foot">
    <div class="shift"><span class="lbl">Shift</span><span class="mono muted">5 PM to 2 AM</span></div>
    <div class="me"><span class="ini">${admin ? "AC" : "ZA"}</span><div class="who"><b>${admin ? "Ali Cheema" : "Zainab Ali"}</b><span>${admin ? "Admin" : "BDE"}</span></div>${clean ? "" : '<a class="icon-btn" style="margin-left:auto"><svg class="i"><use href="#i-moon"/></svg></a>'}</div>
  </div>
</div></aside>`;

// Name pages to rebuild only those: node build.mjs --clean dialer today-dialer
const named = process.argv.slice(2).filter((a) => !a.startsWith("--")).map((a) => `${a}.html`);
const pages = readdirSync(join(here, "src", "pages")).filter(
  (f) =>
    (named.length ? named.includes(f) : true) &&
    (!clean || ["record.html", "pipeline.html", "today.html", "dialer.html", "today-dialer.html", "command.html", "settings.html", "record-redline.html"].includes(f)),
);
for (const file of pages) {
  let html = read(join("pages", file));
  const title = html.match(/<!--@title (.+?)-->/)[1];
  html = html
    .replace(/<!--@title .+?-->\n?/, head(title) + "\n" + sprite)
    .replace(/<!--@side (\w+)( dialer)?( admin)?-->/, (_, a, d, ad) => side(a, Boolean(d) || a === "dialer", Boolean(ad)))
    .replace("<!--@demo-->", demo)
    .replaceAll("<!--SPECIMEN-->", read("specimen.html"));
  writeFileSync(join(out, file), html + "\n</body>\n</html>\n");
  console.log("built", join(clean ? "reference-v3" : "reference-v2", file));
}
