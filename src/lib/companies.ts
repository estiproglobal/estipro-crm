import { areaCodes } from "./area-zones";
import { shiftDay, type standardWindow } from "./time";
import { dayLabelYear } from "./stages";
export type Payload = Record<string, unknown>;
export type CompanyCall = (
  action: string,
  p: Payload,
  signal?: AbortSignal,
) => Promise<unknown>;
export type Choice = { id: string; name: string };
export type Company = Choice & {
  ref: string;
  owner: string;
  owner_id: string | null;
  display_stage: string;
  temperature: string;
  lifecycle: string;
  website: string | null;
  company_type: string | null;
  trades: string[];
  source: string | null;
  campaigns: string[];
  city: string | null;
  state: string | null;
  timezone: string;
  calling_window: typeof standardWindow | null;
  discovery: Record<string, string>;
  objections: string[];
  objection_notes: string | null;
  created_at: string;
  last_touch_at: string | null;
  samples_sent_at: string | null;
  next_step: string | null;
  due: string | null;
  due_at?: string | null;
  late: boolean;
  open_deals: number;
  jobs: number;
  paid: number | null;
};
export type Person = {
  id: string;
  first_name: string;
  last_name: string;
  title: string | null;
  email: string | null;
  phone: string | null;
  is_decision_maker: boolean;
};
export type Detail = {
  stage: import("./stages").StageInfo;
  tasks: import("./logging").Reminder[];
  history: import("./logging").Entry[];
  templates: import("./logging").Template[];
  people: Person[];
  deals: {
    ref: string;
    name: string;
    stage: string;
    price_amount: number | null;
    bid_due_date: string | null;
    plans_received_at: string;
    price_sent_at: string | null;
  }[];
  activities: {
    id: string;
    type: string;
    subject: string | null;
    body: string | null;
    occurred_at: string;
    sample_set_ids: string[] | null;
  }[];
};
export type Match = Choice & {
  owner_id: string | null;
  owner: string;
  last_touch_at: string | null;
  reason: string;
  blocking: boolean;
};
export type Directory = {
  cadences: { key: string; name: string }[];
  rows: Company[];
  samples: Choice[];
  staff: Choice[];
  choices: Record<string, string[]>;
  views: {
    id: string;
    user_id?: string;
    name: string;
    filters: Record<string, string>;
    columns: string[];
    sort?: {
      widths?: Record<string, number>;
      order?: { key: string; asc: boolean };
    };
  }[];
};
export const types = [
  "general_contractor",
  "subcontractor",
  "developer_owner",
  "homeowner",
  "architect_designer",
  "engineer",
  "fabricator",
  "supplier",
  "other",
];
export const states: Record<string, string> = {
  "America/New_York":
    "CT DC DE FL GA IN KY MA MD ME MI NC NH NJ NY OH PA RI SC VA VT WV",
  "America/Chicago": "AL AR IA IL KS LA MN MO MS ND NE OK SD TN TX WI",
  "America/Denver": "CO MT NM UT WY",
  "America/Boise": "ID",
  "America/Los_Angeles": "CA NV OR WA",
  "America/Phoenix": "AZ",
  "America/Anchorage": "AK",
  "Pacific/Honolulu": "HI",
};
export function zoneFor(state: string, phone: string) {
  const stateZone = Object.entries(states).find(([, keys]) =>
    keys.split(" ").includes(state.toUpperCase()),
  );
  if (stateZone) return stateZone[0];
  if (phone.trim().startsWith("+") && !phone.trim().startsWith("+1")) return "";
  const digits = phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return (
    Object.entries(areaCodes).find(([, codes]) =>
      codes.split(" ").includes(digits.slice(0, 3)),
    )?.[0] ?? ""
  );
}
export const zonelist = [
  ...new Set([...Object.keys(states), ...Object.keys(areaCodes)]),
].sort();
export const stateList = Object.values(states).join(" ").split(" ").sort();
export const words = (s: string | null | undefined) =>
  s
    ? s === "linkedin"
      ? "LinkedIn"
      : s.replaceAll("_", " ").replace(/^./, (s) => s.toUpperCase())
    : "";
/** House date style, "Tue 8 Dec", with the year only when it is not this year. */
export const dateLabel = (s: string | null | undefined) =>
  s ? dayLabelYear(s.slice(0, 10), shiftDay(new Date())) : "";
/** "Tue 8 Dec", or "Tue 8 Dec, 11:30 PM PKT" for a timed next step (QA item 30). A date with a
 *  clock time is the calendar date in PKT, never the shift day: 4:22 AM Thursday reads "Thu",
 *  not the Wednesday shift it belongs to (decision 86). */
export function dueLabel(day: string, at?: string | null) {
  if (!at) return dateLabel(day);
  const moment = new Date(at);
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Karachi",
  }).format(moment);
  const calendar = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(moment);
  return dateLabel(calendar) + ", " + time + " PKT";
}
export const localTime = (zone: string) =>
  new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: zone,
    timeZoneName: "short",
  }).format(new Date());
export function nextDate(zone: string, days = 2) {
  const day = zone
    ? new Intl.DateTimeFormat("en-CA", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        timeZone: zone,
      }).format(new Date())
    : shiftDay(new Date());
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
export const splitList = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
/** One phone style everywhere: (602) 555-0147 for US numbers, as typed for others (QA item 30). */
export function phoneLabel(raw: string | null | undefined) {
  if (!raw) return "";
  const d = raw.replace(/\D/g, "");
  const n = d.length === 11 && d[0] === "1" ? d.slice(1) : d;
  return n.length === 10 ? "(" + n.slice(0, 3) + ") " + n.slice(3, 6) + "-" + n.slice(6) : raw.trim();
}
/** $1,250.00 */
export const usd = (n: number | string | null | undefined) =>
  n == null || n === ""
    ? ""
    : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(n));
export const message = (e: unknown) =>
  e instanceof Error ? e.message : "Could not save. Try again.";
