"use client";
// Stage 7B (PLAN-7): the admin home, built to design/reference-v3/command.html (decision 96).
// One database call, admin_home, fills every block (decision 64).
import { useCallback, useEffect, useState } from "react";
import { ArrowCounterClockwise } from "@phosphor-icons/react";
import { Modal } from "./Command";
import { DayField, Select } from "./Controls";
import { message, type CompanyCall } from "../lib/companies";
import { dayLabel, stageDotClass } from "../lib/stages";

type N = number | string | null;
type ShiftRow = {
  id: string;
  name: string;
  done: number;
  still_due: number;
  overdue: number;
  calls: number;
  connected: number;
  samples: number;
  dialer: number;
  last_log: string | null;
};
type StageRow = {
  id: string;
  name: string;
  leads: Record<string, number> | null;
  plans: number;
  price: number;
  won_unpaid: number;
  open_value: N;
};
type FunnelRow = {
  id: string;
  name: string;
  samples: number;
  plans: number;
  price: number;
  won: number;
  paid: N;
  commission_pkr: number;
  month_paid: N;
  on_time: number;
  counted: number;
  overdue: number;
};
type Flag = {
  key: string;
  company_id: string;
  name: string;
  owner: string | null;
  amount: N;
  day: string | null;
  days: number | null;
  payment: string | null;
};
type Close = {
  id: string;
  company_id: string;
  name: string;
  company: string;
  owner: string | null;
  stage: string;
  value: N;
  estimate: boolean;
  bid_due_date: string | null;
  days_left: number | null;
  next_channel: string | null;
  next_purpose: string | null;
  next_due: string | null;
  next_late: boolean;
  last_touch: string;
  score: number;
};
type Home = {
  at: string;
  shift: string;
  today: string;
  period: { key: string; from: string; to: string };
  targets: { followups?: number; calls?: number; samples?: number } | null;
  reps: { id: string; name: string }[];
  strip: Record<string, N>;
  shift_rows: ShiftRow[];
  stage_rows: StageRow[];
  funnel_rows: FunnelRow[];
  commission_rule: { mode: string; threshold_usd: N } | null;
  attention: Record<string, { count: number; rows: Flag[] }>;
  closest: Close[];
};

const num = (v: N) => Number(v ?? 0);
const usd = (v: N) =>
  "$" +
  num(v).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const usd0 = (v: N) => "$" + Math.round(num(v)).toLocaleString("en-US");
const pct = (a: number, b: number) =>
  b ? Math.round((a / b) * 100) + "%" : "None yet";
// A step can outrun the one before it (one company sends two jobs). No percent then, as in Reports.
const share = (a: number, b: number) => (a > b ? "" : pct(a, b));
const sum = <T,>(rows: T[], f: (r: T) => N) =>
  rows.reduce((a, r) => a + num(f(r)), 0);
const first = (name: string | null) => (name ?? "Nobody").split(" ")[0];
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
function ago(stamp: string | null, now: string) {
  if (!stamp) return "None";
  const min = Math.max(
    0,
    Math.round((Date.parse(now) - Date.parse(stamp)) / 60000),
  );
  if (min < 1) return "now";
  if (min < 60) return min + " min";
  if (min < 1440) return Math.round(min / 60) + " h";
  return Math.round(min / 1440) + " d";
}
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const stageName: Record<string, string> = {
  plans_received: "Plans received",
  price_sent: "Price sent",
};
const leadStages = [
  ["new_lead", "New lead"],
  ["samples_sent", "Samples sent"],
  ["project_asked", "Project asked"],
  ["awaiting_project", "Awaiting project"],
] as const;
// The eight checks of PLAN-7, in the order an admin acts on them.
const flags = [
  ["payments", "Payments to check"],
  ["bid_no_price", "Bid within 5 days, no price"],
  ["price_not_chased", "Price sent, not chased 3 days"],
  ["won_unpaid", "Won, unpaid 7 days or more"],
  ["awaiting_late", "Awaiting project, 10 working days past"],
  ["job_idle", "Job with no activity 14 days"],
  ["snoozed", "Follow-up snoozed 3 times"],
  ["no_next_step", "No next step"],
] as const;

function Who({ name }: { name: string }) {
  return (
    <span className="ahWho">
      <i aria-hidden>{initials(name)}</i>
      {name}
    </span>
  );
}
/** A number in a table. With "open" it is a button that lists the records behind it. */
const Num = ({
  v,
  late = false,
  open,
  jobs = false,
}: {
  v: number;
  late?: boolean;
  open?: () => void;
  jobs?: boolean;
}) => (
  <td
    className={
      "r" + (jobs ? " jobs" : "") + (v ? (late ? " late" : "") : " zero")
    }
  >
    {v && open ? (
      <button className="ahNum" onClick={open}>
        {v}
      </button>
    ) : (
      v
    )}
  </td>
);
type Line = {
  key: string;
  company_id: string | null;
  name: string;
  detail: string | null;
  owner: string | null;
  amount: N;
  day: string | null;
};
type Drill = { title: string; p: Record<string, string> };

/** The records behind one number. */
function DrillList({
  drill,
  filter,
  call,
  close,
}: {
  drill: Drill;
  filter: Record<string, string>;
  call: CompanyCall;
  close: () => void;
}) {
  const [rows, setRows] = useState<Line[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    call("admin-list", { ...filter, ...drill.p })
      .then((r) => live && setRows((r as Line[]) ?? []))
      .catch((e) => live && setError(message(e)));
    return () => {
      live = false;
    };
  }, [call, drill, filter]);
  const money = rows?.some((r) => r.amount != null);
  return (
    <Modal title={drill.title} close={close}>
      <div className="ahDrill">
        {error && <p role="alert">{error}</p>}
        {!rows && !error && (
          <p role="status" className="loadingLine">
            Loading...
          </p>
        )}
        {rows && !rows.length && <p>Nothing here.</p>}
        {!!rows?.length && (
          <table className="records ahTable">
            <thead>
              <tr>
                <th>Record</th>
                <th>Detail</th>
                <th>BDE</th>
                {money && <th className="r">Amount</th>}
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td>
                    {r.company_id ? (
                      <a href={"#companies/" + r.company_id} onClick={close}>
                        {r.name}
                      </a>
                    ) : (
                      r.name
                    )}
                  </td>
                  <td className="muted">{r.detail}</td>
                  <td>{first(r.owner)}</td>
                  {money && (
                    <td className="r">
                      {r.amount != null ? usd(r.amount) : ""}
                    </td>
                  )}
                  <td>{r.day ? dayLabel(r.day) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows?.length === 500 && (
          <p className="ahNote">Showing the first 500.</p>
        )}
      </div>
    </Modal>
  );
}

export function AdminHome({ call }: { call: CompanyCall }) {
  const [filter, setFilter] = useState({
    campaign: "",
    rep: "",
    period: "month",
    from: "",
    to: "",
  });
  const [drill, setDrill] = useState<Drill | null>(null);
  const [wide, setWide] = useState<string[]>([]);
  const open = (title: string, p: Record<string, string>) => () =>
    setDrill({ title, p });
  // A custom period waits for both of its dates.
  const ready =
    filter.period !== "custom" ||
    (!!filter.from && !!filter.to && filter.from <= filter.to);
  const [h, setH] = useState<Home | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(
    () =>
      ready
        ? call("admin-home", { ...filter, flags: 50 })
            .then((r) => {
              setH(r as Home);
              setError("");
            })
            .catch((e) => setError(message(e)))
        : Promise.resolve(),
    [call, filter, ready],
  );
  useEffect(() => {
    void load();
    const again = () => void load();
    window.addEventListener("crm-live", again);
    return () => window.removeEventListener("crm-live", again);
  }, [load]);
  const set = (k: keyof typeof filter) => (v: string) =>
    setFilter((f) => ({ ...f, [k]: v }));

  if (!h)
    return error ? (
      <p role="alert">
        {error} <button onClick={() => void load()}>Try again</button>
      </p>
    ) : (
      <p role="status" className="loadingLine">
        Loading the command center...
      </p>
    );
  const s = h.strip,
    from = new Date(h.period.from + "T00:00:00Z"),
    to = new Date(h.period.to + "T00:00:00Z"),
    days = Math.round((to.getTime() - from.getTime()) / 864e5) + 1,
    dayNo = Math.min(
      days,
      Math.max(
        1,
        Math.round(
          (Date.parse(h.today + "T00:00:00Z") - from.getTime()) / 864e5,
        ) + 1,
      ),
    ),
    current = h.today >= h.period.from && h.today <= h.period.to,
    short = (d: Date) =>
      d.getUTCDate() +
      " " +
      months[d.getUTCMonth()].slice(0, 3) +
      " " +
      d.getUTCFullYear(),
    periodName =
      h.period.key === "custom"
        ? short(from) + " to " + short(to)
        : h.period.key === "quarter"
          ? months[from.getUTCMonth()] +
            " to " +
            months[to.getUTCMonth()] +
            " " +
            to.getUTCFullYear()
          : months[from.getUTCMonth()] + " " + from.getUTCFullYear(),
    target = s.target == null ? null : num(s.target),
    dueAll = (r: ShiftRow) => r.done + r.still_due,
    flagged = flags.reduce((a, [k]) => a + (h.attention[k]?.count ?? 0), 0),
    oneMonth = h.period.key === "month" || h.period.key === "last_month",
    line =
      h.commission_rule?.mode === "combined"
        ? num(h.commission_rule.threshold_usd)
        : null;
  async function check(f: Flag) {
    setBusy(f.key);
    setNotice("");
    try {
      await call("admin", { kind: "check_payment", payment: f.payment });
      setNotice(
        "Payment checked. " +
          usd(f.amount) +
          " on " +
          f.name +
          " now counts as paid.",
      );
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="adminHome">
      <div className="ahBar">
        <span className="ahWhen">
          {periodName}
          {current && oneMonth ? ", day " + dayNo + " of " + days : ""}
        </span>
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
                ["", "All " + h.reps.length],
                ...h.reps.map((r) => [r.id, r.name] as const),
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
                today={h.today}
                picks={false}
                max={filter.to || undefined}
              />
              <DayField
                label="To"
                value={filter.to}
                onChange={set("to")}
                today={h.today}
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
      {error && (
        <p role="alert">
          {error} <button onClick={() => void load()}>Try again</button>
        </p>
      )}

      <section className="ahStrip" aria-label="Numbers for the period">
        <div>
          <span className="label">
            Paid{" "}
            {{
              month: "this month",
              last_month: "last month",
              quarter: "this quarter",
            }[h.period.key] ?? "in the period"}
          </span>
          <strong>
            <button
              className="ahNum"
              onClick={open("Paid in the period", { kind: "paid" })}
            >
              {usd0(s.paid)}
            </button>{" "}
            <small>
              {target ? "of " + usd0(target) + " target" : "No target set"}
            </small>
          </strong>
          {target ? (
            <div
              className="ahMeter pace"
              role="img"
              aria-label={pct(num(s.paid), target) + " of the target"}
            >
              <i
                style={{
                  width: Math.min(100, (num(s.paid) / target) * 100) + "%",
                }}
              />
              {current && <b style={{ left: (dayNo / days) * 100 + "%" }} />}
            </div>
          ) : null}
          <span className="note">
            Estimating {usd0(s.paid_estimating)}, Design {usd0(s.paid_design)}
          </span>
        </div>
        <div>
          <span className="label">Won, not paid yet</span>
          <strong>
            <button
              className="ahNum"
              onClick={open("Won, not paid yet", { kind: "unpaid" })}
            >
              {usd0(s.unpaid)}
            </button>
          </strong>
          <span className="note">
            {num(s.unpaid_jobs)} {num(s.unpaid_jobs) === 1 ? "job" : "jobs"}
            {num(s.unpaid_late) ? (
              <b className="late">, {num(s.unpaid_late)} past 7 days</b>
            ) : null}
          </span>
        </div>
        <div>
          <span className="label">Weighted pipeline</span>
          <strong>
            <button
              className="ahNum"
              onClick={open("Open jobs", { kind: "open_jobs" })}
            >
              {usd0(s.weighted)}
            </button>
          </strong>
          <span className="note">
            {num(s.open_jobs)} open {num(s.open_jobs) === 1 ? "job" : "jobs"}
          </span>
        </div>
        <div>
          <span className="label">Plans received</span>
          <strong>
            <button
              className="ahNum"
              onClick={open("Plans received in the period", { kind: "plans" })}
            >
              {num(s.plans)}
            </button>
          </strong>
          <span className="note">
            Period before, to the same day: {num(s.plans_before)}
          </span>
        </div>
        <div>
          <span className="label">Plans to won</span>
          <strong>
            <button
              className="ahNum"
              onClick={open("Won in the period", { kind: "won" })}
            >
              {pct(num(s.won), num(s.plans))}
            </button>
          </strong>
          <span className="note">
            {num(s.won)} won, {num(s.plans)} plans
          </span>
        </div>
        <div className={num(s.overdue) ? "attention" : ""}>
          <span className="label">Follow-ups on time</span>
          <strong>
            <button
              className="ahNum"
              onClick={open("Overdue follow-ups", { kind: "overdue" })}
            >
              {pct(num(s.on_time), num(s.counted))}
            </button>
          </strong>
          <span className="note">
            {num(s.overdue) ? (
              <b className="late">{num(s.overdue)} overdue</b>
            ) : (
              "None overdue"
            )}{" "}
            right now
          </span>
        </div>
      </section>

      <section aria-label="This shift by BDE">
        <h2>
          This shift by BDE{" "}
          <small>
            {dayLabel(h.shift)}, as of{" "}
            {new Date(h.at).toLocaleTimeString("en-US", {
              timeZone: "Asia/Karachi",
              hour: "numeric",
              minute: "2-digit",
            })}{" "}
            PKT
          </small>
        </h2>
        <table className="records ahTable">
          <thead>
            <tr>
              <th>BDE</th>
              <th className="r">Follow-ups</th>
              <th className="r">Overdue</th>
              <th className="r">Calls</th>
              <th className="r">Connected</th>
              <th className="r">Samples</th>
              <th className="r">Dialer leads</th>
              <th className="r">Last log</th>
            </tr>
          </thead>
          <tbody>
            {h.shift_rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <button
                    className="ahNum ahName"
                    onClick={open(r.name + ": follow-ups this shift", {
                      kind: "shift_followups",
                      rep: r.id,
                    })}
                  >
                    <Who name={r.name} />
                  </button>
                </td>
                <td className="r">
                  <span className="ahBarCell">
                    <span className="ahMeter">
                      <i
                        style={{
                          width:
                            (dueAll(r) ? (r.done / dueAll(r)) * 100 : 0) + "%",
                        }}
                      />
                    </span>
                    {r.done} / {dueAll(r)}
                  </span>
                </td>
                <Num
                  v={r.overdue}
                  late
                  open={open(r.name + ": overdue follow-ups", {
                    kind: "overdue",
                    rep: r.id,
                  })}
                />
                <Num
                  v={r.calls}
                  open={open(r.name + ": calls this shift", {
                    kind: "calls",
                    rep: r.id,
                  })}
                />
                <Num
                  v={r.connected}
                  open={open(r.name + ": connected calls this shift", {
                    kind: "connected",
                    rep: r.id,
                  })}
                />
                <Num
                  v={r.samples}
                  open={open(r.name + ": samples sent this shift", {
                    kind: "shift_samples",
                    rep: r.id,
                  })}
                />
                <Num
                  v={r.dialer}
                  open={open(r.name + ": dialer leads this shift", {
                    kind: "dialer",
                    rep: r.id,
                  })}
                />
                <td className="r">{ago(r.last_log, h.at)}</td>
              </tr>
            ))}
            {h.shift_rows.length > 1 && (
              <tr className="total">
                <td>Team</td>
                <td className="r">
                  {sum(h.shift_rows, (r) => r.done)} /{" "}
                  {sum(h.shift_rows, dueAll)}
                </td>
                <Num v={sum(h.shift_rows, (r) => r.overdue)} late />
                <Num v={sum(h.shift_rows, (r) => r.calls)} />
                <Num v={sum(h.shift_rows, (r) => r.connected)} />
                <Num v={sum(h.shift_rows, (r) => r.samples)} />
                <Num v={sum(h.shift_rows, (r) => r.dialer)} />
                <td />
              </tr>
            )}
          </tbody>
        </table>
        {h.targets && (
          <p className="ahNote">
            Daily target per BDE: {h.targets.followups} follow-ups,{" "}
            {h.targets.calls} calls, {h.targets.samples} samples.
          </p>
        )}
      </section>

      <section aria-label="Needs attention">
        <h2>
          Needs attention <small>{flagged}</small>
        </h2>
        {notice && (
          <p className="workNotice" role="status">
            {notice}
          </p>
        )}
        <div className="ahFlags">
          {flags.map(([k, label]) => {
            const g = h.attention[k];
            return (
              <div
                key={k}
                className={g ? "" : "ok"}
                role="group"
                aria-label={label}
              >
                <div className="ahFlagHead">
                  <span>{label}</span>
                  <b>{g?.count ?? 0}</b>
                </div>
                {g && (
                  <ul>
                    {(wide.includes(k) ? g.rows : g.rows.slice(0, 5)).map(
                      (f) => (
                        <li key={f.key}>
                          <span>
                            <a href={"#companies/" + f.company_id}>{f.name}</a>{" "}
                            <small>{first(f.owner)}</small>
                          </span>
                          <span>
                            {f.amount != null
                              ? usd(f.amount)
                              : f.day && k !== "snoozed"
                                ? dayLabel(f.day)
                                : f.days != null
                                  ? k === "snoozed"
                                    ? f.days + " times"
                                    : f.days + " d"
                                  : ""}
                            {k === "payments" && (
                              <button
                                className="smallBtn primaryBtn"
                                disabled={!!busy}
                                onClick={() => void check(f)}
                              >
                                Check
                              </button>
                            )}
                          </span>
                        </li>
                      ),
                    )}
                    {!wide.includes(k) && g.rows.length > 5 && (
                      <li className="more">
                        <button
                          className="ahNum"
                          onClick={() => setWide((w) => [...w, k])}
                        >
                          Show all {g.count}
                        </button>
                      </li>
                    )}
                    {wide.includes(k) && g.count > g.rows.length && (
                      <li className="more">
                        and {g.count - g.rows.length} more
                      </li>
                    )}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section aria-label="Pipeline by BDE">
        <h2>
          Pipeline by BDE{" "}
          <small>Where every company and job stands right now.</small>
        </h2>
        <table className="records ahTable ahMatrix">
          <thead>
            <tr className="grp">
              <th />
              <th colSpan={4}>Leads</th>
              <th colSpan={3} className="jobs">
                Jobs
              </th>
              <th />
            </tr>
            <tr>
              <th>BDE</th>
              {leadStages.map(([k, l]) => (
                <th className="r" key={k}>
                  <i className={"stageDot " + stageDotClass[k]} /> {l}
                </th>
              ))}
              <th className="r jobs">
                <i className={"stageDot " + stageDotClass.plans_received} />{" "}
                Plans received
              </th>
              <th className="r">
                <i className={"stageDot " + stageDotClass.price_sent} /> Price
                sent
              </th>
              <th className="r">
                <i className={"stageDot " + stageDotClass.won} /> Won, not paid
              </th>
              <th className="r">Open job value</th>
            </tr>
          </thead>
          <tbody>
            {h.stage_rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Who name={r.name} />
                </td>
                {leadStages.map(([k]) => (
                  <Num
                    key={k}
                    v={r.leads?.[k] ?? 0}
                    open={open(
                      r.name + ": " + leadStages.find((x) => x[0] === k)![1],
                      { kind: "lead", stage: k, rep: r.id },
                    )}
                  />
                ))}
                <Num
                  jobs
                  v={r.plans}
                  open={open(r.name + ": Plans received", {
                    kind: "now_plans",
                    rep: r.id,
                  })}
                />
                <Num
                  v={r.price}
                  open={open(r.name + ": Price sent", {
                    kind: "now_price",
                    rep: r.id,
                  })}
                />
                <Num
                  v={r.won_unpaid}
                  open={open(r.name + ": won, not paid", {
                    kind: "unpaid",
                    rep: r.id,
                  })}
                />
                <td className="r">{usd(r.open_value)}</td>
              </tr>
            ))}
            {h.stage_rows.length > 1 && (
              <tr className="total">
                <td>Team</td>
                {leadStages.map(([k]) => (
                  <Num
                    key={k}
                    v={sum(h.stage_rows, (r) => r.leads?.[k] ?? 0)}
                  />
                ))}
                <td className="r jobs">{sum(h.stage_rows, (r) => r.plans)}</td>
                <Num v={sum(h.stage_rows, (r) => r.price)} />
                <Num v={sum(h.stage_rows, (r) => r.won_unpaid)} />
                <td className="r">
                  {usd(sum(h.stage_rows, (r) => r.open_value))}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section aria-label="Closest to close">
        <h2>
          Closest to close{" "}
          <small>
            {num(s.open_jobs)} open {num(s.open_jobs) === 1 ? "job" : "jobs"},
            ranked by close score
          </small>
          <a className="ahAll" href="#deals">
            All jobs
          </a>
        </h2>
        {h.closest.length ? (
          <table className="records ahTable">
            <thead>
              <tr>
                <th>Job</th>
                <th>Company</th>
                <th>BDE</th>
                <th>Stage</th>
                <th className="r">Value</th>
                <th>Bid due</th>
                <th>Next step</th>
                <th className="r">Last touch</th>
                <th className="r">Close score</th>
              </tr>
            </thead>
            <tbody>
              {h.closest.map((c, i) => (
                <tr key={c.id}>
                  <td>
                    <span className="ahRank">{i + 1}</span>
                    <a href={"#companies/" + c.company_id}>
                      <b>{c.name}</b>
                    </a>
                  </td>
                  <td className="muted">{c.company}</td>
                  <td>{first(c.owner)}</td>
                  <td>
                    <i className={"stageDot " + stageDotClass[c.stage]} />{" "}
                    {stageName[c.stage]}
                  </td>
                  <td className="r">
                    {c.estimate && <small>est </small>}
                    {usd(c.value)}
                  </td>
                  <td
                    className={
                      c.days_left != null && c.days_left <= 3 ? "late" : ""
                    }
                  >
                    {c.bid_due_date ? (
                      dayLabel(c.bid_due_date)
                    ) : (
                      <span className="zero">None</span>
                    )}
                  </td>
                  <td className={c.next_late ? "late" : ""}>
                    {c.next_purpose
                      ? sentence(c.next_channel ?? "") +
                        ", " +
                        dayLabel(c.next_due) +
                        (c.next_late ? ", overdue" : "")
                      : "No next step"}
                  </td>
                  <td className="r">{ago(c.last_touch, h.at)}</td>
                  <td className="r">
                    <span className="ahBarCell">
                      <span className="ahMeter">
                        <i style={{ width: c.score + "%" }} />
                      </span>
                      {c.score}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>No open jobs.</p>
        )}
      </section>

      <section aria-label="Funnel by BDE">
        <h2>
          Funnel by BDE <small>{periodName}</small>
          <span className="ahAll plain">
            Commission is an estimate. Only admins see it.
          </span>
        </h2>
        <table className="records ahTable ahFunnel">
          <thead>
            <tr>
              <th>BDE</th>
              <th className="r">Samples sent</th>
              <th className="r">Plans received</th>
              <th className="r">Samples to plans</th>
              <th className="r">Price sent</th>
              <th className="r">Won</th>
              <th className="r">Plans to won</th>
              <th className="r">Paid</th>
              <th className="r">Commission est.</th>
              <th className="r">On time</th>
              <th className="r">Overdue</th>
            </tr>
          </thead>
          <tbody>
            {h.funnel_rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Who name={r.name} />
                </td>
                <Num
                  v={r.samples}
                  open={open(r.name + ": samples sent in the period", {
                    kind: "samples",
                    rep: r.id,
                  })}
                />
                <Num
                  v={r.plans}
                  open={open(r.name + ": plans received in the period", {
                    kind: "plans",
                    rep: r.id,
                  })}
                />
                <td className="r">{share(r.plans, r.samples)}</td>
                <Num
                  v={r.price}
                  open={open(r.name + ": prices sent in the period", {
                    kind: "price",
                    rep: r.id,
                  })}
                />
                <Num
                  v={r.won}
                  open={open(r.name + ": won in the period", {
                    kind: "won",
                    rep: r.id,
                  })}
                />
                <td className="r">{share(r.won, r.plans)}</td>
                <td className={"r " + (num(r.paid) ? "paid" : "zero")}>
                  {num(r.paid) ? (
                    <button
                      className="ahNum"
                      onClick={open(r.name + ": paid in the period", {
                        kind: "paid",
                        rep: r.id,
                      })}
                    >
                      {usd(r.paid)}
                    </button>
                  ) : (
                    usd(r.paid)
                  )}
                </td>
                <td className="r">
                  {r.commission_pkr ? (
                    "PKR " + r.commission_pkr.toLocaleString("en-US")
                  ) : oneMonth && line != null ? (
                    <span className="zero">
                      {usd0(Math.max(0, line - num(r.month_paid)))} to go
                    </span>
                  ) : (
                    <span className="zero">PKR 0</span>
                  )}
                </td>
                <td className="r">{pct(r.on_time, r.counted)}</td>
                <Num
                  v={r.overdue}
                  late
                  open={open(r.name + ": overdue follow-ups", {
                    kind: "overdue",
                    rep: r.id,
                  })}
                />
              </tr>
            ))}
            {h.funnel_rows.length > 1 && (
              <tr className="total">
                <td>Team</td>
                <Num v={sum(h.funnel_rows, (r) => r.samples)} />
                <Num v={sum(h.funnel_rows, (r) => r.plans)} />
                <td className="r">
                  {pct(
                    sum(h.funnel_rows, (r) => r.plans),
                    sum(h.funnel_rows, (r) => r.samples),
                  )}
                </td>
                <Num v={sum(h.funnel_rows, (r) => r.price)} />
                <Num v={sum(h.funnel_rows, (r) => r.won)} />
                <td className="r">
                  {pct(
                    sum(h.funnel_rows, (r) => r.won),
                    sum(h.funnel_rows, (r) => r.plans),
                  )}
                </td>
                <td className="r">{usd(sum(h.funnel_rows, (r) => r.paid))}</td>
                <td className="r">
                  PKR{" "}
                  {sum(h.funnel_rows, (r) => r.commission_pkr).toLocaleString(
                    "en-US",
                  )}
                </td>
                <td className="r">
                  {pct(
                    sum(h.funnel_rows, (r) => r.on_time),
                    sum(h.funnel_rows, (r) => r.counted),
                  )}
                </td>
                <Num v={sum(h.funnel_rows, (r) => r.overdue)} late />
              </tr>
            )}
          </tbody>
        </table>
      </section>
      {drill && (
        <DrillList
          drill={drill}
          filter={{
            campaign: filter.campaign,
            rep: filter.rep,
            period: filter.period,
            from: filter.from,
            to: filter.to,
          }}
          call={call}
          close={() => setDrill(null)}
        />
      )}
    </div>
  );
}
