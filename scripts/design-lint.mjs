import { readdirSync, readFileSync } from "node:fs";
import { join, extname } from "node:path";
import { pathToFileURL } from "node:url";
const rules = [
  ["font", /\b(?:Inter|Roboto|Arial|Helvetica|system-ui)\b/i],
  [
    "default component style",
    /\b(?:rounded-(?:xl|2xl|full)|shadow-(?:sm|md|lg)|ring-offset-background|bg-muted|bg-gradient-\w+)\b/,
  ],
  ["gradient or blur", /(?:gradient\s*\(|backdrop-(?:filter|blur)|\bblur\()/i],
  ["copy", /[\u2013\u2014]|\bEstiPro\b/],
  ["decorative icon", /\b(?:Sparkles?|MagicWand)\b|\p{Extended_Pictographic}/u],
];
const tokenValues = new Set([
  "#fbf9f4",
  "#f5f0e6",
  "#fffefb",
  "#f1ebdf",
  "#e8e1d3",
  "#d5cab5",
  "#0a1f33",
  "#3a4859",
  "#5f6a78",
  "#a0a6ad",
  "#ff8a1e",
  "#a65100",
  "#fff1e3",
  "#b42318",
  "#fbebe8",
  "#2e6a4e",
  "#e7f0ea",
  "#16324f",
  "#efe9de",
  "#cfc1a6",
  "#0b1b2b",
  "#071420",
  "#0f2336",
  "#13293f",
  "#1a3047",
  "#26425e",
  "#f2ebdd",
  "#c9c6bd",
  "#8d99a6",
  "#5b6978",
  "#ff9a3c",
  "#ffa552",
  "rgba(255, 154, 60, 0.10)",
  "#ff8473",
  "rgba(255, 132, 115, 0.10)",
  "#7cc6a1",
  "rgba(124, 198, 161, 0.10)",
  "#ffffff",
  "#12273c",
  "#31577d",
]);
export function issues(line, tokenFile = false) {
  const hits = rules
    .filter(([, regex]) => regex.test(line))
    .map(([name]) => name);
  for (const color of line.matchAll(/#[\da-f]{3,8}\b/gi)) {
    if (!tokenFile || !tokenValues.has(color[0].toLowerCase()))
      hits.push("color outside approved tokens");
  }
  return hits;
}
function scan(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = join(dir, item.name);
    if (item.isDirectory()) return scan(path);
    if (![".ts", ".tsx", ".css", ".md", ".json"].includes(extname(path)))
      return [];
    return readFileSync(path, "utf8")
      .split(/\r?\n/)
      .flatMap((line, i) =>
        issues(line, item.name === "tokens.css").map(
          (issue) => path + ":" + (i + 1) + " " + issue,
        ),
      );
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const results = scan("src");
  console.log(results.length ? results.join("\n") : "Design checks passed.");
  process.exitCode = results.length ? 1 : 0;
}
