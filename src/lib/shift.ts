import { callableNow, dueState, shiftDay, standardWindow } from "./time";
import { callbackTime, localDate } from "./logging";
import { dayLabel } from "./stages";
import type {
  Company,
  Detail,
  Choice,
  CompanyCall,
  Payload,
} from "./companies";
export type QueueRow = {
  id: string;
  company_id: string;
  deal_id: string | null;
  name: string;
  job: string | null;
  city: string | null;
  state: string | null;
  timezone: string;
  calling_window: typeof standardWindow;
  temperature: string;
  campaigns: string[];
  deal_campaign: string | null;
  stage: string;
  delivered_at?: string | null;
  payment_terms?: string | null;
  price_amount: number | null;
  bid_due_date: string | null;
  contact_name: string;
  title: string | null;
  channel: string;
  purpose: string;
  due_at: string | null;
  due_date: string | null;
  due_shift: string;
  status: string;
  is_triage: boolean;
  cadence: string | null;
  cadence_step: number | null;
};
export type Need = { company_id: string; deal_id: string | null; name: string };
export type CapturedCall = {
  id: string;
  company_id: string | null;
  name: string;
  occurred: string;
  duration_sec: number | null;
  unmatched: boolean;
};
export type Dashboard = {
  at: string;
  shift: string;
  cutoff: string;
  window: typeof standardWindow;
  rows: QueueRow[];
  samples_target: number;
  calls: number;
  connected: number;
  samples: number;
  plans: number;
  week_plans: number;
  bids: {
    id: string;
    company_id: string;
    name: string;
    job: string;
    stage: string;
    bid_due_date: string;
    days_left: number;
  }[];
  needs: Need[];
  untagged: CapturedCall[];
  month: { checked: number; pending: number; estimated_pkr: number };
  rules: {
    mode: string;
    campaign: string | null;
    threshold_usd: number;
    step_usd: number;
    base_pkr: number;
    step_pkr: number;
    paid: number;
  }[];
  outstanding: number;
  /** "Follow-ups today": done and due, counted by due date (decision 58). */
  followups?: { done: number; due: number };
  /** Dialer leads to sort (decision 54). */
  dialer?: import("./dialer").DialerTally;
};
export type Item = {
  company: Company;
  detail: Detail;
  samples: Choice[];
  script: string | null;
};
export type Filters = {
  campaign: string;
  channel: string;
  stage: string;
  sort: string;
};
export const defaultFilters: Filters = {
  campaign: "",
  channel: "",
  stage: "",
  sort: "callable",
};
export const groups = [
  "Overdue",
  "Callable now",
  "Later today",
  "Done today",
] as const;
export function group(r: QueueRow, now: Date, cutoff: string) {
  if (r.status === "done") return groups[3];
  const state = dueState(
    now,
    r.due_date,
    r.due_at ? new Date(r.due_at) : null,
    cutoff,
  );
  if (state === "overdue") return groups[0];
  if (state === "upcoming") return groups[2];
  // A callback whose time has come is a call to make now, even outside their office hours:
  // the client chose that time (R9). Untimed follow-ups still wait for their calling window.
  if (!r.due_at && !callableNow(now, r.timezone, r.calling_window)) return groups[2];
  return groups[1];
}
/**
 * Today's queue puts every open follow-up on a job waiting for its price at the top, in its own
 * "Price due" group (decision 75): plans in hand are the most valuable call of the shift.
 * `group` still says whether that row is overdue, for counts and the due column.
 */
export const queueGroups = ["Price due", ...groups] as const;
export const priceDue = (r: QueueRow) => r.status === "open" && r.stage === "plans_received";
export function queueGroup(r: QueueRow, now: Date, cutoff: string) {
  return priceDue(r) ? queueGroups[0] : group(r, now, cutoff);
}
/** Ready to call in a Follow-up mode session: open, not triage, due, and their office is open. */
export function focusable(r: QueueRow, now: Date) {
  return (
    r.status === "open" &&
    !r.is_triage &&
    (!r.due_at || Date.parse(r.due_at) <= now.getTime()) &&
    // A callback whose time has come is ready even outside office hours (R9).
    (!!r.due_at || callableNow(now, r.timezone, r.calling_window))
  );
}
export function ordered(rows: QueueRow[], f: Filters) {
  const heat = (r: QueueRow) => ["hot", "warm", "cold"].indexOf(r.temperature);
  const due = (r: QueueRow) =>
    r.due_at ? Date.parse(r.due_at) : Date.parse(r.due_shift + "T01:00:00Z");
  return rows
    .filter(
      (r) =>
        (!f.campaign ||
          (r.deal_campaign ? [r.deal_campaign] : (r.campaigns ?? [])).includes(
            f.campaign,
          )) &&
        (!f.channel || r.channel === f.channel) &&
        (!f.stage || r.stage === f.stage),
    )
    .sort((a, b) => {
      if (f.sort === "due")
        return due(a) - due(b) || a.name.localeCompare(b.name);
      if (f.sort === "temperature")
        return (
          heat(a) - heat(b) || due(a) - due(b) || a.name.localeCompare(b.name)
        );
      return (
        Number(!a.due_at) - Number(!b.due_at) ||
        (a.due_at && b.due_at ? due(a) - due(b) : 0) ||
        heat(a) - heat(b) ||
        due(a) - due(b) ||
        a.name.localeCompare(b.name)
      );
    });
}
export const clockText = (
  time: Date | string,
  zone: string,
  zoneName = false,
) =>
  new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: zone,
    ...(zoneName ? { timeZoneName: "short" as const } : {}),
  }).format(new Date(time));
/** House date style, "Tue 8 Dec". */
export const shortDate = (s: string) => dayLabel(s);
export function lateAge(r: QueueRow, now: Date, cutoff: string) {
  if (r.due_at) {
    const m = Math.floor((now.getTime() - Date.parse(r.due_at)) / 60000);
    return m >= 1440
      ? Math.floor(m / 1440) + "d"
      : m >= 60
        ? Math.floor(m / 60) + "h"
        : m + "m";
  }
  return (
    Math.round(
      (Date.parse(shiftDay(now, cutoff)) - Date.parse(r.due_shift)) / 86400000,
    ) + "d"
  );
}
export function zoneBand(
  shift: string,
  zone: string,
  w: typeof standardWindow,
) {
  const start = Date.parse(shift + "T17:00:00+05:00"),
    end = start + 10 * 3600000,
    bands: { left: number; width: number }[] = [];
  for (const day of new Set([
    localDate(new Date(start), zone),
    localDate(new Date(end), zone),
  ])) {
    if (!w.days.includes(new Date(day + "T12:00:00Z").getUTCDay() || 7))
      continue;
    const a = callbackTime(day, w.start, zone),
      b = callbackTime(day, w.end, zone);
    if (a && b) {
      const left = Math.max(start, a.getTime()),
        right = Math.min(end, b.getTime());
      if (right > left)
        bands.push({
          left: (left - start) / 360000,
          width: (right - left) / 360000,
        });
    }
  }
  return bands;
}
export async function shiftCall<T>(
  execute: CompanyCall,
  name: string,
  p: Payload = {},
): Promise<T> {
  const v = await execute(name, p);
  if (v && typeof v === "object" && "failure" in v)
    throw Error(String(v.failure));
  return v as T;
}
