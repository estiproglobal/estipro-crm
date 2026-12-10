import type { Company, Person } from "./companies";
import type { Profile } from "./workspace";
export type Step = {
  index: number;
  channel: string;
  date: string;
  purpose: string;
  offset_days?: number;
  also_channel?: string;
  template_key?: string;
  bid_eve?: boolean;
};
export type Reminder = {
  id: string;
  deal_id: string | null;
  name: string;
  due: string;
  due_at: string | null;
  channel: string;
  purpose: string;
  snooze_count: number;
  revision: string;
  pending_payment: boolean;
  bid_due_date: string | null;
  decision_due_date: string | null;
  bid_eve: string | null;
  stage: string | null;
  price_amount: number | null;
  delivery_date: string | null;
  plan: {
    name?: string;
    key?: string;
    index?: number;
    steps?: Step[];
    suggestion: Step;
    tomorrow: string;
  };
};
export type Template = {
  id: string;
  name: string;
  channel: string;
  subject: string | null;
  body: string;
};
export type Entry = {
  id: string;
  at: string;
  kind: string;
  title: string;
  body: string | null;
  outcome: string | null;
  duration_sec: number | null;
  source: string;
  author: string | null;
  job: string | null;
  day: string;
  pinned: boolean;
  /** Set on a redline once its owner or an admin has resolved it. */
  resolved_at?: string | null;
  resolved_by?: string | null;
};
/** A log shown at once on the record while the database confirms it (QA item 2, spec 15). */
export type Pending = { entry: Entry | null; next: string; due: string } | null;
export const outcomes = [
  "connected",
  "gatekeeper",
  "voicemail",
  "no_answer",
  "callback_requested",
  "not_interested",
  "wrong_number",
];
export function localDate(when: Date, zone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: zone,
  }).format(when);
}
export function addDays(day: string, offset: number) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
export function callbackTime(day: string, clock: string, zone: string) {
  if (!day || !clock) return null;
  const target = Date.parse(day + "T" + clock + ":00Z");
  if (!Number.isFinite(target)) return null;
  const offsets = new Set<number>();
  for (const adjust of [-86400000, 86400000]) {
    const utc = new Date(target + adjust);
    const text = new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .format(utc)
      .replace(" ", "T");
    offsets.add(Date.parse(text + "Z") - utc.getTime());
  }
  for (const offset of [...offsets].sort((a, b) => a - b)) {
    const instant = new Date(target - offset);
    const actual = new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(instant);
    if (actual === day + " " + clock) return instant;
  }
  return null;
}
export function mergeFields(t: Template) {
  return [
    ...new Set(
      (String(t.subject ?? "") + " " + t.body).match(/\{[a-z_]+\}/g) ?? [],
    ),
  ].map((s) => s.slice(1, -1));
}
export function mergeText(text: string, fields: Record<string, string>) {
  return text.replace(
    /\{([a-z_]+)\}/g,
    (token, k) => fields[k]?.trim() || token,
  );
}
export function recordFields(
  c: Company,
  p: Person | undefined,
  f: Reminder,
  profile: Profile,
): Record<string, string> {
  return {
    first_name: p?.first_name ?? "",
    company_name: c.name,
    calling_name: profile.calling_name || profile.full_name,
    trade: c.trades.join(", "),
    deal_name: f.deal_id ? f.name : "",
    samples_sent_date: clientDate(c.samples_sent_at),
    price:
      f.price_amount == null ? "" : "$" + Number(f.price_amount).toFixed(2),
    delivery_date: clientDate(f.delivery_date),
    bid_due_date: clientDate(f.bid_due_date),
  };
}
/** Dates in client emails read the US way: "Saturday, December 5". */
export function clientDate(day: string | null | undefined) {
  if (!day) return "";
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(day.slice(0, 10) + "T12:00:00Z"));
}
export function weekdayOnOrAfter(day: string) {
  const dow = new Date(day + "T12:00:00Z").getUTCDay();
  return addDays(day, dow === 6 ? 2 : dow === 0 ? 1 : 0);
}
