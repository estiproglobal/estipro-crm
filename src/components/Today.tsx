"use client";
import { Select } from "./Controls";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Phone,
  EnvelopeSimple,
  ChatText,
  Crosshair,
} from "@phosphor-icons/react";
import { ShiftRail, ShiftSummary } from "./ShiftSummary";
import { FocusSession, ShiftWork } from "./ShiftWork";
import {
  clockText,
  defaultFilters,
  group,
  priceDue,
  queueGroup,
  queueGroups,
  lateAge,
  ordered,
  shiftCall,
  shortDate,
  type Dashboard,
  type Filters,
  type QueueRow,
} from "../lib/shift";
import { message, usd, words, type CompanyCall } from "../lib/companies";
import { dueState } from "../lib/time";
import { callGoal, stageDotClass } from "../lib/stages";
import type { Profile } from "../lib/workspace";
export function Today({
  focus = false,
  route,
  profile,
  call,
  count,
}: {
  /** Follow-up mode: one ready follow-up at a time (decision 67). */
  focus?: boolean;
  route: string;
  profile: Profile;
  call: CompanyCall;
  count: (n: number) => void;
}) {
  const [data, setData] = useState<Dashboard | null>(null),
    [fault, setFault] = useState(""),
    [f, setF] = useState<Filters>(defaultFilters),
    [done, setDone] = useState(false),
    [highlight, setHighlight] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [editing, setEditing] = useState(""),
    [mode, setMode] = useState<"log" | "snooze">("log"),
    [notice, setNotice] = useState(""),
    [leaving, setLeaving] = useState("");
  const sequence = useRef(0),
    live = useRef(false),
    fetched = useRef(0),
    [tick, setTick] = useState(0);
  const refresh = useCallback(async () => {
    const seq = ++sequence.current;
    fetched.current = Date.now();
    try {
      const d = await shiftCall<Dashboard>(call, "shift");
      if (!Array.isArray(d?.rows)) throw Error("Your shift could not load.");
      if (live.current && seq === sequence.current) {
        setData(d);
        count(d.rows.filter((r) => r.status === "open").length);
        setFault("");
      }
    } catch (e) {
      if (live.current && seq === sequence.current) setFault(message(e));
    }
  }, [call, count]);
  useEffect(() => {
    live.current = true;
    // The clock moves rows between groups every 30 seconds without asking the server. Fresh data
    // comes from the live channel (LiveShift), a 5-minute safety check, and a return to the tab
    // (at most once a minute). QA items 3 and 52.
    const wake = () => {
      if (
        document.visibilityState !== "hidden" &&
        Date.now() - fetched.current > 60000
      )
        void refresh();
    };
    const initial = setTimeout(refresh, 0);
    const clock = setInterval(() => setTick((n) => n + 1), 30000);
    const safety = setInterval(refresh, 300000);
    window.addEventListener("crm-live", refresh);
    window.addEventListener("focus", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      live.current = false;
      clearTimeout(initial);
      clearInterval(clock);
      clearInterval(safety);
      window.removeEventListener("crm-live", refresh);
      window.removeEventListener("focus", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [refresh]);
  void tick;
  const now = new Date(),
    rows = ordered(data?.rows ?? [], f),
    sorted = queueGroups.flatMap((g) =>
      rows.filter(
        (r) =>
          data &&
          queueGroup(r, now, data.cutoff) === g &&
          (g !== "Done today" || done),
      ),
    );
  const late = (r: QueueRow) =>
    r.status === "open" &&
    !!r.due_at &&
    dueState(now, null, new Date(r.due_at)) === "late";
  const active = editing || (!focus ? route : "");
  const exit = useCallback(() => {
    setEditing("");
    setMode("log");
    location.hash = "today";
  }, []);
  function openItem(id: string, m: "log" | "snooze") {
    setEditing(id);
    setMode(m);
    setNotice("");
  }
  const chooseRow = (r: QueueRow) => {
    setHighlight(r.id);
    document.getElementById("queue-" + r.id)?.focus({ preventScroll: true });
    document
      .getElementById("queue-" + r.id)
      ?.scrollIntoView({ block: "nearest" });
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (
        e.defaultPrevented ||
        document.querySelector("dialog[open]") ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey
      )
        return;
      if (focus && e.key === "Escape") {
        e.preventDefault();
        exit();
        return;
      }
      if (
        active ||
        focus ||
        el.closest("input,textarea,select,[contenteditable=true]")
      )
        return;
      const k = e.key.toLowerCase();
      if (!["j", "k", "x", "enter", "s", "l"].includes(k) || !sorted.length)
        return;
      if (k === "enter" && el.closest("button,a")) return;
      const idx = sorted.findIndex((r) => r.id === highlight),
        r = sorted[Math.max(idx, 0)];
      if (k === "j" || k === "k") {
        e.preventDefault();
        chooseRow(
          sorted[
            Math.max(0, Math.min(sorted.length - 1, idx + (k === "j" ? 1 : -1)))
          ],
        );
        return;
      }
      if (idx < 0) return;
      if (k === "x") {
        e.preventDefault();
        setSelected((ids) =>
          ids.includes(r.id) ? ids.filter((id) => id !== r.id) : [...ids, r.id],
        );
      }
      if (k === "enter") {
        e.preventDefault();
        location.hash = "companies/" + r.company_id;
      }
      if (r.status === "open" && (k === "l" || (k === "s" && e.shiftKey))) {
        e.preventDefault();
        openItem(r.id, k === "s" ? "snooze" : "log");
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [active, focus, sorted, highlight, exit]);
  if (!data)
    return (
      <div className="inlineState" role={fault ? "alert" : "status"}>
        {fault || "Loading your shift..."}{" "}
        {fault && <button onClick={() => void refresh()}>Try again</button>}
      </div>
    );
  const flag = fault && (
    <div role="alert" className="inlineState">
      {fault} <button onClick={() => void refresh()}>Retry</button>
    </div>
  );
  if (focus)
    return (
      <>
        {flag}
        <FocusSession
          rows={queueGroups.flatMap((g) =>
            rows.filter((r) => queueGroup(r, now, data.cutoff) === g),
          )}
          profile={profile}
          call={call}
          refresh={refresh}
          exit={exit}
        />
      </>
    );
  if (active)
    return (
      <>
        {flag}
        <div className="focusToolbar">
          <button onClick={exit}>
            Back to queue <kbd>Esc</kbd>
          </button>
        </div>
        <ShiftWork
          key={active + mode}
          id={active}
          mode={mode}
          profile={profile}
          call={call}
          exit={exit}
          finish={async (msg) => {
            setNotice(msg);
            setLeaving(active);
            exit();
            await new Promise((r) => setTimeout(r, 130));
            await refresh();
            setLeaving("");
            window.dispatchEvent(new Event("crm-live"));
          }}
        />
      </>
    );
  const setFilter = (k: keyof Filters, val: string) => {
    setF({ ...f, [k]: val });
    setSelected([]);
    setHighlight("");
  };
  return (
    <div className="todayPage">
      {flag}
      <ShiftSummary data={data} now={now} />
      <div className="shiftLayout">
        <section className="queueSection">
          <div className="queueToolbar">
            <h2>
              Your queue{" "}
              <small>{rows.filter((r) => r.status === "open").length}</small>
            </h2>
            <details className="queueFilter">
              <summary>
                Filters
                {[f.campaign, f.channel, f.stage].filter(Boolean).length
                  ? " (" +
                    [f.campaign, f.channel, f.stage].filter(Boolean).length +
                    ")"
                  : ""}
              </summary>
              <div>
                {(["campaign", "channel", "stage"] as const).map((key) => (
                  <label key={key}>
                    {words(key)}
                    <Select
                      label={"Queue " + key}
                      value={f[key]}
                      onChange={(v) => setFilter(key, v)}
                      options={[
                        ["", "All"] as const,
                        ...(key === "campaign"
                          ? ["estimating", "design"]
                          : Array.from(
                              new Set(data.rows.map((r) => r[key])),
                            ).sort()
                        ).map((x) => [x, words(x)] as const),
                      ]}
                    />
                  </label>
                ))}
              </div>
            </details>
            <Select
              label="Queue sort"
              value={f.sort}
              onChange={(v) => setFilter("sort", v)}
              options={[
                ["callable", "Callable first"],
                ["due", "Due first"],
                ["temperature", "Temperature"],
              ]}
            />
            <button
              className="primaryBtn"
              onClick={() => (location.hash = "follow-up-mode")}
            >
              <Crosshair size={15} /> Start follow-up mode <kbd>U</kbd>
            </button>
          </div>
          {notice && (
            <p className="shiftNotice" role="status">
              {notice}
            </p>
          )}
          {selected.length > 0 && (
            <p className="shiftNotice">
              {selected.length} selected{" "}
              <button onClick={() => setSelected([])}>Clear</button>{" "}
              <button
                onClick={() => {
                  const r = sorted.find(
                    (r) => selected.includes(r.id) && r.status === "open",
                  );
                  if (r) openItem(r.id, "log");
                }}
                disabled={
                  !sorted.some(
                    (r) => r.status === "open" && selected.includes(r.id),
                  )
                }
              >
                Log first selected
              </button>
            </p>
          )}
          {queueGroups.map((g) => {
            const items = rows.filter(
              (r) => queueGroup(r, now, data.cutoff) === g,
            );
            // Price due shows only when there is one (decision 75).
            if (g === "Price due" && !items.length) return null;
            return (
              <div className="queueGroup" data-group={g} key={g}>
                <h3
                  className={
                    g === "Price due"
                      ? "queuePrice"
                      : g === "Overdue" && items.length
                        ? "queueLate"
                        : ""
                  }
                >
                  {g === "Done today" ? (
                    <button aria-expanded={done} onClick={() => setDone(!done)}>
                      {g} <small>{items.length}</small> {done ? "▾" : "▸"}
                    </button>
                  ) : (
                    <>
                      {g} <small>{items.length}</small>
                    </>
                  )}
                </h3>
                {(g !== "Done today" || done) &&
                  (!items.length ? (
                    <p className="emptyGroup">No follow-ups in this group.</p>
                  ) : (
                    items.map((r) => (
                      <div
                        tabIndex={0}
                        id={"queue-" + r.id}
                        key={r.id}
                        className={
                          "queueRow " +
                          (priceDue(r) ? "priceRow " : "") +
                          (highlight === r.id ? "active " : "") +
                          (leaving === r.id ? "leaving" : "")
                        }
                        onFocus={() => setHighlight(r.id)}
                      >
                        <input
                          type="checkbox"
                          aria-label={"Select " + r.name + " " + r.purpose}
                          checked={selected.includes(r.id)}
                          onChange={(e) =>
                            setSelected(
                              e.target.checked
                                ? [...selected, r.id]
                                : selected.filter((x) => x !== r.id),
                            )
                          }
                        />
                        <div>
                          <a href={"#companies/" + r.company_id}>{r.name}</a>
                          <small>
                            {[r.contact_name, r.title]
                              .filter(Boolean)
                              .join(", ")}
                          </small>
                        </div>
                        <div>
                          <b>
                            {r.channel === "call" ? (
                              <Phone />
                            ) : r.channel === "email" ? (
                              <EnvelopeSimple />
                            ) : (
                              <ChatText />
                            )}
                            {words(r.channel)}
                          </b>
                          <small title={r.purpose}>{r.purpose}</small>
                        </div>
                        <div>
                          <b>
                            <i
                              className={
                                "stageDot " +
                                (stageDotClass[r.stage] ?? "sSamples")
                              }
                            />
                            {words(r.stage).replace(/^w/, (x) =>
                              x.toUpperCase(),
                            )}
                          </b>
                          {callGoal(r.stage, r) && (
                            <span className="callGoal">
                              {callGoal(r.stage, r)}
                            </span>
                          )}
                          <small>
                            {r.price_amount
                              ? usd(r.price_amount)
                              : r.bid_due_date
                                ? "Bid " + shortDate(r.bid_due_date)
                                : (r.cadence ?? r.job)}
                          </small>
                        </div>
                        <div>
                          <b className="mono">
                            {clockText(now, r.timezone, true)}
                          </b>
                          <small>
                            {[r.city, r.state].filter(Boolean).join(", ")}
                          </small>
                        </div>
                        <div className="rowDue">
                          {/* 15 to 60 minutes past a set time shows as late, in amber (QA item 47). */}
                          <b
                            className={
                              group(r, now, data.cutoff) === "Overdue"
                                ? "queueLate"
                                : late(r)
                                  ? "queueLateSoft"
                                  : ""
                            }
                          >
                            {g === "Done today"
                              ? "Done"
                              : group(r, now, data.cutoff) === "Overdue"
                                ? lateAge(r, now, data.cutoff) + " overdue"
                                : late(r)
                                  ? lateAge(r, now, data.cutoff) + " late"
                                  : r.due_at
                                    ? clockText(r.due_at, "Asia/Karachi") +
                                      " PKT"
                                    : "Today"}
                          </b>
                          <small>
                            {r.due_at
                              ? clockText(r.due_at, r.timezone, true)
                              : r.cadence
                                ? r.cadence +
                                  " / " +
                                  ((r.cadence_step ?? 0) + 1)
                                : shortDate(r.due_shift)}
                          </small>
                        </div>
                        <div className="queueActions">
                          {r.status === "open" && (
                            <>
                              <button onClick={() => openItem(r.id, "log")}>
                                Log
                              </button>
                              <button onClick={() => openItem(r.id, "snooze")}>
                                Snooze
                              </button>
                            </>
                          )}
                          <a href={"#companies/" + r.company_id}>Open</a>
                        </div>
                      </div>
                    ))
                  ))}
              </div>
            );
          })}
        </section>
        <ShiftRail data={data} call={call} user={profile.id} reload={refresh} />
      </div>
    </div>
  );
}
