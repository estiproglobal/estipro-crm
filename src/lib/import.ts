// Stage 6C: turns the cleaned follow-up sheet (import/README.md) into rows for import_check and
// import_load (PRODUCT-SPEC 11.4). Pure functions so the later in-app import screen can reuse them.
import { zoneFor } from "./companies";
import { addDays, dayLabel, weekday } from "./stages";

export type SheetRow = Record<string, string>;
export type Action = "create" | "merge" | "skip";
export type Choice = { action?: Action; merge_into?: { row: number } | { company: string }; owner?: string | null; reason?: string };
export type Prepared = {
  row: number;
  action: Action;
  merge_into?: { row: number } | { company: string };
  reason: string;
  name: string;
  company_type: string;
  trades: string[];
  first_name: string;
  last_name: string;
  title: string;
  is_dm: boolean;
  email: string;
  extra_emails: string[];
  phone: string;
  city: string;
  state: string;
  zone: string;
  zone_guessed: boolean;
  source: string;
  campaigns: string[];
  lifecycle: string;
  samples_date: string;
  first_date: string;
  note: string;
  owner: string | null;
  next: { channel: string; purpose: string; date: string; triage: boolean };
  flags: string[];
  raw: SheetRow;
};

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and line breaks inside quotes, CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export function readSheet(text: string): SheetRow[] {
  const [head, ...body] = parseCsv(text);
  return body.map((cells) => Object.fromEntries(head.map((h, i) => [h.trim(), (cells[i] ?? "").trim()])));
}

const list = (s: string, sep = /;\s*/) => s.split(sep).map((x) => x.trim()).filter(Boolean);
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/** The next `n` working days after `today`, Monday to Friday. */
export function workingDays(today: string, n: number) {
  const out: string[] = [];
  let d = today;
  while (out.length < n) {
    d = weekday(addDays(d, 1));
    if (!out.includes(d)) out.push(d);
  }
  return out;
}

/**
 * Prepares every sheet row. Rows with a future next date keep it; the rest get a triage step
 * ("Set the real next step") spread evenly over the next `days` working days, per owner,
 * so nobody starts with a pile on one day.
 */
export function prepare(
  sheet: SheetRow[],
  opts: { today: string; days?: number; choices?: Record<number, Choice> },
): Prepared[] {
  const { today, days = 10, choices = {} } = opts;
  const rows: Prepared[] = sheet.map((s, i) => {
    const row = i + 1;
    const c = choices[row] ?? {};
    const phone = s.contact_phone_e164 || "";
    const zone = zoneFor(s.state || "", phone);
    const next = s.next_followup_date;
    // The sheet separates flags with "|". The first contact also becomes the decision maker
    // (a database rule); that is said once in the report rather than flagged on every row.
    const flags = list(s.review_flags || "", /\s*[|;]\s*/);
    if (!zone) flags.push("time zone unknown, set to Eastern until a BDE checks it");
    return {
      row,
      action: c.action ?? "create",
      merge_into: c.merge_into,
      reason: c.reason ?? "",
      name: s.company_name,
      company_type: s.company_type,
      trades: list(s.trades || ""),
      first_name: s.contact_first_name,
      last_name: s.contact_last_name,
      title: s.contact_title,
      is_dm: /^(true|yes|1)$/i.test(s.contact_is_decision_maker || ""),
      email: s.contact_email.toLowerCase(),
      extra_emails: list(s.contact_extra_emails || "", /[;,\s]+/).map((e) => e.toLowerCase()),
      phone,
      city: s.city,
      state: s.state,
      zone: zone || "America/New_York",
      zone_guessed: !zone,
      source: s.source,
      campaigns: list(s.campaigns || "estimating", /[;,]\s*/),
      lifecycle: s.lifecycle || "lead",
      samples_date: isDay(s.samples_sent_date) ? s.samples_sent_date : "",
      first_date: isDay(s.first_contacted_date) ? s.first_contacted_date : "",
      note: s.notes,
      owner: c.owner ?? null,
      next:
        isDay(next) && next > today
          ? { channel: "call", purpose: "Follow up from the old sheet", date: weekday(next), triage: false }
          : {
              channel: "call",
              purpose: isDay(next)
                ? "Set the real next step. The sheet said " + dayLabel(next) + "."
                : "Set the real next step",
              date: "",
              triage: true,
            },
      flags,
      raw: s,
    };
  });
  // Spread the undated steps per owner across the working days, in sheet order.
  const slots = workingDays(today, days);
  const waiting = rows.filter((r) => r.action === "create" && !r.next.date);
  const total: Record<string, number> = {};
  for (const r of waiting) total[r.owner ?? "pool"] = (total[r.owner ?? "pool"] ?? 0) + 1;
  const seen: Record<string, number> = {};
  for (const r of waiting) {
    const who = r.owner ?? "pool";
    const n = (seen[who] = (seen[who] ?? -1) + 1);
    r.next.date = slots[Math.floor((n * slots.length) / total[who])];
  }
  return rows;
}

/** Default choices from the duplicate check: an exact match inside the file merges into the
 * first row; an exact match already in the CRM is skipped until Ali decides. */
export function defaultChoices(
  check: { row: number; existing: { id: string; name: string; blocking: boolean }[]; in_file: { row: number; reason: string }[] }[],
): Record<number, Choice> {
  const out: Record<number, Choice> = {};
  const sorted = [...check].sort((a, b) => a.row - b.row);
  for (const c of sorted) {
    const hit = c.existing.find((e) => e.blocking);
    if (hit) {
      out[c.row] = { action: "skip", reason: "Already in the CRM as " + hit.name };
      continue;
    }
    const first = c.in_file.find((f) => f.row < c.row);
    if (!first) continue;
    // Follow the chain to the row that is actually created, or skip with it.
    let target = first.row;
    while (out[target]?.action === "merge") target = (out[target].merge_into as { row: number }).row;
    out[c.row] =
      out[target]?.action === "skip"
        ? { action: "skip", reason: "Same " + first.reason + " as row " + first.row + ", which is skipped" }
        : { action: "merge", merge_into: { row: target }, reason: "Same " + first.reason + " as row " + first.row };
  }
  return out;
}
