"use client";
import { useEffect, useRef, useState } from "react";
import {
  CalendarBlank,
  ChatText,
  EnvelopeSimple,
  NotePencil,
  Phone,
  Users,
} from "@phosphor-icons/react";
import {
  addDays,
  callbackTime,
  weekdayOnOrAfter,
  localDate,
  mergeText,
  outcomes,
  recordFields,
  type Entry,
  type Reminder,
  type Template,
} from "../lib/logging";
import {
  dateLabel,
  message,
  words,
  type Company,
  type CompanyCall,
  type Detail,
  type Directory,
} from "../lib/companies";
import type { Profile } from "../lib/workspace";
import { DayField } from "./StageLadder";
const icons = {
  call: Phone,
  email: EnvelopeSimple,
  text: ChatText,
  note: NotePencil,
  meeting: Users,
  samples_sent: CalendarBlank,
  linkedin: ChatText,
  facebook: ChatText,
  other: NotePencil,
};
const tabs = Object.keys(icons) as (keyof typeof icons)[];
type Kind = keyof typeof icons;
export function Timeline({ entries }: { entries: Entry[] }) {
  const [filter, setFilter] = useState("All");
  const filtered = entries
    .filter(
      (e) =>
        filter === "All" ||
        (filter === "Calls" && e.kind === "call") ||
        (filter === "Emails" && e.kind === "email") ||
        (filter === "Notes" && ["note", "redline"].includes(e.kind)) ||
        (filter === "System" &&
          ["system", "stage_change", "payment"].includes(e.kind)),
    )
    .sort(
      (a, b) =>
        b.day.localeCompare(a.day) ||
        Number(b.pinned) - Number(a.pinned) ||
        b.at.localeCompare(a.at),
    );
  return (
    <section className="timeline">
      <div className="sectionHead">
        <h3>Timeline</h3>
        <small>Shift day / PKT</small>
      </div>
      <div className="historyFilters">
        {["All", "Calls", "Emails", "Notes", "System"].map((x) => (
          <button
            key={x}
            aria-pressed={x === filter}
            onClick={() => setFilter(x)}
          >
            {x}
          </button>
        ))}
      </div>
      {filtered.map((e, i) => (
        <div key={e.id}>
          {filtered[i - 1]?.day !== e.day && <h4>{dateLabel(e.day)}</h4>}
          <div className={"entry " + (e.pinned ? "redline" : "")}>
            <div>
              <strong>
                {e.kind === "call"
                  ? "Call" +
                    (e.outcome ? ", " + words(e.outcome).toLowerCase() : "")
                  : e.title}
              </strong>
              <small>
                {new Intl.DateTimeFormat("en-US", {
                  hour: "numeric",
                  minute: "2-digit",
                  timeZone: "Asia/Karachi",
                }).format(new Date(e.at))}
              </small>
            </div>
            <small>
              {[
                e.author,
                e.job,
                e.duration_sec
                  ? Math.round(e.duration_sec / 60) + " min"
                  : null,
                e.source === "bcc"
                  ? "Logged by BCC"
                  : e.source === "sent_from_crm"
                    ? "Sent from CRM"
                    : words(e.source),
              ]
                .filter(Boolean)
                .join(" / ")}
            </small>
            {e.body && <p>{e.body}</p>}
          </div>
        </div>
      ))}
      {!filtered.length && <p>No matching activity.</p>}
    </section>
  );
}
export function Cadence({ task }: { task?: Reminder }) {
  if (!task?.plan?.steps) return null;
  return (
    <section className="cadenceSteps">
      <div className="sectionHead">
        <h3>Cadence</h3>
        <small>{task.plan.name}</small>
      </div>
      {task.plan.steps.map((s) => (
        <div
          key={s.index}
          className={s.index === task.plan.index ? "current" : ""}
        >
          <span>
            {s.index < (task.plan.index ?? 0)
              ? "Done"
              : s.index === task.plan.index
                ? "Due"
                : "Next"}
          </span>
          <b>
            {s.offset_days ? "Day " + s.offset_days : "Before bid"}, {s.channel}
            {s.also_channel ? " + " + s.also_channel : ""}
          </b>
          <small>{dateLabel(s.date)}</small>
        </div>
      ))}
    </section>
  );
}
type Props = {
  c: Company;
  detail: Detail;
  dir: Pick<Directory, "samples">;
  shiftMode?: "log" | "snooze";
  profile: Profile;
  call: CompanyCall;
  task: Reminder;
  choose: (id: string) => void;
  saved: (s: string) => Promise<void>;
  reload: () => void;
};
export function WorkLog({
  c,
  detail,
  dir,
  profile,
  call,
  task,
  choose,
  shiftMode,
  saved,
  reload,
}: Props) {
  const today = localDate(new Date(), c.timezone),
    raw = task.plan.suggestion;
  const suggested = raw.date < today ? weekdayOnOrAfter(today) : raw.date;
  const [kind, setKind] = useState<Kind>(
      shiftMode
        ? tabs.includes(task.channel as Kind)
          ? (task.channel as Kind)
          : "note"
        : "call",
    ),
    [outcome, setOutcome] = useState(""),
    [body, setBody] = useState(""),
    [subject, setSubject] = useState(""),
    [contact, setContact] = useState(detail.people[0]?.id ?? ""),
    [tpl, setTpl] = useState(""),
    [sets, setSets] = useState<string[]>([]);
  const [channel, setChannel] = useState(raw.channel),
    [day, setDay] = useState(suggested),
    [clock, setClock] = useState(""),
    [purpose, setPurpose] = useState(raw.purpose),
    [pick, setPick] = useState(false),
    [snooze, setSnooze] = useState(shiftMode === "snooze"),
    [decision, setDecision] = useState(""),
    [duration, setDuration] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    // Stage row (decision 31): after a connected call on a company follow-up, move the lead stage too.
    [leadMove, setLeadMove] = useState(""),
    [awaitJob, setAwaitJob] = useState(""),
    [awaitDate, setAwaitDate] = useState("");
  const form = useRef<HTMLFormElement>(null),
    notes = useRef<HTMLTextAreaElement>(null),
    taskLock = useRef(false),
    token = useRef(""),
    callTab = useRef<HTMLButtonElement>(null),
    schedule = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (shiftMode) {
      const tab = form.current?.querySelector<HTMLButtonElement>(
        '[aria-pressed="true"][data-work-tab]',
      );
      (tab ?? form.current?.querySelector<HTMLButtonElement>("button"))?.focus({
        preventScroll: true,
      });
    }
  }, [shiftMode]);
  const expired =
    task.stage === "price_sent" &&
    task.bid_due_date &&
    task.bid_due_date < today &&
    (task.decision_due_date ?? task.bid_due_date) < today;
  const localInstant = callbackTime(day, clock, c.timezone);
  const person = detail.people.find((p) => p.id === contact);
  function tab(k: Kind) {
    setKind(k);
    setError("");
    setTpl("");
    setBody("");
    setSubject("");
    setSnooze(false);
    if (k === "samples_sent" && !task.deal_id) {
      setChannel("call");
      setPurpose("Check the samples arrived");
      let next = addDays(today, 2);
      while ([0, 6].includes(new Date(next + "T12:00:00Z").getUTCDay()))
        next = addDays(next, 1);
      setDay(next);
    }
  }
  function applyTemplate(t: Template | undefined) {
    if (!t) return;
    const fields = recordFields(c, person, task, profile);
    setSubject(mergeText(t.subject ?? "", fields));
    setBody(mergeText(t.body, fields));
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        task.pending_payment ||
        document.querySelector("dialog[open]")
      )
        return;
      const el = e.target as HTMLElement,
        k = e.key.toLowerCase(),
        inside = form.current?.contains(el);
      if ((e.ctrlKey || e.metaKey) && k === "enter" && inside) {
        e.preventDefault();
        form.current?.requestSubmit();
        return;
      }
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (k === "escape" && inside) {
        if (shiftMode) return;
        e.preventDefault();
        setBody("");
        setSubject("");
        setOutcome("");
        setTpl("");
        setError("");
        setSnooze(false);
        callTab.current?.focus();
        return;
      }
      if (el.closest("textarea,input,select,[contenteditable=true]")) return;
      const target = (
        { l: "call", e: "email", x: "text", o: "note" } as Record<string, Kind>
      )[k];
      if (target) {
        e.preventDefault();
        form.current
          ?.querySelector<HTMLButtonElement>('[data-work-tab="' + target + '"]')
          ?.click();
        if (target === "call") callTab.current?.focus();
        else notes.current?.focus();
        return;
      }
      if (k === "s") {
        e.preventDefault();
        setSnooze(e.shiftKey);
        schedule.current?.focus();
        return;
      }
      if (inside && kind === "call" && /^[1-7]$/.test(k)) {
        e.preventDefault();
        setOutcome(outcomes[Number(k) - 1]);
        notes.current?.focus();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [kind, task.pending_payment, shiftMode]);
  const leadStage = detail.stage?.lead_stage;
  const stageOptions =
    !shiftMode || shiftMode === "log"
      ? leadStage === "project_asked"
        ? ["awaiting_project"]
        : leadStage === "samples_sent" || leadStage === "new_lead"
          ? ["project_asked", "awaiting_project"]
          : []
      : [];
  const showStage =
    !snooze &&
    !task.deal_id &&
    kind === "call" &&
    outcome === "connected" &&
    stageOptions.length > 0 &&
    !!detail.stage &&
    !["nurture", "not_a_fit", "do_not_contact"].includes(detail.stage.lifecycle);
  const submit = async () => {
    if (taskLock.current) return;
    setError("");
    if (showStage && leadMove === "awaiting_project" && (!awaitJob.trim() || !awaitDate)) {
      setError("Say which job they will send and when.");
      return;
    }
    if (!day || (!snooze && (!purpose.trim() || !channel))) {
      setError("Choose a next step, date and purpose.");
      return;
    }
    if (clock && !localInstant) {
      setError("That local time falls in a clock change. Choose another time.");
      return;
    }
    if (
      !snooze &&
      ((kind === "call" && !outcome) ||
        (kind === "samples_sent" && !sets.length))
    ) {
      setError(
        kind === "call"
          ? "Pick a call outcome."
          : "Choose at least one sample set.",
      );
      return;
    }
    if (
      !snooze &&
      ["email", "text"].includes(kind) &&
      /\{[a-z_]+\}/.test(body + subject)
    ) {
      setError("Fill in the missing template fields in your draft.");
      return;
    }
    taskLock.current = true;
    setBusy(true);
    token.current ||= crypto.randomUUID();
    try {
      const moving = showStage && !!leadMove;
      await call(snooze ? "work-snooze" : moving ? "work-log-move" : "work-log", {
        ...(moving
          ? {
              lead_stage: leadMove,
              awaiting_job: leadMove === "awaiting_project" ? awaitJob : "",
              awaiting_expected_date: leadMove === "awaiting_project" ? awaitDate : "",
            }
          : {}),
        company: c.id,
        task: task.id,
        revision: task.revision,
        token: token.current,
        type: kind,
        contact: contact || null,
        outcome: kind === "call" ? outcome || null : null,
        body,
        subject: kind === "email" ? subject : "",
        samples: sets,
        channel,
        date: day,
        time: clock,
        purpose,
        decision: decision || null,
        duration: kind === "call" && duration ? Number(duration) * 60 : null,
      });
      await saved(
        snooze
          ? "Follow-up snoozed."
          : moving
            ? "Logged, moved to " +
              (leadMove === "project_asked" ? "Project asked" : "Awaiting project") +
              " and scheduled."
            : "Activity logged and next follow-up scheduled.",
      );
    } catch (e) {
      setError(message(e));
      taskLock.current = false;
      setBusy(false);
    }
  };
  if (task.pending_payment)
    return (
      <div className="workComposer">
        <h3>Awaiting payment verification</h3>
        <p>Follow-up resumes after the payment is reviewed.</p>
      </div>
    );
  return (
    <form
      inert={busy}
      ref={form}
      className="workComposer"
      aria-label="Log activity and schedule"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="workContext">
        <label>
          Follow-up
          <select
            disabled={!!shiftMode}
            aria-label="Follow-up record"
            value={task.id}
            onChange={(e) => choose(e.target.value)}
          >
            {detail.tasks.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        {detail.people.length > 0 && (
          <select
            aria-label="Activity contact"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
          >
            {detail.people.map((p) => (
              <option value={p.id} key={p.id}>
                {p.first_name} {p.last_name}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="workTabs">
        {tabs
          .filter(
            (k) =>
              !["linkedin", "facebook", "other"].includes(k) ||
              (shiftMode && task.channel === k),
          )
          .map((k) => {
            const Icon = icons[k];
            return (
              <button
                key={k}
                data-work-tab={k}
                ref={k === "call" ? callTab : undefined}
                type="button"
                aria-pressed={!snooze && kind === k}
                onClick={() => tab(k)}
              >
                <Icon size={14} weight="light" />
                {k === "samples_sent" ? "Samples" : words(k)}
              </button>
            );
          })}
      </div>
      {!snooze && (
        <div className="workBody">
          {kind === "call" && (
            <>
              <div className="outcomes" aria-label="Call outcome">
                {outcomes.map((x, i) => (
                  <button
                    type="button"
                    key={x}
                    aria-pressed={outcome === x}
                    onClick={() => {
                      setOutcome(x);
                      notes.current?.focus();
                    }}
                  >
                    <kbd>{i + 1}</kbd>
                    {words(x)}
                  </button>
                ))}
              </div>
              <details>
                <summary>Call duration</summary>
                <label>
                  Minutes{" "}
                  <input
                    aria-label="Call duration in minutes"
                    type="number"
                    min="1"
                    max="1440"
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                  />
                </label>
              </details>
            </>
          )}
          {["email", "text"].includes(kind) && (
            <>
              <label>
                Template
                <select
                  aria-label="Message template"
                  value={tpl}
                  onChange={(e) => {
                    setTpl(e.target.value);
                    applyTemplate(
                      detail.templates.find((t) => t.id === e.target.value),
                    );
                  }}
                >
                  <option value="">Write your own</option>
                  {detail.templates
                    .filter((t) => t.channel === kind)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </label>
              {kind === "email" && (
                <label>
                  Subject
                  <input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                  />
                </label>
              )}
            </>
          )}
          {kind === "samples_sent" && (
            <label>
              Sample sets sent
              <select
                aria-label="Sample sets sent"
                multiple
                size={3}
                value={sets}
                onChange={(e) =>
                  setSets([...e.target.selectedOptions].map((o) => o.value))
                }
              >
                {dir.samples.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <textarea
            ref={notes}
            aria-label="Activity notes"
            rows={3}
            value={body}
            required={["note", "email", "text", "meeting"].includes(kind)}
            placeholder={
              kind === "email"
                ? "Email body"
                : kind === "text"
                  ? "Text message"
                  : "Activity notes"
            }
            onChange={(e) => setBody(e.target.value)}
          />
          {kind === "email" && (
            <small>Email log only. Record a message you sent.</small>
          )}
          {kind === "text" && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(body);
                  setError("Text copied.");
                } catch {
                  setError("Select the text and copy it.");
                }
              }}
            >
              Copy text
            </button>
          )}
        </div>
      )}
      {showStage && (
        <div className="stageRow" aria-label="Stage">
          <span className="label">Stage</span>
          <div className="stageChoices">
            <button type="button" aria-pressed={!leadMove} onClick={() => setLeadMove("")}>
              Stay at {leadStage === "project_asked" ? "Project asked" : "Samples sent"}
            </button>
            {stageOptions.map((k) => (
              <button
                type="button"
                key={k}
                aria-pressed={leadMove === k}
                onClick={() => setLeadMove(k)}
              >
                {k === "project_asked" ? "Project asked" : "Awaiting project"}
              </button>
            ))}
          </div>
          {leadMove === "awaiting_project" && (
            <div className="stageAwait">
              <label>
                Which job
                <input
                  value={awaitJob}
                  onChange={(e) => setAwaitJob(e.target.value)}
                  placeholder="Fire Station 12 remodel"
                />
              </label>
              <DayField
                label="Expected"
                value={awaitDate}
                onChange={setAwaitDate}
                today={today}
                picks={false}
              />
            </div>
          )}
        </div>
      )}
      <div className="nextStep">
        <div className="nextLine">
          <span className="label">{snooze ? "Snooze until" : "Next step"}</span>
          {!snooze && (
            <select
              ref={schedule}
              aria-label="Next channel"
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
            >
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
          )}
          <button
            type="button"
            className="suggested"
            aria-pressed={!pick && day === suggested}
            onClick={() => {
              setDay(suggested);
              setChannel(raw.channel);
              setPurpose(raw.purpose);
              setPick(false);
            }}
          >
            {dateLabel(suggested)}
          </button>
          <button
            type="button"
            onClick={() => {
              setDay(task.plan.tomorrow);
              setPick(false);
            }}
          >
            Tomorrow
          </button>
          {task.bid_eve && (
            <button
              type="button"
              onClick={() => {
                setDay(task.bid_eve!);
                setPick(false);
              }}
            >
              Day before bid
            </button>
          )}
          <button type="button" onClick={() => setPick(true)}>
            Pick date
          </button>
        </div>
        {snooze && (
          <div className="workButtons">
            {[
              ["In 3 days", 3],
              [
                "Next Monday",
                (8 - new Date(today + "T12:00:00Z").getUTCDay()) % 7 || 7,
              ],
            ].map(([label, n]) => (
              <button
                type="button"
                key={label}
                onClick={() => setDay(addDays(today, Number(n)))}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="nextLine">
          {pick ? (
            <label>
              Due date
              <input
                aria-label="Due date"
                type="date"
                required
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
            </label>
          ) : (
            <small>{dateLabel(day)}</small>
          )}
          <label>
            Local time
            <input
              aria-label="Local callback time"
              type="time"
              value={clock}
              onChange={(e) => setClock(e.target.value)}
            />
          </label>
          {localInstant && (
            <small>
              {new Intl.DateTimeFormat("en-US", {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
                timeZone: "Asia/Karachi",
              }).format(localInstant)}{" "}
              PKT
            </small>
          )}
        </div>
        {!snooze && (
          <label>
            Purpose
            <input
              required
              aria-label="Next purpose"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
            />
          </label>
        )}
        {expired && !snooze && (
          <label>
            New decision date
            <input
              type="date"
              required
              min={today}
              value={decision}
              onChange={(e) => setDecision(e.target.value)}
            />
          </label>
        )}
      </div>
      <div className="workButtons">
        <button className="primaryBtn" disabled={busy}>
          {snooze ? "Save snooze" : "Log and schedule"} <kbd>Ctrl Enter</kbd>
        </button>
        <button type="button" onClick={() => setSnooze(!snooze)}>
          {snooze ? "Back to activity" : "Snooze"}
        </button>
      </div>
      {error && (
        <p role="status">
          {error}{" "}
          {error.includes("Refresh") && (
            <button type="button" onClick={reload}>
              Refresh record
            </button>
          )}
        </p>
      )}
    </form>
  );
}
