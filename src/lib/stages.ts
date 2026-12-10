// Stage ladder logic (decisions 31 to 34): the nine stops, where a record sits, what moves next,
// and typed dates for the stage dialogs.

export type JobPayment = {
  id: string;
  amount: number;
  received_at: string;
  method: string;
  note: string | null;
  checked: boolean;
};
export type Job = {
  id: string;
  ref: string;
  name: string;
  stage: "plans_received" | "price_sent" | "won" | "lost";
  campaign: "estimating" | "design";
  price_amount: number | null;
  expected_value: number | null;
  bid_due_date: string | null;
  no_bid_date: boolean;
  decision_due_date: string | null;
  delivery_date: string | null;
  payment_terms: string | null;
  payment_status: "not_due" | "awaiting" | "partly_paid" | "paid" | "written_off";
  won_amount: number | null;
  amount_paid: number | null;
  delivered_at: string | null;
  won_at: string | null;
  lost_at: string | null;
  lost_reason: string | null;
  plans_received_at: string;
  price_sent_at: string | null;
  priced_by: string | null;
  package_confirmed: boolean;
  project_city: string | null;
  project_state: string | null;
  scope_notes: string | null;
  /** Money recorded on a won job; it counts once an admin has checked it (migration 30). */
  payments?: JobPayment[];
  drawings_link: string | null;
};
export type StageInfo = {
  lead_stage: LeadStage;
  lead_stage_at: string;
  lifecycle: string;
  awaiting_job: string | null;
  awaiting_expected_date: string | null;
  reached: Record<LeadStage, string | null>;
  jobs: Job[];
};
export type LeadStage =
  | "new_lead"
  | "samples_sent"
  | "project_asked"
  | "awaiting_project";
export const stops = [
  ["new_lead", "New lead"],
  ["samples_sent", "Samples sent"],
  ["project_asked", "Project asked"],
  ["awaiting_project", "Awaiting project"],
  ["plans_received", "Plans received"],
  ["price_sent", "Price sent"],
  ["won", "Won"],
  ["delivered", "Delivered"],
  ["paid", "Paid"],
] as const;
export type Stop = (typeof stops)[number][0];
// What a dialog does. "samples" opens the composer's Samples tab instead of a dialog.
export type Move =
  | "samples"
  | "asked"
  | "awaiting"
  | "plans"
  | "price"
  | "won"
  | "delivered"
  | "payment"
  | "lost"
  | "nurture"
  | "not_a_fit"
  | "do_not_contact"
  | "back_samples"
  | "rename";
export const moveLabels: Record<Move, string> = {
  samples: "Log samples",
  asked: "Mark project asked",
  awaiting: "Mark awaiting",
  plans: "Record plans",
  price: "Send price",
  won: "Mark won",
  delivered: "Mark delivered",
  payment: "Record payment",
  lost: "Mark lost",
  nurture: "Move to nurture",
  not_a_fit: "Not a fit",
  do_not_contact: "Do not contact",
  back_samples: "Back to Samples sent",
  rename: "Rename",
};

const openJob = (j: Job) =>
  j.stage === "plans_received" ||
  j.stage === "price_sent" ||
  (j.stage === "won" &&
    (j.payment_status === "awaiting" || j.payment_status === "partly_paid"));
const jobRank = (j: Job) =>
  j.stage === "won" ? 3 : j.stage === "price_sent" ? 2 : 1;

/** The open job the ladder follows: the furthest along, then the newest. */
export function activeJob(jobs: Job[]): Job | null {
  return (
    jobs
      .filter(openJob)
      .sort(
        (a, b) =>
          jobRank(b) - jobRank(a) ||
          b.plans_received_at.localeCompare(a.plans_received_at),
      )[0] ?? null
  );
}
export const openJobs = (jobs: Job[]) => jobs.filter(openJob);

/** Index into `stops` of where the record sits now. */
export function position(info: StageInfo, job: Job | null): number {
  if (!job) return stops.findIndex(([k]) => k === info.lead_stage);
  if (job.stage === "plans_received") return 4;
  if (job.stage === "price_sent") return 5;
  if (job.payment_status === "paid") return 8;
  return job.delivered_at ? 7 : 6;
}

/** The single next move offered on the ladder. */
export function nextMove(info: StageInfo, job: Job | null): Move | null {
  if (["nurture", "not_a_fit", "do_not_contact"].includes(info.lifecycle))
    return null;
  if (!job)
    return (
      {
        new_lead: "samples",
        samples_sent: "asked",
        project_asked: "awaiting",
        awaiting_project: "plans",
      } as const
    )[info.lead_stage];
  if (job.stage === "plans_received") return "price";
  if (job.stage === "price_sent") return "won";
  if (job.stage === "won" && job.payment_status !== "paid")
    return job.payment_terms === "pay_after_preview" && !job.delivered_at
      ? "delivered"
      : "payment";
  return null;
}

/** The date each stop was reached, for the labels under the ladder. */
export function reachedDates(info: StageInfo, job: Job | null) {
  const lead = info.reached;
  return [
    lead.new_lead,
    lead.samples_sent,
    lead.project_asked,
    lead.awaiting_project,
    job?.plans_received_at ?? null,
    job?.price_sent_at ?? null,
    job?.won_at ?? null,
    job?.delivered_at ?? null,
    null,
  ];
}

const dayNames = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const monthNames = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
const iso = (d: Date) =>
  d.getUTCFullYear() +
  "-" +
  String(d.getUTCMonth() + 1).padStart(2, "0") +
  "-" +
  String(d.getUTCDate()).padStart(2, "0");
const at = (day: string) => new Date(day + "T00:00:00Z");
export function addDays(day: string, n: number) {
  const d = at(day);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}
/** Saturday and Sunday move to Monday, like the cadence engine. */
export function weekday(day: string) {
  const dow = at(day).getUTCDay();
  return dow === 6 ? addDays(day, 2) : dow === 0 ? addDays(day, 1) : day;
}
/**
 * Time frames for when a client expects to send plans (Awaiting project, decision 74):
 * tomorrow, in 3 days, the end of this week (Friday; on a weekend, the coming Friday) and next week.
 */
export function awaitPicks(today: string): [string, string][] {
  const dow = at(today).getUTCDay();
  const friday = addDays(today, dow === 6 ? 6 : (5 - dow + 7) % 7);
  return [
    ["Tomorrow", weekday(addDays(today, 1))],
    ["In 3 days", weekday(addDays(today, 3))],
    ["End of this week", friday],
    ["Next week", weekday(addDays(today, 7))],
  ];
}
/**
 * Reads what a BDE types into a date box, relative to `today` (YYYY-MM-DD):
 * "today", "tomorrow", "+3" (days), "thu" (next Thursday), "next week", "next thu",
 * "3 dec" or "dec 3", "3 dec 2027", US "12/9" or "12/9/27", "2030-01-08".
 * `rolled` says a day and month already past this year was read as next year, which the date
 * box asks the BDE to confirm (QA item 11). `far` says it is more than a year out.
 */
export function readDay(
  text: string,
  today: string,
): { day: string; rolled: boolean; far: boolean } | null {
  const t = text.trim().toLowerCase().replace(/[.,]/g, " ").replace(/\s+/g, " ");
  if (!t) return null;
  const done =(day: string | null, rolled = false) =>
    day ? { day, rolled, far: day > addDays(today, 365) } : null;
  if (t === "today" || t === "tod") return done(today);
  if (t === "tomorrow" || t === "tom" || t === "tmr") return done(addDays(today, 1));
  if (t === "next week" || t === "nw") return done(weekday(addDays(today, 7)));
  const plus = t.match(/^\+\s*(\d{1,3})$/);
  if (plus) return done(addDays(today, Number(plus[1])));
  const next = t.match(/^next ([a-z]+)$/);
  const name = next ? next[1] : t;
  const dow = dayNames.findIndex((d) => name.startsWith(d) && name.length <= 9);
  if (dow >= 0 && /^[a-z]+$/.test(name)) {
    const gap = (dow - at(today).getUTCDay() + 7) % 7 || 7;
    // "next thu" on a Monday means the Thursday of next week.
    return done(addDays(today, gap + (next && gap < 7 && dow > at(today).getUTCDay() ? 7 : 0)));
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return done(isNaN(at(t).getTime()) ? null : t);
  const build = (year: number, month: number, day: number) => {
    const c = new Date(Date.UTC(year, month, day));
    return c.getUTCMonth() === month && day >= 1 ? iso(c) : null;
  };
  const yearOf = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
  // US style month/day, as clients write it: "12/9", "12/9/27".
  const us = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/);
  if (us) {
    const month = Number(us[1]) - 1, day = Number(us[2]);
    if (us[3]) return done(build(yearOf(us[3]), month, day));
    const here = build(at(today).getUTCFullYear(), month, day);
    if (!here) return null;
    return here < today ? done(build(at(today).getUTCFullYear() + 1, month, day), true) : done(here);
  }
  // "Tue 8 Dec", the way dates are shown, reads back as the same day.
  const s = t.replace(/^(sun|mon|tue|wed|thu|fri|sat)[a-z]* (?=\d+ [a-z])/, "");
  const dayFirst = s.match(/^(\d{1,2}) ([a-z]{3})[a-z]*(?: (\d{4}))?$/);
  const monthFirst = s.match(/^([a-z]{3})[a-z]* (\d{1,2})(?: (\d{4}))?$/);
  if (dayFirst || monthFirst) {
    const day = Number(dayFirst ? dayFirst[1] : monthFirst![2]);
    const month = monthNames.indexOf(dayFirst ? dayFirst[2] : monthFirst![1]);
    const typedYear = dayFirst ? dayFirst[3] : monthFirst![3];
    if (month < 0 || day < 1 || day > 31) return null;
    if (typedYear) return done(build(Number(typedYear), month, day));
    const here = build(at(today).getUTCFullYear(), month, day);
    if (!here) return null;
    return here < today ? done(build(at(today).getUTCFullYear() + 1, month, day), true) : done(here);
  }
  return null;
}
/** The day a typed date means, or null. See readDay. */
export function parseDay(text: string, today: string): string | null {
  return readDay(text, today)?.day ?? null;
}
/** "Tue 8 Dec", the house date style. */
export function dayLabel(day: string | null) {
  if (!day) return "";
  const d = at(day.slice(0, 10));
  return (
    ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()] +
    " " +
    d.getUTCDate() +
    " " +
    ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][
      d.getUTCMonth()
    ]
  );
}
/** The house style with the year added when it is not this year: "Tue 8 Dec 2025". */
export function dayLabelYear(day: string | null, today: string) {
  if (!day) return "";
  const label = dayLabel(day);
  return day.slice(0, 4) === today.slice(0, 4) ? label : label + " " + day.slice(0, 4);
}
/**
 * Reads a typed time: "9", "9pm", "9:30 pm", "21:30", "2130", "noon".
 * A bare 1 to 7 means afternoon (US business calls); 8 to 11 means morning.
 * Returns "HH:MM" (24 hour), or null when it cannot tell.
 */
export function parseClock(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, "").replace(/\./g, ":");
  if (!t) return null;
  if (t === "noon") return "12:00";
  const m = t.match(/^(\d{1,2})(?::?(\d{2}))?(am|pm|a|p)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0),
    half = m[3]?.[0];
  if (min > 59) return null;
  if (half) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (half === "p" ? 12 : 0);
  } else if (!m[2] || m[1].length === 1) {
    if (h > 23) return null;
    if (h >= 1 && h <= 7) h += 12;
  } else if (h > 23) return null;
  return String(h).padStart(2, "0") + ":" + String(min).padStart(2, "0");
}
/** "14:30" becomes "2:30 PM". */
export function clockLabel(clock: string) {
  if (!clock) return "";
  const [h, m] = clock.split(":").map(Number);
  return ((h + 11) % 12) + 1 + ":" + String(m).padStart(2, "0") + (h < 12 ? " AM" : " PM");
}
/** A day with an optional time after it: "mon 9pm", "thu 2:30 pm", "+3 10am". */
export function parseWhen(text: string, today: string): { day: string; time: string } | null {
  const w = readWhen(text, today);
  return w && { day: w.day, time: w.time };
}
/** parseWhen with readDay's flags: a past day read as next year, or more than a year out. */
export function readWhen(
  text: string,
  today: string,
): { day: string; time: string; rolled: boolean; far: boolean } | null {
  const plain = readDay(text, today);
  if (plain) return { ...plain, time: "" };
  const m = text
    .trim()
    .toLowerCase()
    .match(/^(.+?)\s+(?:at\s+)?(noon|\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|a|p)?)$/);
  if (!m) return null;
  const d = readDay(m[1], today),
    c = parseClock(m[2]);
  return d && c ? { ...d, time: c } : null;
}
/** Whole days between two dates or timestamps, for the counts above the ladder. */
export function daysBetween(from: string | null, to: string | null) {
  if (!from || !to) return null;
  const days = Math.round(
    (Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86400000,
  );
  // Out-of-order dates (imports, corrections) show no count rather than a wrong one.
  return days < 0 ? null : days;
}
export const lostReasons = [
  "No reply after price",
  "Price too high",
  "Turnaround too slow",
  "Did it in-house",
  "Went with another estimator or designer",
  "Client did not bid the job, or project cancelled",
  "Did not like the preview",
  "Outside our services",
  "Other",
];
export const notFitReasons = [
  "Does not bid or buy this kind of work",
  "Residential only or too small",
  "Outside our services",
  "Cannot reach the decision maker",
  "Asked not to be contacted",
  "Duplicate",
  "Other",
];
export const paymentTerms = [
  ["pay_after_preview", "Pay after preview"],
  ["half_upfront", "Half up front"],
  ["deposit_milestones", "Deposit and milestones"],
  ["upfront", "Up front"],
  ["other", "Other"],
] as const;

/** What a call at this stage is for, shown under the stage in Today's queue. */
export function callGoal(
  stage: string,
  job?: { delivered_at?: string | null; payment_terms?: string | null },
) {
  switch (stage) {
    case "new_lead":
      return "Send samples";
    case "samples_sent":
      return "Did the samples land?";
    case "project_asked":
      return "Ask for plans";
    case "awaiting_project":
      return "Get the plans";
    case "plans_received":
      return "Send the price";
    case "price_sent":
      return "Chase the price";
    case "won":
      return job?.payment_terms === "pay_after_preview" && !job?.delivered_at
        ? "Confirm delivery"
        : "Collect payment";
    case "nurture":
      return "Check in";
    default:
      return "";
  }
}
/** Dot class for a stage name, matching the legend in DESIGN-SYSTEM section 5. */
export const stageDotClass: Record<string, string> = {
  new_lead: "sNew",
  samples_sent: "sSamples",
  project_asked: "sAsked",
  awaiting_project: "sAwaiting",
  plans_received: "sPlans",
  price_sent: "sPrice",
  won: "sWon",
  lost: "sLost",
  nurture: "sSamples",
};
