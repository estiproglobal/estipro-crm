"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StageDialog } from "./StageLadder";
import { message, type CompanyCall, type Detail } from "../lib/companies";
import { shiftCall } from "../lib/shift";
import {
  dayLabel,
  moveLabels,
  nextMove,
  type Job,
  type Move,
  type StageInfo,
} from "../lib/stages";
import type { Profile } from "../lib/workspace";

type Lead = {
  id: string;
  ref: string;
  name: string;
  stage: "new_lead" | "samples_sent" | "project_asked" | "awaiting_project";
  owner: string | null;
  job: string | null;
  expected: string | null;
  last_touch_at: string | null;
  contact: string | null;
  next_channel: string | null;
  next_purpose: string | null;
  due: string | null;
  late: boolean;
  lifecycle: string;
};
type Row = {
  id: string;
  ref: string;
  name: string;
  company_id: string;
  company: string;
  owner: string | null;
  stage: "plans_received" | "price_sent" | "won" | "lost";
  campaign: string;
  payment_status: string;
  value: number | null;
  priced_estimate: boolean;
  weighted: number;
  bid_due_date: string | null;
  decision_due_date: string | null;
  delivery_date: string | null;
  delivered_at: string | null;
  terms: string | null;
  won_amount: number | null;
  amount_paid: number | null;
  lost_reason: string | null;
  days_left: number | null;
  next_channel: string | null;
  next_purpose: string | null;
  due: string | null;
  late: boolean;
  payment_pending?: boolean;
  score: number | null;
  score_label: string | null;
};
type Board = { leads: Lead[]; jobs: Row[]; month_start: string };

const leadStages = [
  ["new_lead", "New lead"],
  ["samples_sent", "Samples sent"],
  ["project_asked", "Project asked"],
  ["awaiting_project", "Awaiting project"],
] as const;
const lanes = [
  ["plans", "Plans received", (r: Row) => r.stage === "plans_received"],
  ["price", "Price sent", (r: Row) => r.stage === "price_sent"],
  [
    "owed",
    "Won, not paid",
    (r: Row) => r.stage === "won" && r.payment_status !== "paid",
  ],
  [
    "paid",
    "Paid this month",
    (r: Row) => r.stage === "won" && r.payment_status === "paid",
  ],
  ["lost", "Lost this month", (r: Row) => r.stage === "lost"],
] as const;
const usd = (n: number | null | undefined, cents = true) =>
  n == null
    ? ""
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: cents ? 2 : 0,
        maximumFractionDigits: cents ? 2 : 0,
      }).format(Number(n));
const initials = (name: string | null) =>
  (name ?? "Pool")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
const ago = (t: string | null) => {
  if (!t) return "";
  const d = Math.floor((Date.now() - Date.parse(t)) / 86400000);
  return d <= 0 ? "today" : d + " d";
};
const stageWord = (r: Row) =>
  r.stage === "won"
    ? r.payment_status === "paid"
      ? "Paid"
      : r.delivered_at
        ? "Delivered"
        : "Won"
    : r.stage === "lost"
      ? "Lost"
      : r.stage === "price_sent"
        ? "Price sent"
        : "Plans received";
/** The next step, or its date alone on another BDE's company (decision 59). */
const nextText = (r: {
  next_purpose: string | null;
  due: string | null;
  late: boolean;
  payment_pending?: boolean;
}) =>
  r.payment_pending
    ? "Payment check pending"
    : !r.due
      ? "No next step"
      : (r.late ? "Overdue" : dayLabel(r.due)) +
        (r.next_purpose ? ": " + r.next_purpose : ", owner only");
const paymentWord = (r: Row) =>
  r.stage !== "won"
    ? ""
    : r.payment_pending
      ? "Check pending"
      : r.payment_status === "paid"
        ? "Paid"
        : r.payment_status === "partly_paid"
          ? "Part paid, " +
            usd(Math.max(0, (r.won_amount ?? 0) - (r.amount_paid ?? 0))) +
            " owed"
          : "Not paid";
const dot: Record<string, string> = {
  new_lead: "sNew",
  samples_sent: "sSamples",
  project_asked: "sAsked",
  awaiting_project: "sAwaiting",
  "Plans received": "sPlans",
  "Price sent": "sPrice",
  Won: "sWon",
  Delivered: "sDelivered",
  Paid: "sPaid",
  Lost: "sLost",
};

export function Pipeline({
  view,
  profile,
  call,
}: {
  view: "board" | "table";
  profile: Profile;
  call: CompanyCall;
}) {
  const [mine, setMine] = useState(profile.role === "bde");
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [stage, setStage] = useState<Lead["stage"]>("awaiting_project");
  const [filter, setFilter] = useState("open");
  const [rev, setRev] = useState(0);
  const [notice, setNotice] = useState("");
  const [moving, setMoving] = useState<{
    move: Move;
    job: Job;
    info: StageInfo;
    company: string;
  } | null>(null);
  useEffect(() => {
    let live = true;
    shiftCall<Board>(call, "pipeline", { rep: mine ? profile.id : null })
      .then((b) => live && (setBoard(b), setError("")))
      .catch((e) => live && setError(message(e)));
    return () => {
      live = false;
    };
  }, [call, mine, profile.id, rev]);
  // Opens the stage dialog for a job, using that company's record data.
  const move = useCallback(
    async (r: Row) => {
      try {
        const d = await shiftCall<Detail>(call, "detail", {
          company: r.company_id,
        });
        const job = d.stage.jobs.find((j) => j.id === r.id);
        const m = job && nextMove(d.stage, job);
        if (job && m && m !== "samples") {
          setNotice(""); // a new dialog clears the last "saved" line (R4)
          setMoving({ move: m, job, info: d.stage, company: r.company_id });
        }
      } catch (e) {
        setError(message(e));
      }
    },
    [call],
  );
  // J and K walk the cards, Enter opens one, M moves its stage.
  useEffect(() => {
    if (view !== "board") return;
    function key(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (
        t.closest("input,textarea,select,dialog") ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      const list = [
        ...document.querySelectorAll<HTMLAnchorElement>(".jobCard > a"),
      ];
      const at = list.indexOf(document.activeElement as HTMLAnchorElement);
      const k = e.key.toLowerCase();
      if (k === "j" || k === "k") {
        e.preventDefault();
        list[
          Math.min(list.length - 1, Math.max(0, at + (k === "j" ? 1 : -1)))
        ]?.focus();
      } else if (k === "m" && at >= 0) {
        e.preventDefault();
        const row = board?.jobs.find((r) => r.id === list[at].dataset.job);
        if (row) void move(row);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [view, board, move]);
  const leadsIn = useMemo(
    () => board?.leads.filter((l) => l.stage === stage) ?? [],
    [board, stage],
  );
  const tableRows = useMemo(() => {
    const jobs = board?.jobs ?? [];
    const soon = (r: Row) =>
      r.days_left !== null && r.days_left >= 0 && r.days_left <= 7;
    return filter === "open"
      ? jobs.filter(
          (r) => r.stage === "plans_received" || r.stage === "price_sent",
        )
      : filter === "bids"
        ? jobs.filter(
            (r) =>
              (r.stage === "plans_received" || r.stage === "price_sent") &&
              soon(r),
          )
        : filter === "owed"
          ? jobs.filter((r) => r.stage === "won" && r.payment_status !== "paid")
          : filter === "lost"
            ? jobs.filter((r) => r.stage === "lost")
            : jobs;
  }, [board, filter]);
  // A BDE's pipeline is their own (decision 109); only managers choose whose to see.
  const owner =
    profile.role === "bde" ? null : (
      <div className="pipeOwner" role="group" aria-label="Owner">
        <button aria-pressed={mine} onClick={() => setMine(true)}>
          Mine
        </button>
        <button aria-pressed={!mine} onClick={() => setMine(false)}>
          Everyone
        </button>
      </div>
    );
  if (error)
    return (
      <p role="alert">
        {error} <button onClick={() => setRev((n) => n + 1)}>Try again</button>
      </p>
    );
  if (!board) return <p role="status">Loading the pipeline...</p>;
  if (view === "table")
    return (
      <div className="pipePage">
        <div className="pipeBar">
          <div className="pipeFilters" role="group" aria-label="Show">
            {[
              ["open", "Open jobs"],
              ["bids", "Bids this week"],
              ["owed", "Won, not paid"],
              ["lost", "Lost this month"],
              ["all", "All"],
            ].map(([k, l]) => (
              <button
                key={k}
                aria-pressed={filter === k}
                onClick={() => setFilter(k)}
              >
                {l}
              </button>
            ))}
          </div>
          {owner}
        </div>
        <div className="tableFrame">
          <table className="records dealTable">
            <thead>
              <tr>
                <th>Ref</th>
                <th>Job</th>
                <th>Company</th>
                <th>Stage</th>
                <th className="num">Value</th>
                <th>Bid due</th>
                <th>Delivery</th>
                <th>Next step</th>
                <th>Payment</th>
                <th className="num">Score</th>
                {profile.role !== "bde" && <th>Owner</th>}
              </tr>
            </thead>
            <tbody>
              {tableRows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <code>{r.ref}</code>
                  </td>
                  <td>
                    <a href={"#companies/" + r.company_id}>{r.name}</a>
                  </td>
                  <td>{r.company}</td>
                  <td>
                    <span className={"stageDot " + dot[stageWord(r)]} />
                    {stageWord(r)}
                    {r.stage === "lost" && r.lost_reason && (
                      <small> {r.lost_reason}</small>
                    )}
                  </td>
                  <td className="num">
                    {r.priced_estimate && r.value ? <small>est </small> : null}
                    {usd(r.value)}
                  </td>
                  <td
                    className={
                      r.days_left !== null &&
                      r.days_left <= 2 &&
                      r.stage === "plans_received"
                        ? "lateText"
                        : ""
                    }
                  >
                    {dayLabel(r.bid_due_date) ||
                      (r.decision_due_date
                        ? "Decision " + dayLabel(r.decision_due_date)
                        : "")}
                  </td>
                  <td>{dayLabel(r.delivery_date)}</td>
                  <td
                    className={r.late && !r.payment_pending ? "lateText" : ""}
                  >
                    {nextText(r)}
                  </td>
                  <td>{paymentWord(r)}</td>
                  <td className="num">{r.score ?? ""}</td>
                  {profile.role !== "bde" && <td>{r.owner ?? "Pool"}</td>}
                </tr>
              ))}
              {!tableRows.length && (
                <tr className="emptyRow">
                  <td colSpan={profile.role !== "bde" ? 11 : 10}>
                    No jobs here.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  return (
    <div className="pipePage">
      <div className="pipeBar">
        <h2>
          Leads <small>{board.leads.length}</small>
        </h2>
        {owner}
      </div>
      <div className="leadStages" role="tablist" aria-label="Lead stages">
        {leadStages.map(([k, l]) => {
          const list = board.leads.filter((x) => x.stage === k);
          const late = list.filter((x) => x.late).length;
          const oldest = list.reduce(
            (m, x) =>
              Math.max(
                m,
                x.last_touch_at ? Date.now() - Date.parse(x.last_touch_at) : 0,
              ),
            0,
          );
          return (
            <button
              key={k}
              role="tab"
              aria-selected={stage === k}
              onClick={() => setStage(k)}
            >
              <span className="nm">
                <span className={"stageDot " + dot[k]} />
                {l}
              </span>
              <strong>{list.length}</strong>
              <small>
                {late ? (
                  <span className="lateText">{late} overdue</span>
                ) : (
                  "None overdue"
                )}
                {list.length
                  ? ", oldest touch " + Math.floor(oldest / 86400000) + " d"
                  : ""}
              </small>
            </button>
          );
        })}
      </div>
      <div className="tableFrame">
        <table className="records leadTable">
          <thead>
            <tr>
              <th>Company</th>
              <th>Contact</th>
              {stage === "awaiting_project" && <th>Expected</th>}
              <th className="num">Last touch</th>
              <th>Next step</th>
              {!mine && <th>Owner</th>}
            </tr>
          </thead>
          <tbody>
            {leadsIn.map((l) => (
              <tr key={l.id}>
                <td>
                  <a href={"#companies/" + l.id}>{l.name}</a>
                </td>
                <td>{l.contact}</td>
                {stage === "awaiting_project" && (
                  <td>{dayLabel(l.expected)}</td>
                )}
                <td className="num">{ago(l.last_touch_at)}</td>
                <td className={l.late ? "lateText" : ""}>{nextText(l)}</td>
                {!mine && <td>{l.owner}</td>}
              </tr>
            ))}
            {!leadsIn.length && (
              <tr>
                <td colSpan={6}>No companies at this stage.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="pipeBar">
        <h2>
          Jobs{" "}
          <small>
            {
              board.jobs.filter(
                (r) => r.stage === "plans_received" || r.stage === "price_sent",
              ).length
            }{" "}
            open
          </small>
        </h2>
        <span className="pipeHint">
          <kbd>J</kbd> <kbd>K</kbd> move between cards, <kbd>Enter</kbd> opens,{" "}
          <kbd>M</kbd> moves the stage
        </span>
      </div>
      <div className="board">
        {lanes.map(([k, label, keep]) => {
          const rows = board.jobs.filter(keep);
          const total = rows.reduce(
            (s, r) =>
              s +
              Number(
                (k === "owed"
                  ? Math.max(0, (r.won_amount ?? 0) - (r.amount_paid ?? 0))
                  : k === "paid"
                    ? r.amount_paid
                    : r.value) ?? 0,
              ),
            0,
          );
          const weighted = rows.reduce(
            (s, r) => s + Number(r.weighted ?? 0),
            0,
          );
          return (
            <section className="lane" data-lane={k} key={k} aria-label={label}>
              <header>
                <h3>
                  {label} <small>{rows.length}</small>
                </h3>
                <dl>
                  <dt>
                    {k === "owed" ? "Owed" : k === "paid" ? "Paid" : "Value"}
                  </dt>
                  <dd>{usd(total)}</dd>
                  {(k === "plans" || k === "price") && (
                    <>
                      <dt>Weighted</dt>
                      <dd>{usd(weighted)}</dd>
                    </>
                  )}
                </dl>
              </header>
              {rows.map((r) => {
                const m: Move | null =
                  r.stage === "plans_received"
                    ? "price"
                    : r.stage === "price_sent"
                      ? "won"
                      : r.stage === "won" && r.payment_status !== "paid"
                        ? r.terms === "pay_after_preview" && !r.delivered_at
                          ? "delivered"
                          : "payment"
                        : null;
                return (
                  <div
                    className={"jobCard" + (r.late ? " late" : "")}
                    key={r.id}
                  >
                    <a href={"#companies/" + r.company_id} data-job={r.id}>
                      <span className="top">
                        <code>{r.ref}</code>
                        <b>
                          {r.priced_estimate && r.value ? "est " : ""}
                          {usd(r.value)}
                        </b>
                      </span>
                      <strong>{r.company}</strong>
                      <span className="job">{r.name}</span>
                      <span
                        className={
                          "when" +
                          (r.stage === "plans_received" &&
                          r.days_left !== null &&
                          r.days_left <= 2
                            ? " lateText"
                            : "")
                        }
                      >
                        {r.stage === "lost"
                          ? r.lost_reason
                          : r.stage === "won"
                            ? r.delivered_at
                              ? "Delivered " +
                                dayLabel(r.delivered_at.slice(0, 10))
                              : r.delivery_date
                                ? "Preview due " + dayLabel(r.delivery_date)
                                : "Won"
                            : r.bid_due_date
                              ? "Bid " +
                                dayLabel(r.bid_due_date) +
                                (r.days_left !== null && r.days_left >= 0
                                  ? ", " + r.days_left + " d"
                                  : "")
                              : r.decision_due_date
                                ? "Decision " + dayLabel(r.decision_due_date)
                                : "No bid date"}
                      </span>
                      <span className="meta">
                        <span className="initials">{initials(r.owner)}</span>
                        <span
                          className={
                            r.late && !r.payment_pending ? "lateText" : ""
                          }
                        >
                          {r.payment_pending
                            ? "Payment check pending"
                            : r.due
                              ? r.late
                                ? "Overdue"
                                : dayLabel(r.due)
                              : ""}
                        </span>
                        {r.score !== null && (
                          <span
                            className="bars"
                            aria-label={"Close score " + r.score}
                          >
                            {[20, 40, 60, 80, 100].map((t) => (
                              <i
                                key={t}
                                className={r.score! >= t - 10 ? "on" : ""}
                              />
                            ))}
                          </span>
                        )}
                      </span>
                    </a>
                    {m && (
                      <button
                        className="smallBtn cardMove"
                        onClick={() => void move(r)}
                      >
                        {moveLabels[m]}
                      </button>
                    )}
                  </div>
                );
              })}
              {!rows.length && <p className="laneEmpty">Nothing here.</p>}
            </section>
          );
        })}
      </div>
      {notice && (
        <p className="workNotice" role="status">
          {notice}
        </p>
      )}
      {moving && moving.move !== "samples" && (
        <StageDialog
          manager={profile.role !== "bde"}
          move={moving.move}
          job={moving.job}
          info={moving.info}
          company={moving.company}
          call={call}
          close={() => setMoving(null)}
          done={(n) => {
            setMoving(null);
            setNotice(n);
            setRev((x) => x + 1);
          }}
        />
      )}
    </div>
  );
}
