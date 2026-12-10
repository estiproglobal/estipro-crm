"use client";
// Stage 7B (PLAN-7 section 2a): what only an admin can do. Check or remove a payment, move a job
// back, reopen a job, reopen a closed company. Anything that opens a record again asks for its
// next step, so the follow-up rule holds.
import { useState } from "react";
import { Modal } from "./Command";
import { DayField, Select } from "./Controls";
import { Choice } from "./StageLadder";
import { message, type CompanyCall } from "../lib/companies";
import { shiftDay } from "../lib/time";
import {
  addDays,
  dayLabel,
  weekday,
  type Job,
  type JobPayment,
} from "../lib/stages";

const usd = (n: number | null | undefined) =>
  "$" +
  Number(n ?? 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export type AdminMove =
  | {
      kind: "reject_payment";
      payment: { id: string; amount: number };
      job: string;
    }
  | { kind: "move_back"; job: Job }
  | { kind: "reopen_job"; job: Job }
  | { kind: "reopen_company"; company: string; name: string };

const titles = {
  reject_payment: "Remove this payment",
  move_back: "Move back to Plans received",
  reopen_job: "Reopen this job",
  reopen_company: "Reopen this company",
};
const saved = {
  reject_payment: "Payment removed. The BDE has been told.",
  move_back: "Job moved back to Plans received.",
  reopen_job: "Job reopened with its next step.",
  reopen_company: "Company reopened with its next step.",
};

/** One small dialog per admin action. */
export function AdminDialog({
  move,
  call,
  close,
  done,
}: {
  move: AdminMove;
  call: CompanyCall;
  close: () => void;
  done: (notice: string) => void;
}) {
  const today = shiftDay(new Date());
  const needsNext =
    move.kind === "reopen_job" || move.kind === "reopen_company";
  const [f, setF] = useState({
    reason: "",
    channel: "call",
    purpose:
      move.kind === "reopen_company"
        ? "Ask what they are bidding next"
        : move.kind === "reopen_job" && move.job.price_amount == null
          ? "Give them the price"
          : "Ask if they still want the price",
    date: weekday(addDays(today, 1)),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (v: string) => {
    setError("");
    setF((x) => ({ ...x, [k]: v }));
  };
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (move.kind === "reject_payment" && !f.reason.trim())
      return setError("Reason is needed.");
    if (needsNext && !f.purpose.trim()) return setError("Purpose is needed.");
    if (needsNext && !f.date) return setError("When is needed.");
    setBusy(true);
    const next = needsNext
      ? { channel: f.channel, purpose: f.purpose, date: f.date }
      : undefined;
    try {
      await call(
        "admin",
        move.kind === "reject_payment"
          ? { kind: move.kind, payment: move.payment.id, reason: f.reason }
          : move.kind === "reopen_company"
            ? { kind: move.kind, company: move.company, next }
            : { kind: move.kind, deal: move.job.id, next },
      );
      done(saved[move.kind]);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }
  return (
    <Modal title={titles[move.kind]} close={close}>
      <form className="stageForm" onSubmit={submit} noValidate>
        {move.kind === "reject_payment" && (
          <>
            <p>
              {usd(move.payment.amount)} on {move.job} is taken off the job. The
              job goes back to waiting for payment and the BDE is told why.
            </p>
            <label>
              Reason
              <input
                autoFocus
                maxLength={200}
                placeholder="Recorded on the wrong job"
                value={f.reason}
                onChange={(e) => set("reason")(e.target.value)}
              />
            </label>
          </>
        )}
        {move.kind === "move_back" && (
          <p>
            {move.job.name} goes back to Plans received. Its price of{" "}
            {usd(move.job.price_amount)} stays on the job and its next step
            stays as it is.
          </p>
        )}
        {move.kind === "reopen_job" && (
          <p>
            {move.job.name} opens again at{" "}
            {move.job.price_amount == null ? "Plans received" : "Price sent"}.
            {move.job.stage === "lost" && move.job.lost_reason
              ? " It was lost because: " + move.job.lost_reason + "."
              : ""}
          </p>
        )}
        {move.kind === "reopen_company" && (
          <p>{move.name} opens again for follow-ups. The owner is told.</p>
        )}
        {needsNext && (
          <fieldset className="nextStepBox">
            <legend>
              {move.kind === "reopen_job"
                ? "Next step on this job"
                : "Next step for the company"}
            </legend>
            <Choice
              label="Channel"
              options={
                [
                  ["call", "Call"],
                  ["email", "Email"],
                  ["text", "Text"],
                ] as const
              }
              value={f.channel as "call"}
              onChange={set("channel")}
            />
            <label>
              Purpose
              <input
                value={f.purpose}
                onChange={(e) => set("purpose")(e.target.value)}
              />
            </label>
            <DayField
              label="When"
              value={f.date}
              onChange={set("date")}
              today={today}
              required
              calendar
              picks
            />
          </fieldset>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="coActions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primaryBtn" disabled={busy}>
            {move.kind === "reject_payment"
              ? "Remove payment"
              : move.kind === "move_back"
                ? "Move back"
                : "Reopen"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** The payments on one job card. Everyone who can see the job sees them; only an admin gets the buttons. */
export function JobPayments({
  job,
  admin,
  call,
  remove,
  done,
}: {
  job: Job;
  admin: boolean;
  call: CompanyCall;
  remove: (p: JobPayment) => void;
  done: (notice: string) => void;
}) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  if (!job.payments?.length) return null;
  return (
    <div className="jobPayments">
      <small>Payments</small>
      {job.payments.map((p) => (
        <div className="payLine" key={p.id} data-checked={p.checked}>
          <span>
            <b>{usd(p.amount)}</b> {dayLabel(p.received_at)}, {p.method}
          </span>
          <span className={p.checked ? "payOk" : "payWait"}>
            {p.checked ? "Checked" : "Waiting for a check"}
          </span>
          {admin && !p.checked && (
            <span className="payBtns">
              <button
                className="smallBtn primaryBtn"
                disabled={!!busy}
                onClick={async () => {
                  setBusy(p.id);
                  setError("");
                  try {
                    await call("admin", {
                      kind: "check_payment",
                      payment: p.id,
                    });
                    done(
                      "Payment checked. " +
                        usd(p.amount) +
                        " now counts as paid.",
                    );
                  } catch (err) {
                    setError(message(err));
                  } finally {
                    setBusy("");
                  }
                }}
              >
                Check
              </button>
              <button
                className="smallBtn ghostBtn"
                disabled={!!busy}
                onClick={() => remove(p)}
              >
                Remove
              </button>
            </span>
          )}
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

/** An admin writes a redline on the company or on one of its jobs. Ctrl Enter posts it. */
export function RedlineBox({
  company,
  owner,
  jobs,
  call,
  close,
  done,
}: {
  company: string;
  owner: string | null;
  jobs: Job[];
  call: CompanyCall;
  close: () => void;
  done: (notice: string) => void;
}) {
  const [body, setBody] = useState("");
  const [deal, setDeal] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function post() {
    if (busy) return;
    if (!body.trim()) return setError("Write the redline first.");
    setBusy(true);
    try {
      await call("redline", { kind: "post", company, deal, body });
      done(
        "Redline posted." +
          (owner ? " " + owner.split(" ")[0] + " has been told." : ""),
      );
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }
  return (
    <form
      className="redlineNew"
      aria-label="New redline"
      onSubmit={(e) => {
        e.preventDefault();
        void post();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          void post();
        } else if (e.key === "Escape") {
          e.preventDefault();
          close();
        }
      }}
    >
      <div className="redlineHead">
        <b>New redline</b>
        <span>
          {owner ? owner.split(" ")[0] + " gets a notice. " : ""}It stays pinned
          on this page until it is marked resolved.
        </span>
      </div>
      <textarea
        autoFocus
        aria-label="Redline"
        maxLength={1000}
        rows={3}
        value={body}
        onChange={(e) => {
          setError("");
          setBody(e.target.value);
        }}
      />
      {error && <p role="alert">{error}</p>}
      <div className="redlineFoot">
        <button className="primaryBtn" disabled={busy}>
          Post redline <kbd>Ctrl Enter</kbd>
        </button>
        <button type="button" onClick={close}>
          Cancel
        </button>
        {jobs.length > 0 && (
          <span className="redlineOn">
            On
            <Select
              label="Redline on"
              value={deal}
              onChange={setDeal}
              options={[
                ["", "The company"],
                ...jobs.map((j) => [j.id, j.name] as const),
              ]}
            />
          </span>
        )}
      </div>
    </form>
  );
}
