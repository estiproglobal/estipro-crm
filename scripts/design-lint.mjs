import { readdirSync, readFileSync } from "node:fs";
import { join, extname } from "node:path";
import { pathToFileURL } from "node:url";
const rules = [
  ["font", /\b(?:Inter|Roboto|Arial|Helvetica|system-ui)\b/i],
  [
    "default component style",
    // Cards stop at 8 px radius and one soft lift (DESIGN-SYSTEM section 4).
    /\b(?:rounded-(?:2xl|3xl)|shadow-(?:md|lg|xl|2xl)|ring-offset-background|bg-muted|bg-gradient-\w+)\b/,
  ],
  ["gradient or blur", /(?:gradient\s*\(|backdrop-(?:filter|blur)|\bblur\()/i],
  ["copy", /[\u2013\u2014]|\bEstiPro\b/],
  ["decorative icon", /\b(?:Sparkles?|MagicWand)\b|\p{Extended_Pictographic}/u],
];
// The clean light palette (DESIGN-SYSTEM section 2, decision 41).
const tokenValues = new Set([
  "#ffffff",
  "#f6f8fb",
  "#f3f6fa",
  "#e6eaf0",
  "#d5dce5",
  "#13253a",
  "#42526a",
  "#5b6b80",
  "#9aa6b6",
  "#0a1f33",
  "#13304d",
  "#1f6fd1",
  "#eaf2fd",
  "#ff8a1e",
  "#9e4a00",
  "#fff3e6",
  "#b3261e",
  "#fdecea",
  "#17704a",
  "#e7f6ee",
  "#edf1f6",
  "#c9d6e6",
  // Brand cream and its two tints (decision 77).
  "#f4ede2",
  "#faf6ef",
  "#e5d9c5",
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
