"use client";
import { useEffect, useId, useState } from "react";
import { Modal } from "./Command";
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
  type Job,
  type Move,
  type StageInfo,
} from "../lib/stages";

const usd = (n: number | null | undefined) =>
  n == null
    ? ""
    : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);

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
            <li key={key} className={state}>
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
              {key === "awaiting_project" && here === 3 && info.awaiting_job && (
                <span className="awaitNote">
                  {info.awaiting_job}, expected {dayLabel(info.awaiting_expected_date)}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** A date box that reads typed dates ("thu", "+3", "9 jan") and offers quick picks. */
export function DayField({
  label,
  value,
  onChange,
  today,
  required = false,
  picks = true,
}: {
  label: string;
  value: string;
  onChange: (day: string) => void;
  today: string;
  required?: boolean;
  picks?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState(value ? dayLabel(value) : "");
  const parsed = parseDay(text, today);
  return (
    <div className="dayField">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        value={text}
        required={required}
        placeholder="Type thu, +3 or 9 jan"
        aria-invalid={text !== "" && !parsed && text !== dayLabel(value)}
        onChange={(e) => {
          setText(e.target.value);
          const d = parseDay(e.target.value, today);
          if (d) onChange(d);
        }}
        onBlur={() => value && setText(dayLabel(value))}
      />
      {picks && (
        <div className="dayPicks">
          {[
            ["Tomorrow", weekday(addDays(today, 1))],
            ["+3", weekday(addDays(today, 3))],
            ["Next week", weekday(addDays(today, 7))],
          ].map(([l, d]) => (
            <button
              type="button"
              key={l}
              aria-pressed={value === d}
              onClick={() => {
                onChange(d);
                setText(dayLabel(d));
              }}
            >
              {l}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Choice<T extends string>({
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
}: {
  move: Exclude<Move, "samples">;
  job: Job | null;
  info: StageInfo;
  company: string;
  call: CompanyCall;
  close: () => void;
  done: (notice: string) => void;
}) {
  const today = shiftDay(new Date());
  const lastJob = !!job && openJobs(info.jobs).length === 1;
  const [f, setF] = useState<Record<string, string>>(() => ({
    campaign: "estimating",
    nextChannel: "call",
    nextPurpose:
      move === "plans" ? "Review the plans and send a price" : "Ask what they are bidding next",
    nextDate: weekday(addDays(today, move === "plans" ? 1 : 7)),
    amount: String(
      move === "payment"
        ? Math.max(0, (job?.won_amount ?? 0) - (job?.amount_paid ?? 0))
        : (job?.price_amount ?? ""),
    ),
    method: "Payoneer",
    date: today,
    terms: "pay_after_preview",
    job: info.awaiting_job ?? "",
    expected: info.awaiting_expected_date ?? "",
  }));
  const [noBid, setNoBid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: string) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const input = (k: string) => ({
    value: f[k] ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(k)(e.target.value),
  });
  const needsNext = move === "plans" || (move === "lost" && lastJob);
  const warnings: string[] = [];
  if (move === "price") {
    if (!f.priced_by?.trim()) warnings.push("No scope team member named.");
    if (job?.campaign === "estimating" && f.package_confirmed !== "yes")
      warnings.push("Drawings, specs and addenda not confirmed complete.");
    if (f.delivery && job?.bid_due_date && f.delivery >= job.bid_due_date)
      warnings.push("Delivery is on or after the bid date. Deliver before the bid.");
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const next = needsNext ? { channel: f.nextChannel, purpose: f.nextPurpose, date: f.nextDate } : undefined;
    const base = { company, deal: job?.id, next };
    const p: Record<string, unknown> =
      move === "asked"
        ? { ...base, kind: "lead", stage: "project_asked" }
        : move === "back_samples"
          ? { ...base, kind: "lead", stage: "samples_sent" }
          : move === "awaiting"
            ? { ...base, kind: "lead", stage: "awaiting_project", job: f.job, expected: f.expected }
            : move === "plans"
              ? {
                  ...base,
                  kind: "plans",
                  name: f.name,
                  campaign: f.campaign,
                  drawings: f.drawings,
                  bid_date: noBid ? null : f.bid,
                  decision_date: noBid ? f.decision : null,
                }
              : move === "price"
                ? {
                    ...base,
                    kind: "price",
                    price: f.amount,
                    delivery: f.delivery,
                    priced_by: f.priced_by,
                    package_confirmed: f.package_confirmed === "yes",
                    project_city: f.city,
                    project_state: f.state,
                    scope_notes: f.scope,
                  }
                : move === "won"
                  ? { ...base, kind: "won", terms: f.terms, amount: f.amount }
                  : move === "delivered"
                    ? { ...base, kind: "delivered", date: f.date }
                    : move === "payment"
                      ? { ...base, kind: "payment", amount: f.amount, date: f.date, method: f.method, note: f.note }
                      : move === "lost"
                        ? { ...base, kind: "lost", reason: f.reason, note: f.note }
                        : { ...base, kind: move, reason: f.reason };
    try {
      await call("stage", p);
      done(titles[move].replace(/^(Mark|Move to|Record|Send) /, "") + ": saved.");
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }
  return (
    <Modal title={titles[move]} close={close}>
      <form className="stageForm" onSubmit={submit}>
        {move === "asked" && <p>You asked them for a job. Follow-ups switch to a weekly call or email.</p>}
        {move === "back_samples" && <p>The company goes back to Samples sent and its follow-up date stays the same.</p>}
        {move === "awaiting" && (
          <>
            <label>
              Which job will they send?
              <input required autoFocus placeholder="Fire Station 12 remodel" {...input("job")} />
            </label>
            <DayField label="When do they expect to send it?" value={f.expected} onChange={set("expected")} today={today} required />
          </>
        )}
        {move === "plans" && (
          <>
            <label>
              Job name
              <input required autoFocus placeholder="Harbor Point Medical Office" {...input("name")} />
            </label>
            <Choice label="Campaign" options={[["estimating", "Estimating"], ["design", "Design"]] as const} value={f.campaign as "estimating"} onChange={set("campaign")} />
            <label>
              Drawings link
              <input required type="url" placeholder="https://" {...input("drawings")} />
            </label>
            {noBid ? (
              <DayField label="Decision expected" value={f.decision ?? ""} onChange={set("decision")} today={today} required />
            ) : (
              <DayField label="Bid due" value={f.bid ?? ""} onChange={set("bid")} today={today} required picks={false} />
            )}
            <label className="checkLine">
              <input type="checkbox" checked={noBid} onChange={(e) => setNoBid(e.target.checked)} /> No bid date
            </label>
          </>
        )}
        {move === "price" && job && (
          <>
            <label>
              Price, USD
              <input required autoFocus inputMode="decimal" {...input("amount")} />
            </label>
            <DayField label="Delivery date" value={f.delivery ?? ""} onChange={set("delivery")} today={today} required />
            <label>
              Priced by (scope team)
              <input {...input("priced_by")} />
            </label>
            {job.campaign === "estimating" ? (
              <label className="checkLine">
                <input type="checkbox" checked={f.package_confirmed === "yes"} onChange={(e) => set("package_confirmed")(e.target.checked ? "yes" : "")} />
                Drawings, specs and addenda confirmed complete
              </label>
            ) : (
              <>
                <label>
                  Project city
                  <input required defaultValue={job.project_city ?? ""} onChange={(e) => set("city")(e.target.value)} />
                </label>
                <label>
                  Project state
                  <input required maxLength={2} defaultValue={job.project_state ?? ""} onChange={(e) => set("state")(e.target.value.toUpperCase())} />
                </label>
                <label>
                  Scope notes: inclusions, exclusions, revision rounds
                  <textarea required defaultValue={job.scope_notes ?? ""} onChange={(e) => set("scope")(e.target.value)} />
                </label>
              </>
            )}
          </>
        )}
        {move === "won" && (
          <>
            <label>
              Won amount, USD
              <input required autoFocus inputMode="decimal" {...input("amount")} />
            </label>
            <Choice label="Payment terms" options={paymentTerms} value={f.terms as "upfront"} onChange={set("terms")} />
          </>
        )}
        {move === "delivered" && <DayField label="Delivered on" value={f.date} onChange={set("date")} today={today} required picks={false} />}
        {move === "payment" && (
          <>
            <p>
              Won {usd(job?.won_amount)}, received so far {usd(job?.amount_paid ?? 0)}. A manager checks the payment before it counts.
            </p>
            <label>
              Amount received, USD
              <input required autoFocus inputMode="decimal" {...input("amount")} />
            </label>
            <DayField label="Received on" value={f.date} onChange={set("date")} today={today} required picks={false} />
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
            {move === "lost" && (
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
            <DayField label="When" value={f.nextDate} onChange={set("nextDate")} today={today} required />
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
