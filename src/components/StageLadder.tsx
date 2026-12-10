"use client";
import { useEffect, useId, useState } from "react";
import { Modal } from "./Command";
import { DayField } from "./Controls";
import { message, type CompanyCall } from "../lib/companies";
import { shiftDay } from "../lib/time";
import {
  activeJob,
  addDays,
  dayLabel,
  daysBetween,
  lostReasons,
  moveLabels,
  nextMove,
  notFitReasons,
  openJobs,
  parseDay,
  paymentTerms,
  position,
  reachedDates,
  stops,
  weekday,
  awaitPicks,
  type Job,
  type Move,
  type StageInfo,
} from "../lib/stages";

const usd = (n: number | null | undefined) =>
  n == null
    ? ""
    : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
/** Reads "$1,250", "1250.50" or "1,250" (QA item 19). NaN when it is not a number. */
export const money = (s: string | undefined) => {
  const t = (s ?? "").replace(/[$,\s]/g, "");
  return t && /^-?\d*\.?\d+$/.test(t) ? Number(t) : NaN;
};
/** "www.example.com/plans" becomes "https://www.example.com/plans" (QA item 35). */
export const link = (s: string | undefined) => {
  const t = (s ?? "").trim();
  return !t || /^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : "https://" + t;
};
const saved: Record<Move, string> = {
  samples: "Samples logged.",
  asked: "Moved to Project asked.",
  awaiting: "Moved to Awaiting project.",
  plans: "Plans recorded.",
  price: "Price sent.",
  won: "Job won.",
  delivered: "Marked delivered.",
  payment: "Payment recorded. A manager checks it before it counts.",
  lost: "Job lost.",
  nurture: "Moved to Nurture.",
  not_a_fit: "Closed as not a fit.",
  do_not_contact: "Marked do not contact.",
  back_samples: "Moved back to Samples sent.",
  rename: "Job renamed.",
};
const qualifiers = [
  ["building", "Building", [["home", "Home"], ["commercial", "Commercial"]]],
  ["work", "Work", [["new", "New"], ["addition", "Addition"], ["remodel", "Remodel"], ["repair", "Repair"]]],
  ["has", "They have", [["plans", "Plans"], ["sketch", "A sketch"], ["photos", "Photos"], ["none", "Nothing yet"]]],
  ["purpose", "Drawings for", [["permit", "Permit"], ["bid", "Bidding"], ["fabrication", "Fabrication"]]],
  ["city_comments", "City comments to answer?", [["yes", "Yes"], ["no", "No"]]],
] as const;

/** The stage ladder: nine stops, the current one ringed, the next one an amber button. */
export function StageLadder({
  info,
  canEdit,
  open,
}: {
  info: StageInfo;
  canEdit: boolean;
  open: (move: Move, job: Job | null) => void;
}) {
  const job = activeJob(info.jobs);
  const here = position(info, job);
  const next = nextMove(info, job);
  const dates = reachedDates(info, job);
  // M moves to the next stage when no field has focus.
  useEffect(() => {
    if (!canEdit || !next) return;
    function key(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (e.key.toLowerCase() !== "m" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (t.closest("input,textarea,select,[contenteditable],dialog")) return;
      e.preventDefault();
      open(next!, job);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [canEdit, next, job, open]);
  return (
    <section className="ladder" aria-label="Stage">
      <div className="ladderGroups">
        <span>Next job, on the company</span>
        <span>{job ? job.name + " " + job.ref : "The job, on the deal"}</span>
      </div>
      <ol>
        {stops.map(([key, label], i) => {
          // Lead stops a job skipped (no date reached) look skipped, not done.
          const state =
            i < here
              ? !dates[i] && i >= 2 && i <= 3
                ? "skipped"
                : "done"
              : i === here
                ? "current"
                : i === here + 1 && next
                  ? "next"
                  : "future";
          const gap = i < here ? daysBetween(dates[i], dates[i + 1] ?? null) : null;
          const leadTarget =
            canEdit && !job && i <= 3 && i !== here && (key === "project_asked" || key === "awaiting_project" || (key === "samples_sent" && here > 1));
          return (
            <li key={key} className={state} data-stage={key}>
              <i aria-hidden="true" />
              {gap !== null && i < 8 && <em>{gap === 0 ? "same day" : gap + (gap === 1 ? " day" : " days")}</em>}
              {state === "next" && canEdit ? (
                <button className="moveBtn" onClick={() => open(next!, job)}>
                  {moveLabels[next!]}
                </button>
              ) : leadTarget ? (
                <button
                  className="stopBtn"
                  onClick={() =>
                    open(key === "awaiting_project" ? "awaiting" : key === "project_asked" ? "asked" : "back_samples", null)
                  }
                >
                  {label}
                </button>
              ) : (
                <b>
                  {label}
                  {state === "current" && <small>Now</small>}
                </b>
              )}
              <span>
                {state === "next" ? (canEdit ? "Press M" : label) : state === "skipped" ? "Skipped" : dates[i] ? dayLabel(dates[i]) : ""}
              </span>
              {key === "awaiting_project" && here === 3 && info.awaiting_expected_date && (
                <span className="awaitNote">
                  {info.awaiting_job ? info.awaiting_job + ", expected " : "Expected "}
                  {dayLabel(info.awaiting_expected_date)}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T | "";
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      {options.map(([k, l]) => (
        <button type="button" key={k} aria-pressed={value === k} onClick={() => onChange(k)}>
          {l}
        </button>
      ))}
    </fieldset>
  );
}

const titles: Record<Move, string> = {
  samples: "Log samples",
  asked: "Move to Project asked",
  awaiting: "Move to Awaiting project",
  plans: "Record plans",
  price: "Send the price",
  won: "Mark the job won",
  delivered: "Mark the preview delivered",
  payment: "Record a payment",
  lost: "Mark the job lost",
  nurture: "Move to nurture",
  not_a_fit: "Close as not a fit",
  do_not_contact: "Do not contact",
  back_samples: "Back to Samples sent",
  rename: "Rename the job",
};

/** One dialog per move. It asks only for what that stage needs (DATA-MODEL section 4). */
export function StageDialog({
  move,
  job,
  info,
  company,
  call,
  close,
  done,
  manager = false,
}: {
  move: Exclude<Move, "samples">;
  job: Job | null;
  info: StageInfo;
  company: string;
  call: CompanyCall;
  close: () => void;
  done: (notice: string) => void;
  /** Managers may record a payment above the open balance (QA item 7). */
  manager?: boolean;
}) {
  const today = shiftDay(new Date());
  const lastJob = !!job && openJobs(info.jobs).length === 1;
  const [f, setF] = useState<Record<string, string>>(() => ({
    campaign: "estimating",
    nextChannel: "call",
    nextPurpose:
      move === "plans" ? "Give them the price" : "Ask what they are bidding next",
    // The price call is the most valuable of the shift: due today by default (decision 75).
    nextDate: move === "plans" ? today : weekday(addDays(today, 7)),
    amount: String(
      move === "payment"
        ? Math.max(0, (job?.won_amount ?? 0) - (job?.amount_paid ?? 0))
        : (job?.price_amount ?? ""),
    ),
    method: "Payoneer",
    date: today,
    terms: "pay_after_preview",
    expected: info.awaiting_expected_date ?? "",
    // The job they said they would send is usually the one that arrived (QA item 35).
    name: move === "plans" ? (info.awaiting_job ?? "") : move === "rename" ? (job?.name ?? "") : "",
    paidMethod: "Payoneer",
    paidDate: today,
  }));
  const [paidNow, setPaidNow] = useState(false);
  const [override, setOverride] = useState(false);
  const owed = Math.max(0, (job?.won_amount ?? job?.price_amount ?? 0) - (job?.amount_paid ?? 0));
  const [noBid, setNoBid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Changing any field clears the last error, so a fixed amount no longer shows it (R4).
  const set = (k: string) => (v: string) => {
    setError("");
    setF((x) => ({ ...x, [k]: v }));
  };
  const input = (k: string) => ({
    value: f[k] ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(k)(e.target.value),
  });
  const needsNext = move === "plans" || (move === "lost" && lastJob);
  const design = move === "plans" && f.campaign === "design";
  const warnings: string[] = [];
  if (move === "plans" && !design && !noBid && f.bid && f.nextDate && f.nextDate > f.bid)
    warnings.push("The next step is after the bid date. Follow up before the bid.");
  if (move === "payment" && money(f.amount) > owed)
    warnings.push(
      "That is more than the " + usd(owed) + " still owed on this job." +
        (manager ? " Tick the box below to record it anyway." : " A manager can record it."),
    );
  if (move === "price") {
    if (f.delivery && job?.bid_due_date && f.delivery >= job.bid_due_date)
      warnings.push("Delivery is on or after the bid date. Deliver before the bid.");
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    // The house message for an empty or wrong field, not the browser's own bubble (R7).
    const bad = (e.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>("input:invalid, select:invalid, textarea:invalid");
    if (bad) {
      // "Price, USD" reads "Price is needed."; "Note (required)" reads "Note is needed."
      const name = bad.labels?.[0]?.textContent?.replace(/\(.*?\)/g, "").split(",")[0].trim() || "This field";
      setError(bad.validity.valueMissing ? name + " is needed." : bad.validationMessage || "Check " + name + ".");
      bad.focus();
      return;
    }
    const amount = money(f.amount);
    if ((move === "price" || move === "payment" || move === "won") && !(amount > 0)) {
      setError(
        move === "price"
          ? "Price must be more than $0. Type it like 1250 or $1,250."
          : "The amount must be more than $0. Type it like 1250 or $1,250.",
      );
      return;
    }
    if (move === "won" && paidNow && !(money(f.paidAmount) > 0)) {
      setError("Type the amount already received, like 300 or $300.");
      return;
    }
    if (move === "payment" && amount > owed && !(manager && override)) {
      setError("That is more than the " + usd(owed) + " still owed. Check the amount.");
      return;
    }
    if ((move === "not_a_fit" || move === "lost") && f.reason === "Other" && !f.note?.trim()) {
      setError("Say why in the note.");
      return;
    }
    setBusy(true);
    const next = needsNext ? { channel: f.nextChannel, purpose: f.nextPurpose, date: f.nextDate } : undefined;
    const base = { company, deal: job?.id, next };
    const p: Record<string, unknown> =
      move === "asked"
        ? { ...base, kind: "lead", stage: "project_asked" }
        : move === "back_samples"
          ? { ...base, kind: "lead", stage: "samples_sent" }
          : move === "awaiting"
            ? { ...base, kind: "lead", stage: "awaiting_project", expected: f.expected }
            : move === "plans"
              ? {
                  ...base,
                  kind: "plans",
                  name: f.name,
                  campaign: f.campaign,
                  bid_date: noBid || design ? null : f.bid,
                  decision_date: noBid && !design ? f.decision : null,
                  ...(design
                    ? {
                        project_city: f.city,
                        project_state: f.state,
                        qualifiers: Object.fromEntries(
                          [...qualifiers.map(([k]) => k as string), "needed_by"]
                            .filter((k) => f["q_" + k])
                            .map((k) => [k, f["q_" + k]]),
                        ),
                      }
                    : {}),
                }
              : move === "price"
                ? {
                    ...base,
                    kind: "price",
                    price: amount,
                    delivery: f.delivery,
                    package_confirmed: f.package_confirmed === "yes",
                    project_city: f.city,
                    project_state: f.state,
                    scope_notes: f.scope,
                  }
                : move === "rename"
                  ? { ...base, kind: "rename", name: f.name }
                : move === "won"
                  ? {
                      ...base,
                      kind: "won",
                      terms: f.terms,
                      amount,
                      ...(paidNow
                        ? { paid_amount: money(f.paidAmount), paid_date: f.paidDate, paid_method: f.paidMethod }
                        : {}),
                    }
                  : move === "delivered"
                    ? { ...base, kind: "delivered", date: f.date }
                    : move === "payment"
                      ? { ...base, kind: "payment", amount, date: f.date, method: f.method, note: f.note, override: manager && override }
                      : move === "lost"
                        ? { ...base, kind: "lost", reason: f.reason, note: f.note }
                        : { ...base, kind: move, reason: f.reason, note: f.note };
    try {
      await call("stage", p);
      done(saved[move]);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }
  return (
    <Modal title={titles[move]} close={close}>
      <form className="stageForm" onSubmit={submit} noValidate>
        {move === "asked" && <p>You asked them for a job. Follow-ups switch to a weekly call or email.</p>}
        {move === "back_samples" && <p>The company goes back to Samples sent and its follow-up date stays the same.</p>}
        {move === "awaiting" && (
          <>
            <p>Pick when they expect to send plans, or type a day.</p>
            <DayField
              label="Expected by"
              value={f.expected}
              onChange={set("expected")}
              today={today}
              required
              picks={awaitPicks(today)}
              calendar
            />
          </>
        )}
        {move === "plans" && (
          <>
            <p>Only the campaign and the next step are needed now. Fill in the rest later.</p>
            <label>
              Job name
              <input autoFocus placeholder="Add it later if you do not know it yet" {...input("name")} />
            </label>
            <Choice label="Campaign" options={[["estimating", "Estimating"], ["design", "Design"]] as const} value={f.campaign as "estimating"} onChange={set("campaign")} />
            {design ? (
              <>
                <div className="formPair">
                  <label>
                    Project city
                    <input {...input("city")} />
                  </label>
                  <label>
                    Project state
                    <input maxLength={2} value={f.state ?? ""} onChange={(e) => set("state")(e.target.value.toUpperCase())} />
                  </label>
                </div>
                {qualifiers.map(([k, label, opts]) => (
                  <Choice key={k} label={label} options={opts} value={(f["q_" + k] ?? "") as string} onChange={set("q_" + k)} />
                ))}
                <DayField label="Needed by" value={f.q_needed_by ?? ""} onChange={set("q_needed_by")} today={today} picks={false} />
              </>
            ) : (
              <>
                {noBid ? (
                  <DayField label="Decision expected" value={f.decision ?? ""} onChange={set("decision")} today={today} />
                ) : (
                  <DayField label="Bid due" value={f.bid ?? ""} onChange={set("bid")} today={today} picks={false} />
                )}
                <label className="checkLine">
                  <input type="checkbox" checked={noBid} onChange={(e) => setNoBid(e.target.checked)} /> No bid date
                </label>
              </>
            )}
          </>
        )}
        {move === "rename" && (
          <label>
            Job name
            <input required autoFocus {...input("name")} />
          </label>
        )}
        {move === "price" && job && (
          <>
            <label>
              Price, USD
              <input required autoFocus inputMode="decimal" {...input("amount")} />
            </label>
            <DayField
              label="Delivery date"
              value={f.delivery ?? ""}
              onChange={set("delivery")}
              today={today}
              required
              calendar
              picks={[
                ["Tomorrow", weekday(addDays(today, 1))],
                ["In 3 days", weekday(addDays(today, 3))],
              ]}
            />
            {job.campaign === "estimating" ? (
              <label className="checkLine">
                <input type="checkbox" checked={f.package_confirmed === "yes"} onChange={(e) => set("package_confirmed")(e.target.checked ? "yes" : "")} />
                Drawings, specs and addenda confirmed complete
              </label>
            ) : (
              <>
                <label>
                  Project city
                  <input defaultValue={job.project_city ?? ""} onChange={(e) => set("city")(e.target.value)} />
                </label>
                <label>
                  Project state
                  <input maxLength={2} defaultValue={job.project_state ?? ""} onChange={(e) => set("state")(e.target.value.toUpperCase())} />
                </label>
              </>
            )}
            <label>
              Notes (optional)
              <textarea defaultValue={job.scope_notes ?? ""} onChange={(e) => set("scope")(e.target.value)} />
            </label>
          </>
        )}
        {move === "won" && (
          <>
            <label>
              Won amount, USD
              <input required autoFocus inputMode="decimal" {...input("amount")} />
            </label>
            <Choice label="Payment terms" options={paymentTerms} value={f.terms as "upfront"} onChange={set("terms")} />
            <label className="checkLine">
              <input type="checkbox" checked={paidNow} onChange={(e) => setPaidNow(e.target.checked)} /> Payment already received
            </label>
            {paidNow && (
              <>
                <label>
                  Amount received, USD
                  <input required inputMode="decimal" {...input("paidAmount")} />
                </label>
                <DayField label="Received on" value={f.paidDate} onChange={set("paidDate")} today={today} required picks={false} max={today} />
                <Choice label="Method" options={[["Payoneer", "Payoneer"], ["Stripe", "Stripe"], ["Other", "Other"]] as const} value={f.paidMethod as "Other"} onChange={set("paidMethod")} />
              </>
            )}
          </>
        )}
        {move === "delivered" && <DayField label="Delivered on" value={f.date} onChange={set("date")} today={today} required picks={false} max={today} />}
        {move === "payment" && (
          <>
            <p>
              Won {usd(job?.won_amount)}, received so far {usd(job?.amount_paid ?? 0)}, still owed {usd(owed)}. A manager
              checks the payment before it counts.
            </p>
            <label>
              Amount received, USD
              <input required autoFocus inputMode="decimal" {...input("amount")} />
            </label>
            <DayField label="Received on" value={f.date} onChange={set("date")} today={today} required picks={false} max={today} />
            {manager && money(f.amount) > owed && (
              <label className="checkLine">
                <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} /> Record it anyway
              </label>
            )}
            <Choice label="Method" options={[["Payoneer", "Payoneer"], ["Stripe", "Stripe"], ["Other", "Other"]] as const} value={f.method as "Other"} onChange={set("method")} />
          </>
        )}
        {(move === "lost" || move === "not_a_fit" || move === "do_not_contact" || move === "nurture") && (
          <>
            {move === "nurture" ? (
              <label>
                Why not now?
                <input autoFocus placeholder="Slow season, call back in spring" {...input("reason")} />
              </label>
            ) : (
              <Choice
                label="Reason"
                options={(move === "lost" ? lostReasons : move === "not_a_fit" ? notFitReasons : ["Asked not to be contacted"]).map((r) => [r, r] as const)}
                value={(f.reason ?? "") as string}
                onChange={set("reason")}
              />
            )}
            {(move === "lost" || move === "not_a_fit") && (
              <label>
                Note {f.reason === "Other" ? "(required)" : "(optional)"}
                <input required={f.reason === "Other"} {...input("note")} />
              </label>
            )}
            {move === "do_not_contact" && <p>All follow-ups stop now. Open jobs go to a manager to review.</p>}
          </>
        )}
        {needsNext && (
          <fieldset className="nextStepBox">
            <legend>{move === "plans" ? "Next step on this job" : "Next step for the company"}</legend>
            <Choice label="Channel" options={[["call", "Call"], ["email", "Email"], ["text", "Text"]] as const} value={f.nextChannel as "call"} onChange={set("nextChannel")} />
            <label>
              Purpose
              <input required {...input("nextPurpose")} />
            </label>
            <DayField
              label="When"
              value={f.nextDate}
              onChange={set("nextDate")}
              today={today}
              required
              calendar
              picks={
                move === "plans"
                  ? [
                      ["Today", today],
                      ["Tomorrow", weekday(addDays(today, 1))],
                    ]
                  : true
              }
            />
          </fieldset>
        )}
        {warnings.length > 0 && (
          <ul className="stageWarnings" aria-label="Check before sending">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="coActions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primaryBtn" disabled={busy || ((move === "lost" || move === "not_a_fit" || move === "do_not_contact") && !f.reason)}>
            {titles[move].replace("Mark the job", "Mark").replace("Mark the preview", "Mark")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
