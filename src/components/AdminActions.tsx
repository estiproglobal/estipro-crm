"use client";
// Stage 7B (PLAN-7 section 2a): what only an admin can do. Check or remove a payment, move a job
// back, reopen a job, reopen a closed company. Anything that opens a record again asks for its
// next step, so the follow-up rule holds.
import { useCallback, useEffect, useState } from "react";
import { Modal } from "./Command";
import { DayField } from "./Controls";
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

type Waiting = {
  id: string;
  amount: number;
  received_at: string;
  method: string;
  note: string | null;
  job: string;
  job_ref: string;
  won_amount: number | null;
  company_id: string;
  company: string;
  owner: string;
};

/** Command center: every payment a BDE recorded that an admin has not checked yet. */
export function PaymentsToCheck({ call }: { call: CompanyCall }) {
  const [rows, setRows] = useState<Waiting[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [removing, setRemoving] = useState<Waiting | null>(null);
  const load = useCallback(
    () =>
      call("payments-waiting", {})
        .then((r) => {
          setRows((r as Waiting[]) ?? []);
          setError("");
        })
        .catch((e) => setError(message(e))),
    [call],
  );
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <section className="payCheck" aria-label="Payments to check">
      <h2>
        Payments to check <small>{rows?.length ?? ""}</small>
      </h2>
      {error && (
        <p role="alert">
          {error} <button onClick={() => void load()}>Try again</button>
        </p>
      )}
      {rows && !rows.length && !error && (
        <p>No payment is waiting for a check.</p>
      )}
      {!!rows?.length && (
        <table className="records workTable">
          <thead>
            <tr>
              <th>Job</th>
              <th>Company</th>
              <th>BDE</th>
              <th>Amount</th>
              <th>Received</th>
              <th>Method</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  {r.job} <small>{r.job_ref}</small>
                </td>
                <td>
                  <a href={"#companies/" + r.company_id}>{r.company}</a>
                </td>
                <td>{r.owner}</td>
                <td>
                  <b>{usd(r.amount)}</b>
                  {r.won_amount != null &&
                    Number(r.amount) !== Number(r.won_amount) && (
                      <small> of {usd(r.won_amount)}</small>
                    )}
                </td>
                <td>{dayLabel(r.received_at)}</td>
                <td>
                  {r.method}
                  {r.note && <small> {r.note}</small>}
                </td>
                <td className="payBtns">
                  <button
                    className="smallBtn primaryBtn"
                    disabled={!!busy}
                    onClick={async () => {
                      setBusy(r.id);
                      setNotice("");
                      try {
                        await call("admin", {
                          kind: "check_payment",
                          payment: r.id,
                        });
                        setNotice(
                          "Payment checked. " +
                            usd(r.amount) +
                            " on " +
                            r.job +
                            " now counts as paid.",
                        );
                        await load();
                      } catch (e) {
                        setError(message(e));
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
                    onClick={() => setRemoving(r)}
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {notice && (
        <p className="workNotice" role="status">
          {notice}
        </p>
      )}
      {removing && (
        <AdminDialog
          move={{
            kind: "reject_payment",
            payment: removing,
            job: removing.job,
          }}
          call={call}
          close={() => setRemoving(null)}
          done={(n) => {
            setRemoving(null);
            setNotice(n);
            void load();
          }}
        />
      )}
    </section>
  );
}
