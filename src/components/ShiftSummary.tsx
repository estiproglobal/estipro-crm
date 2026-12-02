"use client";
import { useEffect, useState } from "react";
import { Modal } from "./Command";
import {
  clockText,
  group,
  lateAge,
  shortDate,
  zoneBand,
  shiftCall,
  type Dashboard,
  type Need,
  type CapturedCall,
} from "../lib/shift";
import { callableNow } from "../lib/time";
import {
  dateLabel,
  message,
  words,
  type CompanyCall,
  type Directory,
} from "../lib/companies";
import { outcomes } from "../lib/logging";
import { ageLabel, shiftAge } from "../lib/dialer";
const regions = [
  ["ET", "America/New_York"],
  ["CT", "America/Chicago"],
  ["MT", "America/Denver"],
  ["PT", "America/Los_Angeles"],
];
export function ShiftSummary({ data: d, now }: { data: Dashboard; now: Date }) {
  const open = regions.filter(([, z]) => callableNow(now, z, d.window)).length;
  const pos =
    (now.getTime() - Date.parse(d.shift + "T17:00:00+05:00")) / 360000;
  const late = d.rows
    .filter((r) => group(r, now, d.cutoff) === "Overdue")
    .sort((a, b) =>
      (a.due_at ?? a.due_shift).localeCompare(b.due_at ?? b.due_shift),
    );
  // Due today or overdue going into today, done or not (decision 58). The database counts it.
  const done = d.followups?.done ?? d.rows.filter((r) => r.status === "done").length,
    due = d.followups?.due ?? done + d.rows.filter((r) => r.status === "open").length;
  const [chart, setChart] = useState(() => {
    try {
      return localStorage.getItem("today-chart") === "open";
    } catch {
      return false;
    }
  });
  function toggleChart() {
    setChart((c) => {
      try {
        localStorage.setItem("today-chart", c ? "closed" : "open");
      } catch {}
      return !c;
    });
  }
  return (
    <>
      <div className="todayBand">
        <div className="bandNow">
          <small>Now</small>
          <b>
            {clockText(now, "Asia/Karachi")} <em>PKT</em>
          </b>
        </div>
        <div className="bandZones">
          <small>US calling hours</small>
          <div>
            {regions.map(([zone, id]) => (
              <span key={zone}>
                <b>{zone}</b> {clockText(now, id)}{" "}
                <i
                  role="img"
                  className={callableNow(now, id, d.window) ? "zoneOpen" : "zoneClosed"}
                  aria-label={callableNow(now, id, d.window) ? "open" : "closed"}
                />
              </span>
            ))}
          </div>
        </div>
        {totalsCells()}
      </div>
      <div className="bandFoot">
        <span>
          {open === 4
            ? "All four zones open"
            : open === 0
              ? "All four zones closed"
              : open + " of 4 zones open"}
        </span>
        <button className="linkButton" onClick={toggleChart} aria-expanded={chart}>
          {chart ? "Hide the calling hours chart" : "Show the calling hours chart"}
        </button>
      </div>
      {chart && (
      <div className="marketClock">
        <div className="pktClock">
          <small>US calling hours</small>
          <b>
            {clockText(now, "Asia/Karachi")} <em>PKT</em>
          </b>
          <span>
            {open === 4
              ? "All four zones open"
              : open === 0
                ? "All four zones closed"
                : open + " of 4 zones open"}
          </span>
        </div>
        <div className="zones">
          {regions.map(([zone, id]) => (
            <div key={zone}>
              <b>{zone}</b> {clockText(now, id)}
            </div>
          ))}
        </div>
        <div className="hoursPlot">
          {regions.map(([zone, id]) => (
            <div className="hourTrack" key={zone}>
              {zoneBand(d.shift, id, d.window).map((b) => (
                <i
                  key={b.left}
                  style={{ left: b.left + "%", width: b.width + "%" }}
                />
              ))}
            </div>
          ))}
          <div className="ticks">
            {[
              "5 PM",
              "6 PM",
              "7 PM",
              "8 PM",
              "9 PM",
              "10 PM",
              "11 PM",
              "12 AM",
              "1 AM",
              "2 AM",
              "3 AM",
            ].map((s, i) => (
              <span key={s} style={{ left: 10 * i + "%" }}>
                {s}
              </span>
            ))}
          </div>
          {pos >= 0 && pos <= 100 && (
            <div className="nowRule" style={{ left: pos + "%" }}>
              <span>Now</span>
            </div>
          )}
        </div>
      </div>
      )}
    </>
  );
  function totalsCells() {
    return (
      <>
        {[
          {
            label: "Follow-ups today",
            value: done,
            of: "of " + due + " done",
            meter: due ? done / due : 0,
          },
          {
            label: "Overdue",
            value: late.length,
            sub: late.length
              ? "Oldest: " + lateAge(late[0], now, d.cutoff)
              : "None overdue",
          },
          {
            label: "Calls logged",
            value: d.calls,
            sub: d.connected + " connected",
          },
          {
            label: "Samples sent",
            value: d.samples,
            of: "of " + d.samples_target,
            meter: d.samples_target ? d.samples / d.samples_target : 0,
          },
          {
            label:
              "Plans received, " +
              new Intl.DateTimeFormat("en-US", {
                month: "short",
                timeZone: "Asia/Karachi",
              }).format(now),
            value: d.plans,
            sub: d.week_plans + " this week",
          },
        ].map((x) => (
          <div
            key={x.label}
            className={x.label === "Overdue" && x.value ? "lateMetric" : ""}
          >
            <small>{x.label}</small>
            <strong>
              {x.value} <em>{x.of}</em>
            </strong>
            {x.meter !== undefined ? (
              <div className="statMeter">
                <i style={{ width: Math.min(100, x.meter * 100) + "%" }} />
              </div>
            ) : (
              <span>{x.sub}</span>
            )}
          </div>
        ))}
      </>
    );
  }
}
const usd = (n: number) =>
  Number(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export function ShiftRail({
  data: d,
  call,
  user,
  reload,
}: {
  data: Dashboard;
  call: CompanyCall;
  user: string;
  reload: () => Promise<void>;
}) {
  const [need, setNeed] = useState<Need | null>(null),
    [tag, setTag] = useState<CapturedCall | null>(null),
    [choices, setChoices] = useState<{ id: string; name: string }[]>([]),
    [fault, setFault] = useState(""),
    [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    if (tag?.unmatched)
      shiftCall<Directory>(call, "directory")
        .then((dir) => {
          if (alive) setChoices(dir.rows.filter((c) => c.owner_id === user));
        })
        .catch((e) => {
          if (alive) setFault(message(e));
        });
    return () => {
      alive = false;
    };
  }, [tag, call, user, retry]);
  function close() {
    setNeed(null);
    setTag(null);
    setFault("");
  }
  const dialer = d.dialer && d.dialer.open > 0 && (
    <section className={"dialerBlock" + (d.dialer.old ? " railAlert" : "")} aria-label="Dialer leads to sort">
      <h3>
        Dialer leads to sort <small>{d.dialer.open}</small>
        <a href="#dialer-mode">Dialer mode</a>
      </h3>
      <p>
        {d.dialer.old ? (
          <>
            {d.dialer.old === 1 ? "1 is " : d.dialer.old + " are "}
            <b>{d.dialer.days} or more shift days old</b>. Turn them into prospects or drop them.
          </>
        ) : (
          "Oldest from " + (d.dialer.oldest ? ageLabel(shiftAge(d.dialer.oldest)).toLowerCase() : "today") + "."
        )}
      </p>
      {d.dialer.items.map((x) => {
        const age = shiftAge(x.captured_at);
        return (
          <a key={x.id} className="railLine" href={"#dialer-mode/" + x.id}>
            <div>
              <b>{x.name ?? "No name"}</b>
              <small>{[x.company, x.note].filter(Boolean).join(" / ")}</small>
            </div>
            <div>
              <b className={age >= d.dialer!.days ? "queueLate" : ""}>{ageLabel(age)}</b>
              <small>{dateLabel(x.captured_at)}</small>
            </div>
          </a>
        );
      })}
      <a className="railGo" href="#dialer-mode">
        Sort them in Dialer mode <kbd>F</kbd>
      </a>
    </section>
  );
  return (
    <div className="shiftRail">
      {!!d.dialer?.old && dialer}
      {!!d.needs.length && (
        <section>
          <h3>
            Needs a next step <small>{d.needs.length}</small>
          </h3>
          {d.needs.map((n) => (
            <div className="railLine" key={n.deal_id ?? n.company_id}>
              <b>{n.name}</b>
              <button
                onClick={() => {
                  setNeed(n);
                  setFault("");
                }}
              >
                Set next step
              </button>
            </div>
          ))}
        </section>
      )}
      <section>
        <h3>
          Bids due soon <small>{d.bids.length}</small>
        </h3>
        {d.bids.map((b) => (
          <a
            key={b.id}
            className="railLine"
            href={"#companies/" + b.company_id}
          >
            <div>
              <b>{b.job}</b>
              <small>
                {b.name} /{" "}
                <span
                  className={b.stage === "plans_received" ? "queueLate" : ""}
                >
                  {b.stage === "plans_received"
                    ? "No price yet"
                    : words(b.stage)}
                </span>
              </small>
            </div>
            <div>
              <b>{shortDate(b.bid_due_date)}</b>
              <small>
                {b.days_left === 0 ? "Today" : b.days_left + "d left"}
              </small>
            </div>
          </a>
        ))}
        {!d.bids.length && <p>No bids due in the next 7 days.</p>}
      </section>
      {!d.dialer?.old && dialer}
      <section>
        <h3>
          Calls to tag <small>{d.untagged.length}</small>
          <span>From MightyCall</span>
        </h3>
        {d.untagged.map((t) => (
          <div key={t.id} className="railLine">
            <div>
              <b>{t.name}</b>
              <small>
                {t.unmatched ? "No match / " : ""}
                {clockText(t.occurred, "Asia/Karachi")} PKT
              </small>
            </div>
            <button
              onClick={() => {
                setTag(t);
                setFault("");
              }}
            >
              {t.unmatched ? "File" : "Tag"}
            </button>
          </div>
        ))}
        {!d.untagged.length && <p>No calls waiting for an outcome.</p>}
      </section>
      <section className="monthLedger">
        <h3>
          Your month <small>{dateLabel(d.shift).split(" ")[2]}</small>
        </h3>
        {[
          ["Paid and checked", d.month.checked],
          ["Paid, check pending", d.month.pending],
          ["Counts toward the line", d.month.checked],
          ["Won, unpaid balance", d.outstanding],
        ].map(([k, v]) => (
          <div className="ledgerLine" key={k}>
            <span>{k}</span>
            <b>${usd(Number(v))}</b>
          </div>
        ))}
        {d.rules.map((r) => {
          const next =
            r.paid < r.threshold_usd
              ? r.threshold_usd
              : r.threshold_usd +
                (Math.floor((r.paid - r.threshold_usd) / r.step_usd) + 1) *
                  r.step_usd;
          const max = Math.max(next, r.threshold_usd + 2 * r.step_usd);
          return (
            <div className="commissionLine" key={r.campaign ?? "combined"}>
              <small>
                {r.campaign ? words(r.campaign) + " / " : ""}Commission line
              </small>
              <div className="statMeter">
                <i
                  style={{ width: Math.min(100, (r.paid / max) * 100) + "%" }}
                />
              </div>
              <div className="moneyTicks">
                {[0, r.threshold_usd, r.threshold_usd + r.step_usd, max]
                  .filter((v, i, a) => a.indexOf(v) === i)
                  .map((v) => (
                    <span key={v} style={{ left: (v / max) * 100 + "%" }}>
                      ${Number(v).toLocaleString("en-US")}
                    </span>
                  ))}
              </div>
              <p>${usd(next - r.paid)} to the next step</p>
            </div>
          );
        })}
        <p>
          Estimated commission{" "}
          <b>PKR {Number(d.month.estimated_pkr).toLocaleString("en-US")}</b>
        </p>
      </section>
      {(need || tag) && (
        <Modal
          title={
            need
              ? "Set next step"
              : tag?.unmatched
                ? "File captured call"
                : "Tag captured call"
          }
          close={close}
        >
          <form
            className="coForm editForm"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const p = Object.fromEntries(new FormData(e.currentTarget));
              setBusy(true);
              try {
                if (need)
                  await shiftCall(call, "set-step", {
                    ...p,
                    company: need.company_id,
                    deal: need.deal_id,
                  });
                else if (tag)
                  await shiftCall(call, "tag-call", {
                    ...p,
                    id: tag.id,
                    company: tag.company_id ?? p.company,
                    unmatched: tag.unmatched,
                  });
                await reload();
                close();
              } catch (e) {
                setFault(message(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <b>{need?.name ?? tag?.name}</b>
            {need ? (
              <>
                <label>
                  Channel
                  <select name="channel">
                    {[
                      "call",
                      "email",
                      "text",
                      "meeting",
                      "linkedin",
                      "facebook",
                      "other",
                    ].map((x) => (
                      <option key={x} value={x}>
                        {words(x)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Due date
                  <input
                    name="date"
                    type="date"
                    required
                    defaultValue={d.shift}
                    min={d.shift}
                  />
                </label>
                <label>
                  Purpose
                  <input name="purpose" required />
                </label>
              </>
            ) : (
              <>
                {tag?.unmatched && (
                  <label>
                    Company
                    <select name="company" required defaultValue="">
                      <option value="">Choose your company</option>
                      {choices.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  Call outcome
                  <select name="outcome" required defaultValue="">
                    <option value="">Choose an outcome</option>
                    {outcomes.map((o) => (
                      <option key={o} value={o}>
                        {words(o)}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {fault && (
              <p role="alert">
                {fault}{" "}
                {tag?.unmatched && (
                  <button type="button" onClick={() => setRetry((n) => n + 1)}>
                    Retry
                  </button>
                )}
              </p>
            )}
            <button className="primaryBtn" disabled={busy}>
              Save
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
