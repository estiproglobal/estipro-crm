"use client";
// Stage 7D (PLAN-7, decision 106): Reports v1 for admins. One call, admin_reports, with the same
// filters and counting rules as the Command center.
import { useCallback, useEffect, useState } from "react";
import { ArrowCounterClockwise, DownloadSimple } from "@phosphor-icons/react";
import { DayField, Select } from "./Controls";
import { csv } from "./AdminSettingsMore";
import { message, type CompanyCall } from "../lib/companies";
import { dayLabel } from "../lib/stages";
import { shiftDay } from "../lib/time";

type N = number | string | null;
type Funnel = {
  id: string;
  name: string;
  added: N;
  samples: N;
  plans: N;
  price: N;
  won: N;
  paid: N;
};
type Activity = {
  id: string;
  name: string;
  day: string;
  calls: N;
  connected: N;
  emails: N;
  texts: N;
  samples: N;
};
type Discipline = {
  id: string;
  name: string;
  done: N;
  on_time: N;
  counted: N;
  overdue: N;
  snoozes: N;
};
type Reports = {
  at: string;
  period: { key: string; from: string; to: string };
  reps: { id: string; name: string }[];
  funnel: Funnel[];
  activity: Activity[];
  hours: { hour: number; calls: N; connected: N }[];
  discipline: Discipline[];
  money: {
    by_rep: { id: string; name: string; paid: N; estimating: N; design: N }[];
    by_month: { month: string; paid: N }[];
    aging: { bucket: string; jobs: N; owed: N }[];
  };
  time_in_stage: { step: string; jobs: N; median_days: N }[];
  lost: { reason: string; jobs: N; value: N }[];
  closed: { kind: string; reason: string; companies: N }[];
};
type Sheet = Record<string, string | number>[];
const tabs = [
  ["funnel", "Funnel"],
  ["activity", "Activity"],
  ["discipline", "Follow-up discipline"],
  ["money", "Money"],
  ["time_in_stage", "Time in stage"],
  ["loss", "Loss reasons"],
] as const;
type Tab = (typeof tabs)[number][0];
const num = (v: N) => Number(v ?? 0);
const usd = (v: N) => "$" + Math.round(num(v)).toLocaleString("en-US");
const pct = (a: number, b: number) =>
  b ? Math.round((a / b) * 100) + "%" : "None yet";
// A step can outrun the one before it in a short period (two jobs from one company). No percent then.
const share = (a: number, b: number) => (b && a <= b ? pct(a, b) : "");
const sum = <T,>(rows: T[], f: (r: T) => N) =>
  rows.reduce((a, r) => a + num(f(r)), 0);
const months = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const monthName = (d: string) =>
  months[Number(d.slice(5, 7)) - 1] + " " + d.slice(0, 4);
const hourName = (h: number) => (h % 12 || 12) + " " + (h < 12 ? "AM" : "PM");
const stepName: Record<string, string> = {
  samples_to_plans: "Samples sent to Plans received",
  plans_to_price: "Plans received to Price sent",
  price_to_decision: "Price sent to Won or Lost",
};
const closedName: Record<string, string> = {
  not_a_fit: "Not a fit",
  do_not_contact: "Do not contact",
};

function Bar({ share, label }: { share: number; label: string }) {
  return (
    <span className="ahBarCell">
      <span className="ahMeter">
        <i style={{ width: Math.max(0, Math.min(100, share)) + "%" }} />
      </span>
      {label}
    </span>
  );
}
const Empty = ({ cols, text }: { cols: number; text: string }) => (
  <tr>
    <td colSpan={cols}>{text}</td>
  </tr>
);

export function AdminReports({ call }: { call: CompanyCall }) {
  const [filter, setFilter] = useState({
    campaign: "",
    rep: "",
    period: "month",
    from: "",
    to: "",
  });
  const [tab, setTab] = useState<Tab>("funnel");
  const [r, setR] = useState<Reports | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [today] = useState(() => shiftDay(new Date()));
  // A custom period waits for both of its dates.
  const ready =
    filter.period !== "custom" ||
    (!!filter.from && !!filter.to && filter.from <= filter.to);
  const load = useCallback(
    () =>
      ready
        ? call("admin-reports", filter)
            .then((v) => {
              setR(v as Reports);
              setError("");
            })
            .catch((e) => setError(message(e)))
        : Promise.resolve(),
    [call, filter, ready],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const set = (k: keyof typeof filter) => (v: string) => {
    setFilter({ ...filter, [k]: v });
    setNote("");
  };
  if (!r)
    return error ? (
      <p role="alert">
        {error} <button onClick={() => void load()}>Try again</button>
      </p>
    ) : (
      <p role="status" className="loadingLine">
        Loading reports...
      </p>
    );
  const when =
    r.period.from === r.period.to
      ? dayLabel(r.period.from)
      : dayLabel(r.period.from) + " to " + dayLabel(r.period.to);

  // What each report exports: the same rows as on screen.
  const sheets: Record<Tab, () => Sheet> = {
    funnel: () =>
      r.funnel.map((f) => ({
        BDE: f.name,
        "Companies added": num(f.added),
        "Samples sent": num(f.samples),
        "Plans received": num(f.plans),
        "Prices sent": num(f.price),
        Won: num(f.won),
        "Paid, USD": num(f.paid),
      })),
    activity: () =>
      r.activity.map((a) => ({
        Day: a.day,
        BDE: a.name,
        Calls: num(a.calls),
        Connected: num(a.connected),
        Emails: num(a.emails),
        Texts: num(a.texts),
        "Samples sent": num(a.samples),
      })),
    discipline: () =>
      r.discipline.map((d) => ({
        BDE: d.name,
        "Follow-ups done": num(d.done),
        "Done on time": num(d.on_time),
        "On time, percent": num(d.counted)
          ? Math.round((num(d.on_time) / num(d.counted)) * 100)
          : "",
        "Overdue now": num(d.overdue),
        Snoozes: num(d.snoozes),
      })),
    money: () => [
      ...r.money.by_rep.map((m) => ({
        Line: m.name,
        "Paid, USD": num(m.paid),
        "Estimating, USD": num(m.estimating),
        "Design, USD": num(m.design),
      })),
      ...r.money.by_month.map((m) => ({
        Line: monthName(m.month),
        "Paid, USD": num(m.paid),
        "Estimating, USD": "",
        "Design, USD": "",
      })),
    ],
    time_in_stage: () =>
      r.time_in_stage.map((t) => ({
        Step: stepName[t.step] ?? t.step,
        Jobs: num(t.jobs),
        "Median days": t.median_days == null ? "" : num(t.median_days),
      })),
    loss: () => [
      ...r.lost.map((l) => ({
        Kind: "Job lost",
        Reason: l.reason,
        Count: num(l.jobs),
        "Value, USD": num(l.value),
      })),
      ...r.closed.map((c) => ({
        Kind: closedName[c.kind] ?? c.kind,
        Reason: c.reason,
        Count: num(c.companies),
        "Value, USD": "",
      })),
    ],
  };
  async function exportTab() {
    setError("");
    setNote("");
    const rows = sheets[tab]();
    if (!rows.length) return setNote("Nothing to export in this report.");
    try {
      await call("report-export", { what: tab, rows: rows.length });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob(["﻿" + csv(rows)], { type: "text/csv;charset=utf-8" }),
      );
      a.download =
        "estipro-crm-report-" +
        tab.replaceAll("_", "-") +
        "-" +
        r!.period.from +
        "-to-" +
        r!.period.to +
        ".csv";
      a.click();
      URL.revokeObjectURL(a.href);
      setNote(
        rows.length + (rows.length === 1 ? " row" : " rows") + " exported.",
      );
    } catch (e) {
      setError(message(e));
    }
  }

  const f = r.funnel;
  const peak = Math.max(1, ...r.hours.map((h) => num(h.connected)));
  const topMonth = Math.max(1, ...r.money.by_month.map((m) => num(m.paid)));
  const lostAll = sum(r.lost, (l) => l.jobs);
  return (
    <div className="adminHome adminReports">
      <div className="ahBar">
        <span className="ahWhen">{when}</span>
        <span className="ahFilters">
          <span className="ahPick">
            Campaign
            <Select
              label="Campaign"
              value={filter.campaign}
              onChange={set("campaign")}
              options={[
                ["", "All"],
                ["estimating", "Estimating"],
                ["design", "Design"],
              ]}
            />
          </span>
          <span className="ahPick">
            BDE
            <Select
              label="BDE"
              value={filter.rep}
              onChange={set("rep")}
              options={[
                ["", "All " + r.reps.length],
                ...r.reps.map((x) => [x.id, x.name] as const),
              ]}
            />
          </span>
          <span className="ahPick">
            Period
            <Select
              label="Period"
              value={filter.period}
              onChange={set("period")}
              options={[
                ["month", "This month"],
                ["last_month", "Last month"],
                ["quarter", "This quarter"],
                ["custom", "Custom dates"],
              ]}
            />
          </span>
          {filter.period === "custom" && (
            <span className="ahDates">
              <DayField
                label="From"
                value={filter.from}
                onChange={set("from")}
                today={today}
                picks={false}
                max={filter.to || undefined}
              />
              <DayField
                label="To"
                value={filter.to}
                onChange={set("to")}
                today={today}
                picks={false}
                min={filter.from || undefined}
              />
            </span>
          )}
          <button className="smallBtn" onClick={() => void load()}>
            <ArrowCounterClockwise size={13} /> Refresh
          </button>
        </span>
      </div>
      <div className="arTabs">
        <div className="arTabList" role="tablist" aria-label="Reports">
          {tabs.map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => {
                setTab(k);
                setNote("");
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <button className="smallBtn arExport" onClick={() => void exportTab()}>
          <DownloadSimple size={13} /> Export this report
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {note && (
        <p className="workNotice" role="status">
          {note}
        </p>
      )}

      {tab === "funnel" && (
        <section aria-label="Funnel by BDE">
          <h2>
            Funnel by BDE{" "}
            <small>
              What happened in the period. The percent is the share of the step
              before it.
            </small>
          </h2>
          <table className="records ahTable">
            <thead>
              <tr>
                <th>BDE</th>
                <th className="r">Companies added</th>
                <th className="r">Samples sent</th>
                <th className="r">Plans received</th>
                <th className="r">Prices sent</th>
                <th className="r">Won</th>
                <th className="r">Paid</th>
              </tr>
            </thead>
            <tbody>
              {f.map((x) => (
                <tr key={x.id}>
                  <td>
                    <b>{x.name}</b>
                  </td>
                  <td className="r">{num(x.added)}</td>
                  <td className="r">{num(x.samples)}</td>
                  <td className="r">
                    {num(x.plans)}{" "}
                    <small>{share(num(x.plans), num(x.samples))}</small>
                  </td>
                  <td className="r">
                    {num(x.price)}{" "}
                    <small>{share(num(x.price), num(x.plans))}</small>
                  </td>
                  <td className="r">
                    {num(x.won)}{" "}
                    <small>{share(num(x.won), num(x.price))}</small>
                  </td>
                  <td className="r">{usd(x.paid)}</td>
                </tr>
              ))}
              {f.length > 1 && (
                <tr className="ahTotal">
                  <td>
                    <b>Team</b>
                  </td>
                  <td className="r">{sum(f, (x) => x.added)}</td>
                  <td className="r">{sum(f, (x) => x.samples)}</td>
                  <td className="r">{sum(f, (x) => x.plans)}</td>
                  <td className="r">{sum(f, (x) => x.price)}</td>
                  <td className="r">{sum(f, (x) => x.won)}</td>
                  <td className="r">{usd(sum(f, (x) => x.paid))}</td>
                </tr>
              )}
              {!f.length && <Empty cols={7} text="No BDEs to show." />}
            </tbody>
          </table>
        </section>
      )}

      {tab === "activity" && (
        <>
          <section aria-label="Activity by BDE">
            <h2>
              Activity by BDE{" "}
              <small>Each shift day in the period, newest first.</small>
            </h2>
            <table className="records ahTable">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>BDE</th>
                  <th className="r">Calls</th>
                  <th className="r">Connected</th>
                  <th className="r">Emails</th>
                  <th className="r">Texts</th>
                  <th className="r">Samples sent</th>
                </tr>
              </thead>
              <tbody>
                {r.activity.map((a) => (
                  <tr key={a.id + a.day}>
                    <td>{dayLabel(a.day)}</td>
                    <td>
                      <b>{a.name}</b>
                    </td>
                    <td className="r">{num(a.calls)}</td>
                    <td className="r">
                      {num(a.connected)}{" "}
                      <small>
                        {num(a.calls)
                          ? pct(num(a.connected), num(a.calls))
                          : ""}
                      </small>
                    </td>
                    <td className="r">{num(a.emails)}</td>
                    <td className="r">{num(a.texts)}</td>
                    <td className="r">{num(a.samples)}</td>
                  </tr>
                ))}
                {!r.activity.length && (
                  <Empty cols={7} text="Nothing was logged in this period." />
                )}
              </tbody>
            </table>
          </section>
          <section aria-label="Best calling hours">
            <h2>
              Best calling hours{" "}
              <small>Connected calls by the PKT hour they were made.</small>
            </h2>
            <table className="records ahTable">
              <thead>
                <tr>
                  <th>Hour, PKT</th>
                  <th className="r">Calls</th>
                  <th>Connected</th>
                </tr>
              </thead>
              <tbody>
                {r.hours.map((h) => (
                  <tr key={h.hour}>
                    <td>{hourName(h.hour)}</td>
                    <td className="r">{num(h.calls)}</td>
                    <td>
                      <Bar
                        share={(num(h.connected) / peak) * 100}
                        label={
                          num(h.connected) +
                          " (" +
                          pct(num(h.connected), num(h.calls)) +
                          ")"
                        }
                      />
                    </td>
                  </tr>
                ))}
                {!r.hours.length && (
                  <Empty cols={3} text="No calls in this period." />
                )}
              </tbody>
            </table>
          </section>
        </>
      )}

      {tab === "discipline" && (
        <section aria-label="Follow-up discipline">
          <h2>
            Follow-up discipline{" "}
            <small>
              On time means done on or before its day, out of those done plus
              those overdue now.
            </small>
          </h2>
          <table className="records ahTable">
            <thead>
              <tr>
                <th>BDE</th>
                <th className="r">Done</th>
                <th>On time</th>
                <th className="r">Overdue now</th>
                <th className="r">Snoozes</th>
              </tr>
            </thead>
            <tbody>
              {r.discipline.map((d) => (
                <tr key={d.id}>
                  <td>
                    <b>{d.name}</b>
                  </td>
                  <td className="r">{num(d.done)}</td>
                  <td>
                    <Bar
                      share={
                        num(d.counted)
                          ? (num(d.on_time) / num(d.counted)) * 100
                          : 0
                      }
                      label={
                        num(d.counted)
                          ? pct(num(d.on_time), num(d.counted)) +
                            " (" +
                            num(d.on_time) +
                            " of " +
                            num(d.counted) +
                            ")"
                          : "None due yet"
                      }
                    />
                  </td>
                  <td className={"r" + (num(d.overdue) ? " late" : "")}>
                    {num(d.overdue)}
                  </td>
                  <td className="r">{num(d.snoozes)}</td>
                </tr>
              ))}
              {!r.discipline.length && (
                <Empty cols={5} text="No BDEs to show." />
              )}
            </tbody>
          </table>
        </section>
      )}

      {tab === "money" && (
        <>
          <section aria-label="Paid by BDE">
            <h2>
              Paid by BDE{" "}
              <small>Checked payments received in the period.</small>
            </h2>
            <table className="records ahTable">
              <thead>
                <tr>
                  <th>BDE</th>
                  <th className="r">Estimating</th>
                  <th className="r">Design</th>
                  <th className="r">Paid</th>
                </tr>
              </thead>
              <tbody>
                {r.money.by_rep.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <b>{m.name}</b>
                    </td>
                    <td className="r">{usd(m.estimating)}</td>
                    <td className="r">{usd(m.design)}</td>
                    <td className="r">{usd(m.paid)}</td>
                  </tr>
                ))}
                {r.money.by_rep.length > 1 && (
                  <tr className="ahTotal">
                    <td>
                      <b>Team</b>
                    </td>
                    <td className="r">
                      {usd(sum(r.money.by_rep, (m) => m.estimating))}
                    </td>
                    <td className="r">
                      {usd(sum(r.money.by_rep, (m) => m.design))}
                    </td>
                    <td className="r">
                      {usd(sum(r.money.by_rep, (m) => m.paid))}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
          <div className="arTwo">
            <section aria-label="Paid by month">
              <h2>
                Paid by month <small>The last six months.</small>
              </h2>
              <table className="records ahTable">
                <tbody>
                  {r.money.by_month.map((m) => (
                    <tr key={m.month}>
                      <td>{monthName(m.month)}</td>
                      <td>
                        <Bar
                          share={(num(m.paid) / topMonth) * 100}
                          label={usd(m.paid)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <section aria-label="Won, not paid yet">
              <h2>
                Won, not paid yet{" "}
                <small>By days since the job was won. As of now.</small>
              </h2>
              <table className="records ahTable">
                <thead>
                  <tr>
                    <th>Waiting</th>
                    <th className="r">Jobs</th>
                    <th className="r">Owed</th>
                  </tr>
                </thead>
                <tbody>
                  {r.money.aging.map((a) => (
                    <tr key={a.bucket}>
                      <td>{a.bucket}</td>
                      <td className="r">{num(a.jobs)}</td>
                      <td className="r">{usd(a.owed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        </>
      )}

      {tab === "time_in_stage" && (
        <section aria-label="Time in stage">
          <h2>
            Time in stage{" "}
            <small>
              The middle number of days for jobs that reached the later step in
              the period.
            </small>
          </h2>
          <table className="records ahTable">
            <thead>
              <tr>
                <th>Step</th>
                <th className="r">Jobs</th>
                <th className="r">Median days</th>
              </tr>
            </thead>
            <tbody>
              {r.time_in_stage.map((t) => (
                <tr key={t.step}>
                  <td>{stepName[t.step] ?? t.step}</td>
                  <td className="r">{num(t.jobs)}</td>
                  <td className="r">
                    {t.median_days == null ? "No jobs yet" : num(t.median_days)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="ahNote">
            With only a few jobs, one slow job moves the number a lot. Read it
            with the job count.
          </p>
        </section>
      )}

      {tab === "loss" && (
        <div className="arTwo">
          <section aria-label="Why jobs were lost">
            <h2>
              Why jobs were lost <small>Jobs marked Lost in the period.</small>
            </h2>
            <table className="records ahTable">
              <thead>
                <tr>
                  <th>Reason</th>
                  <th>Jobs</th>
                  <th className="r">Value</th>
                </tr>
              </thead>
              <tbody>
                {r.lost.map((l) => (
                  <tr key={l.reason}>
                    <td>{l.reason}</td>
                    <td>
                      <Bar
                        share={(num(l.jobs) / Math.max(1, lostAll)) * 100}
                        label={String(num(l.jobs))}
                      />
                    </td>
                    <td className="r">{usd(l.value)}</td>
                  </tr>
                ))}
                {!r.lost.length && (
                  <Empty cols={3} text="No jobs were lost in this period." />
                )}
              </tbody>
            </table>
          </section>
          <section aria-label="Why companies were closed">
            <h2>
              Why companies were closed{" "}
              <small>Not a fit and Do not contact, in the period.</small>
            </h2>
            <table className="records ahTable">
              <thead>
                <tr>
                  <th>Closed as</th>
                  <th>Reason</th>
                  <th className="r">Companies</th>
                </tr>
              </thead>
              <tbody>
                {r.closed.map((c) => (
                  <tr key={c.kind + c.reason}>
                    <td>{closedName[c.kind] ?? c.kind}</td>
                    <td>{c.reason}</td>
                    <td className="r">{num(c.companies)}</td>
                  </tr>
                ))}
                {!r.closed.length && (
                  <Empty
                    cols={3}
                    text="No companies were closed in this period."
                  />
                )}
              </tbody>
            </table>
          </section>
        </div>
      )}
    </div>
  );
}
