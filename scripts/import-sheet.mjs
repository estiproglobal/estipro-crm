// Stage 6C import preview (decision 44). Loads import/followup-sheet-clean.csv into a fresh,
// empty test CRM in memory on this computer, runs the duplicate check and the real import
// function, checks the follow-up rule, and writes import/preview.html. Nothing goes online.
//
//   node scripts/import-sheet.mjs [--days 10] [--today 2026-11-30]
//
// Optional import/choices.json overrides a row: { "12": { "action": "skip", "reason": "..." },
// "30": { "action": "merge", "merge_into": { "row": 4 } }, "7": { "owner": "zainab" } }.
//
// --split gives the new companies to the four BDEs in turn, in sheet order (decision 49).
// --sql out.sql --admin-id <uuid> --owner-ids <zainab,hassaan,mursaleen,mouzam uuids> also
// writes the same rows as one SQL transaction for the hosted test project. That file holds real
// data: write it outside the repo (the scratchpad) and delete it after use.
import fs from "node:fs";
import { createServer } from "vite";
import { database } from "../tests/database/fixture.ts";

const arg = (name, fallback) => {
  const i = process.argv.indexOf("--" + name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
const lib = await vite.ssrLoadModule("/src/lib/import.ts");
const { shiftDay } = await vite.ssrLoadModule("/src/lib/time.ts");
const { dayLabel } = await vite.ssrLoadModule("/src/lib/stages.ts");
await vite.close();

const file = "import/followup-sheet-clean.csv";
const today = arg("today", shiftDay(new Date()));
const days = Number(arg("days", 10));
const sheet = lib.readSheet(fs.readFileSync(file, "utf8"));
const picked = fs.existsSync("import/choices.json") ? JSON.parse(fs.readFileSync("import/choices.json", "utf8")) : {};

const db = await database({ demo: false });
// Stand-ins for the team (decision 47) in this in-memory copy only.
const team = [
  ["ali", "Ali Cheema", "admin"],
  ["zainab", "Zainab Ali", "bde"],
  ["hassaan", "Mohammad Hassaan", "bde"],
  ["mursaleen", "Mursaleen Saleem", "bde"],
  ["mouzam", "Mouzam Ali", "bde"],
];
const bdes = ["zainab", "hassaan", "mursaleen", "mouzam"];
const ids = {};
for (const [k, name, role] of team) {
  const id = (await db.query("select gen_random_uuid() v")).rows[0].v;
  ids[k] = id;
  await db.query("insert into auth.users(id,email) values($1,$2)", [id, "placeholder." + k + "@estiproglobal.com"]);
  await db.query("insert into users(id,email,full_name,calling_name,role,campaigns) values($1,$2,$3,$3,$4,'{estimating}')", [id, "placeholder." + k + "@estiproglobal.com", name, role]);
}
await db.exec("begin; set local role authenticated; select set_config('request.jwt.claim.sub','" + ids.ali + "',true);");
const v = async (sql, params = []) => (await db.query(sql, params)).rows[0]?.v;

const first = lib.prepare(sheet, { today, days });
const check = await v("select import_check($1) v", [first]);
const choices = lib.defaultChoices(check);
for (const [row, c] of Object.entries(picked)) {
  choices[row] = { ...choices[row], ...c, owner: c.owner ? ids[c.owner] ?? c.owner : choices[row]?.owner };
}
// Owners: each new company goes to the next BDE in turn (merged and skipped rows need none).
const turn = {};
if (process.argv.includes("--split")) {
  let n = 0;
  for (const r of first) if ((choices[r.row]?.action ?? "create") === "create" && !choices[r.row]?.owner) turn[r.row] = n++ % bdes.length;
}
const withOwners = (idList) =>
  lib.prepare(sheet, {
    today,
    days,
    choices: Object.fromEntries(
      first.map((r) => [r.row, { ...choices[r.row], ...(r.row in turn ? { owner: idList[turn[r.row]] } : {}) }]),
    ),
  });
const rows = withOwners(bdes.map((k) => ids[k]));
const result = await v("select import_load($1,$2) v", [file, rows]);
if (arg("sql")) {
  const hostedIds = arg("owner-ids", "").split(",");
  const admin = arg("admin-id", "");
  if (hostedIds.length !== 4 || !/^[0-9a-f-]{36}$/.test(admin)) throw Error("--sql needs --admin-id and four --owner-ids");
  const json = JSON.stringify(withOwners(hostedIds));
  if (json.includes("$IMPORT$")) throw Error("unexpected text in the sheet");
  fs.writeFileSync(
    arg("sql"),
    "begin;\nset local role authenticated;\nselect set_config('request.jwt.claim.sub','" + admin + "',true);\n" +
      "select import_load('" + file + "', $IMPORT$" + json + "$IMPORT$::jsonb) as result;\n" +
      "set constraints all immediate;\ncommit;\n",
  );
}
await db.exec("set constraints all immediate");
const open = await v("select count(*)::int v from companies c where not exists(select from followups f where f.company_id=c.id and f.status='open')");
const perDay = (await db.query("select due_date::text d, count(*)::int n from followups where status='open' group by 1 order by 1")).rows;
const contacts = await v("select count(*)::int v from contacts");
const notes = await v("select count(*)::int v from activities where type='note' and source='import'");
await db.exec("rollback");
await db.close();

// The report: plain HTML on this computer only (import/*.html is not committed).
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const byRow = Object.fromEntries(check.map((c) => [c.row, c]));
const flagCount = {};
rows.forEach((r) => r.flags.forEach((f) => (flagCount[f] = (flagCount[f] ?? 0) + 1)));
const decided = rows.filter((r) => r.action !== "create");
const warn = rows.filter((r) => byRow[r.row].existing.some((e) => !e.blocking));
const askRe = /confirm|check before|same person|proposal sent|closed|phone not/i;
const ask = rows.filter((r) => r.flags.some((f) => askRe.test(f)));
const html = `<!doctype html><meta charset="utf-8"><title>Import preview</title>
<style>
body{font:14px/1.45 Barlow,Segoe UI,sans-serif;color:#13253a;background:#fff;margin:32px;max-width:1180px}
h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 8px}small,.muted{color:#5b6b80}
.cards{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin:18px 0}
.cards div{border:1px solid #e6eaf0;border-radius:8px;padding:12px 14px}.cards b{display:block;font-size:26px}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #e6eaf0;vertical-align:top}
th{background:#f6f8fb;font-weight:600;font-size:12px}td{font-size:13px}.tag{display:inline-block;padding:1px 7px;border-radius:10px;font-size:12px;margin:0 4px 2px 0;background:#f3f6fa}
.skip{background:#fdecea;color:#b3261e}.merge{background:#fff3e6;color:#9e4a00}.ok{color:#17704a}
.bars div{display:flex;gap:8px;align-items:center;font-size:13px}.bars i{display:inline-block;height:10px;background:#1f6fd1;border-radius:3px}
</style>
<h1>Import preview: the follow-up sheet</h1>
<small>Test run on this computer, ${esc(dayLabel(today))}. Nothing was saved and nothing went online.</small>
<div class="cards">
<div><small>Rows in the sheet</small><b>${rows.length}</b></div>
<div><small>New companies</small><b>${result.created}</b></div>
<div><small>Merged into another row</small><b>${result.merged}</b></div>
<div><small>Skipped</small><b>${result.skipped}</b></div>
<div><small>Without a next step</small><b class="${open ? "skip" : "ok"}">${open}</b></div>
</div>
<p>${contacts} contacts and ${notes} sheet notes come across. Every company gets exactly one next step. The sheet's own dates are all in the past, so ${result.triage} companies get <b>Set the real next step</b>, spread over the next ${days} working days. ${Object.keys(turn).length ? "Owners, in turn: " + bdes.map((k, i) => esc(team.find((t) => t[0] === k)[1]) + " " + Object.values(turn).filter((x) => x === i).length).join(", ") + "." : "Owners are not chosen yet, so all rows go to the pool for now."} Each company's first contact is marked as its decision maker (a CRM rule); BDEs correct it when they learn otherwise.</p>
${ask.length ? `<h2>Needs a person (${ask.length})</h2><p class="muted">Rows the sheet itself says need a decision or a job added by hand after the import.</p><table><tr><th>Row</th><th>Company</th><th>What to do</th></tr>${ask.map((r) => `<tr><td>${r.row}</td><td>${esc(r.name)}</td><td>${r.flags.filter((f) => askRe.test(f)).map(esc).join("<br>")}</td></tr>`).join("")}</table>` : ""}
<h2>Next steps per day</h2><div class="bars">${perDay.map((d) => `<div><span style="width:90px">${esc(dayLabel(d.d))}</span><i style="width:${d.n * 12}px"></i>${d.n}</div>`).join("")}</div>
<h2>Duplicates to decide (${decided.length})</h2>
<p class="muted">The CRM refuses two companies with the same name, phone, email or work domain. By default a repeat inside the sheet is merged into the first row (its contact and note are added there), and a company already in the CRM is skipped.</p>
<table><tr><th>Row</th><th>Company</th><th>Contact</th><th>What happens</th></tr>
${decided.map((r) => `<tr><td>${r.row}</td><td>${esc(r.name)}</td><td>${esc([r.first_name, r.last_name].join(" "))}<br><small>${esc(r.email || r.phone)}</small></td><td><span class="tag ${r.action}">${r.action === "merge" ? "Merge into row " + r.merge_into.row + ": " + esc(rows[r.merge_into.row - 1].name) : "Skip"}</span><br><small>${esc(r.reason)}</small></td></tr>`).join("") || `<tr><td colspan=4>None.</td></tr>`}
</table>
${warn.length ? `<h2>Similar names (not blocked, ${warn.length})</h2><table><tr><th>Row</th><th>Company</th><th>Looks like</th></tr>${warn.map((r) => `<tr><td>${r.row}</td><td>${esc(r.name)}</td><td>${esc(byRow[r.row].existing.filter((e) => !e.blocking).map((e) => e.name).join(", "))}</td></tr>`).join("")}</table>` : ""}
<h2>What the BDEs should check (flags)</h2>
<table><tr><th>Count</th><th>Flag</th></tr>${Object.entries(flagCount).sort((a, b) => b[1] - a[1]).map(([f, n]) => `<tr><td>${n}</td><td>${esc(f)}</td></tr>`).join("")}</table>
<h2>Every row</h2>
<table><tr><th>Row</th><th>Company</th><th>Contact</th><th>Stage</th><th>Time zone</th><th>Next step</th><th>Flags</th></tr>
${rows.map((r) => `<tr><td>${r.row}</td><td>${esc(r.name)}<br><small>${esc([r.company_type.replace("_", " "), r.trades.join(", ")].filter(Boolean).join(" / "))}</small></td><td>${esc([r.first_name, r.last_name].join(" "))}<br><small>${esc(r.email)} ${esc(r.phone)}</small></td><td>${r.action === "create" ? esc(r.lifecycle.replace("_", " ")) : `<span class="tag ${r.action}">${r.action}</span>`}</td><td>${esc(r.zone.split("/")[1].replace("_", " "))}${r.zone_guessed ? " <small>(guess)</small>" : ""}</td><td>${r.action === "create" ? esc(dayLabel(r.next.date)) : ""}</td><td>${r.flags.map((f) => `<span class="tag">${esc(f)}</span>`).join("")}</td></tr>`).join("")}
</table>`;
fs.writeFileSync("import/preview.html", html);
console.log(JSON.stringify({ rows: rows.length, ...result, without_next_step: open, contacts, notes, decided: decided.length, similar: warn.length, days: perDay.length }));
