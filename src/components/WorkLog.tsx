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
  mergeFields,
  mergeText,
  outcomes,
  recordFields,
  type Entry,
  type Pending,
  type Reminder,
  type Template,
} from "../lib/logging";
import {
  dateLabel,
  dueLabel,
  message,
  words,
  type Company,
  type CompanyCall,
  type Detail,
  type Directory,
} from "../lib/companies";
import type { Profile } from "../lib/workspace";
import { DayField, Select, TimeField, Toggles } from "./Controls";
import { clockLabel, dayLabel, dayLabelYear } from "../lib/stages";
import { shiftDay, standardWindow } from "../lib/time";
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
const channels = ["call", "email", "text", "meeting", "linkedin", "facebook", "other"];
/** "Tue 8 Dec, 9:14 PM PKT" for a callback instant. */
function pktLabel(at: Date) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(at);
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Karachi",
  }).format(at);
  return dayLabel(day) + ", " + time + " PKT";
}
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
          <div
            className={
              "entry " + (e.pinned ? "redline" : "") + (e.id === "pending" ? " savingEntry" : "")
            }
          >
            <div>
              <strong>
                {e.kind === "call"
                  ? "Call" +
                    (e.outcome ? ", " + words(e.outcome).toLowerCase() : "")
                  : e.title}
              </strong>
              <small>
                {e.id === "pending"
                  ? "Saving"
                  : new Intl.DateTimeFormat("en-US", {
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
  // The step that is due shows the real open follow-up, which a snooze, an early log or a
  // stage move may have moved off the plan (QA item 21).
  return (
    <section className="cadenceSteps">
      <div className="sectionHead">
        <h3>Cadence</h3>
        <small>{task.plan.name}</small>
      </div>
      {task.plan.steps.map((s) => {
        const due = s.index === task.plan.index;
        return (
          <div key={s.index} className={due ? "current" : ""}>
            <span>{s.index < (task.plan.index ?? 0) ? "Done" : due ? "Due" : "Next"}</span>
            <b>
              {s.bid_eve
                ? "Before bid"
                : s.offset_days
                  ? "Day " + s.offset_days
                  : task.plan.key === "delivery"
                    ? "Delivery day"
                    : "Day 0"}
              , {due ? task.channel : s.channel}
              {s.also_channel && !due ? " + " + s.also_channel : ""}
            </b>
            <small>{dueLabel(due ? task.due : s.date, due ? task.due_at : null)}</small>
          </div>
        );
      })}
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
  /** Shows the log on the record at once; null rolls it back if the save fails. */
  pending?: (p: Pending) => void;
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
  pending,
}: Props) {
  const today = localDate(new Date(), c.timezone),
    raw = task.plan.suggestion;
  const suggested = raw.date < today ? weekdayOnOrAfter(today) : raw.date;
  // Snooze starts at Tomorrow and never earlier than the follow-up was due (QA item 14).
  const snoozeFloor = task.due > today ? task.due : today,
    snoozeStart = weekdayOnOrAfter(addDays(snoozeFloor, 1));
  const [kind, setKind] = useState<Kind>(
      task.pending_payment
        ? "note"
        : shiftMode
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
    [day, setDay] = useState(shiftMode === "snooze" ? snoozeStart : suggested),
    [clock, setClock] = useState(""),
    [purpose, setPurpose] = useState(raw.purpose),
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
    schedule = useRef<HTMLButtonElement>(null),
    timeBox = useRef<HTMLInputElement>(null);
  const isNote = kind === "note" && !snooze;
  // A second no-answer, voicemail or gatekeeper on this follow-up today keeps the cadence step
  // (decision 57); the next step starts from the one already set.
  const unanswered = ["no_answer", "voicemail", "gatekeeper"];
  const triedToday = detail.history.some(
    (e) =>
      e.kind === "call" &&
      unanswered.includes(e.outcome ?? "") &&
      e.day === shiftDay(new Date()) &&
      (e.job ?? null) === (task.deal_id ? task.name : null),
  );
  const retry = !snooze && kind === "call" && unanswered.includes(outcome) && triedToday;
  function chooseOutcome(x: string) {
    setOutcome(x);
    if (!snooze && unanswered.includes(x) && triedToday) {
      setDay(task.due > today ? task.due : weekdayOnOrAfter(today));
      setChannel(task.channel);
      setPurpose(task.purpose);
    } else if (x === "callback_requested") {
      // A callback is a near call at a set time, not the next cadence date (decision 61).
      setDay(weekdayOnOrAfter(addDays(today, 1)));
      setChannel("call");
      setTimeout(() => timeBox.current?.focus(), 0);
      return;
    }
    notes.current?.focus();
  }
  function setSnoozing(on: boolean) {
    setSnooze(on);
    setError("");
    setDay(on ? snoozeStart : suggested);
  }
  // The key handler below reads the newest versions of these.
  const latest = useRef({ chooseOutcome, setSnoozing });
  useEffect(() => {
    latest.current = { chooseOutcome, setSnoozing };
  });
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
  const zoneShort =
    new Intl.DateTimeFormat("en-US", { timeZone: c.timezone, timeZoneName: "short" })
      .formatToParts(new Date((day || today) + "T12:00:00Z"))
      .find((p) => p.type === "timeZoneName")?.value ?? "local";
  const person = detail.people.find((p) => p.id === contact);
  // Warnings, never blocks (QA item 13): a weekend for the client, a time outside their calling
  // hours, or a time when the shift in Lahore is over.
  const warnings: string[] = [];
  if (day && kind !== "note") {
    const w = c.calling_window ?? standardWindow;
    const dow = new Date(day + "T12:00:00Z").getUTCDay();
    if (dow === 0 || dow === 6) warnings.push(dayLabel(day).slice(0, 3) + " is a weekend for them.");
    if (clock && localInstant) {
      if (clock < w.start || clock >= w.end)
        warnings.push(
          clockLabel(clock) + " " + zoneShort + " is outside their calling hours (" +
            clockLabel(w.start) + " to " + clockLabel(w.end) + ").",
        );
      const pkt = Number(
        new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Karachi" }).format(
          localInstant,
        ),
      );
      if (pkt >= 2 && pkt < 17)
        warnings.push("That is " + pktLabel(localInstant) + ", outside the shift (5 PM to 2 AM PKT).");
    }
  }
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
    const missing = mergeFields(t).filter((k) => !fields[k]?.trim());
    const fill = (text: string) => mergeText(text, fields).replace(/\{[a-z_]+\}/g, "");
    setSubject(fill(t.subject ?? ""));
    setBody(fill(t.body));
    setError(
      missing.length
        ? "Check the draft: this record has no " + missing.map((k) => words(k).toLowerCase()).join(", ") + "."
        : "",
    );
  }
  const jobFields = ["deal_name", "price", "delivery_date", "bid_due_date"];
  const usable = detail.templates.filter(
    (t) => t.channel === kind && (!!task.deal_id || !mergeFields(t).some((k) => jobFields.includes(k))),
  );
  const hiddenJobTemplates =
    !task.deal_id && detail.templates.some((t) => t.channel === kind && mergeFields(t).some((k) => jobFields.includes(k)));
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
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
        latest.current.setSnoozing(e.shiftKey);
        schedule.current?.focus();
        return;
      }
      if (inside && kind === "call" && /^[1-7]$/.test(k)) {
        e.preventDefault();
        latest.current.chooseOutcome(outcomes[Number(k) - 1]);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [kind, shiftMode]);
  const leadStage = detail.stage?.lead_stage;
  // On a New lead the stage row offers Samples sent, which opens the sample chips (QA item 15).
  const stageOptions =
    !shiftMode || shiftMode === "log"
      ? leadStage === "project_asked"
        ? ["awaiting_project"]
        : leadStage === "new_lead"
          ? ["samples_sent", "project_asked", "awaiting_project"]
          : leadStage === "samples_sent"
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
    const sampling = showStage && leadMove === "samples_sent";
    if (isNote && !body.trim()) {
      setError("Write the note first.");
      notes.current?.focus();
      return;
    }
    if (showStage && leadMove === "awaiting_project" && (!awaitJob.trim() || !awaitDate)) {
      setError("Say which job they will send and when.");
      return;
    }
    if (!isNote && (!day || (!snooze && (!purpose.trim() || !channel)))) {
      setError(
        !day
          ? "Type a day like thu, +3 or 9 dec, or pick one."
          : "Choose a next step, date and purpose.",
      );
      return;
    }
    if (snooze && day < snoozeFloor) {
      setError("Snooze moves a follow-up later. Pick " + dayLabelYear(snoozeFloor, today) + " or after.");
      return;
    }
    if (!isNote && clock && !localInstant) {
      setError("That local time falls in a clock change. Choose another time.");
      return;
    }
    if (
      !snooze &&
      ((kind === "call" && !outcome) ||
        ((kind === "samples_sent" || sampling) && !sets.length))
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
    pending?.({
      entry: snooze
        ? null
        : {
            id: "pending",
            at: new Date().toISOString(),
            kind,
            title: kind === "samples_sent" ? "Samples sent" : words(kind),
            body: body.trim() || null,
            outcome: kind === "call" ? outcome : null,
            duration_sec: kind === "call" && duration ? Number(duration) * 60 : null,
            source: "manual",
            author: profile.full_name,
            job: task.deal_id ? task.name : null,
            day: shiftDay(new Date()),
            pinned: false,
          },
      next:
        snooze || isNote
          ? words(task.channel) + " / " + task.purpose
          : words(channel) + " / " + purpose,
      due: isNote ? task.due : day,
    });
    try {
      const moving = showStage && !!leadMove && !sampling;
      await call(
        isNote ? "work-note" : snooze ? "work-snooze" : moving ? "work-log-move" : "work-log",
        {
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
        samples: kind === "samples_sent" || sampling ? sets : [],
        channel,
        date: day,
        time: clock,
        purpose,
        decision: decision || null,
        duration: kind === "call" && duration ? Number(duration) * 60 : null,
        },
      );
      await saved(
        isNote
          ? "Note saved."
          : snooze
            ? "Follow-up snoozed."
            : sampling
              ? "Logged, samples sent, next step set."
              : moving
                ? "Logged and moved to " +
                  (leadMove === "project_asked" ? "Project asked." : "Awaiting project.")
                : retry
                  ? "Logged. Second try today, so the cadence stays at this step."
                  : "Logged. Next step set.",
      );
    } catch (e) {
      pending?.(null);
      setError(message(e));
      taskLock.current = false;
      setBusy(false);
    }
  };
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
        <div className="pickField">
          <span className="label" aria-hidden>
            Follow-up
          </span>
          <Select
            label="Follow-up record"
            disabled={!!shiftMode}
            value={task.id}
            options={detail.tasks.map((f) => [f.id, f.name] as const)}
            onChange={choose}
          />
        </div>
        {detail.people.length > 0 && (
          <div className="pickField">
            <span className="label" aria-hidden>
              With
            </span>
            <Select
              label="Activity contact"
              value={contact}
              options={detail.people.map(
                (p) => [p.id, [p.first_name, p.last_name].filter(Boolean).join(" ")] as const,
              )}
              onChange={setContact}
            />
          </div>
        )}
      </div>
      {task.pending_payment && (
        <p className="stepHint">
          A payment on this job is waiting for a manager&apos;s check, so the payment chase is paused.
          You can still log calls and notes.
        </p>
      )}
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
                    onClick={() => chooseOutcome(x)}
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
              <div className="pickField">
                <span className="label" aria-hidden>
                  Template
                </span>
                <Select
                  label="Message template"
                  value={tpl}
                  options={[
                    ["", "Write your own"] as const,
                    ...usable.map((t) => [t.id, t.name] as const),
                  ]}
                  onChange={(v) => {
                    setTpl(v);
                    applyTemplate(detail.templates.find((t) => t.id === v));
                  }}
                />
              </div>
              {hiddenJobTemplates && (
                <small className="stepHint">
                  Job templates (price, job name) show on a job&apos;s follow-up.
                </small>
              )}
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
            <Toggles
              label="Sample sets sent"
              options={dir.samples.map((s) => [s.id, s.name] as const)}
              value={sets}
              onChange={setSets}
            />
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
              Stay at{" "}
              {leadStage === "project_asked"
                ? "Project asked"
                : leadStage === "new_lead"
                  ? "New lead"
                  : "Samples sent"}
            </button>
            {stageOptions.map((k) => (
              <button
                type="button"
                key={k}
                aria-pressed={leadMove === k}
                onClick={() => {
                  setLeadMove(k);
                  if (k === "samples_sent") {
                    setChannel("call");
                    setPurpose("Check the samples arrived");
                    setDay(weekdayOnOrAfter(addDays(today, 2)));
                  }
                }}
              >
                {k === "samples_sent"
                  ? "Samples sent"
                  : k === "project_asked"
                    ? "Project asked"
                    : "Awaiting project"}
              </button>
            ))}
          </div>
          {leadMove === "samples_sent" && (
            <Toggles
              label="Sample sets sent"
              options={dir.samples.map((s) => [s.id, s.name] as const)}
              value={sets}
              onChange={setSets}
            />
          )}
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
      {isNote ? (
        <p className="noteHint">
          A note keeps the next step as it is:{" "}
          <b>
            {words(task.channel)}, {dayLabelYear(task.due, today)}
          </b>
          .
        </p>
      ) : (
      <div className="nextStep">
        <div className="nextLine">
          <span className="label">{snooze ? "Snooze until" : "Next step"}</span>
          {!snooze && (
            <Select
              label="Next channel"
              buttonRef={schedule}
              value={channel}
              options={channels.map((x) => [x, words(x)] as const)}
              onChange={setChannel}
            />
          )}
          {!snooze && (
            <button
              type="button"
              className="suggested"
              aria-pressed={day === suggested}
              onClick={() => {
                setDay(suggested);
                setChannel(raw.channel);
                setPurpose(raw.purpose);
              }}
            >
              {dayLabelYear(suggested, today)}
            </button>
          )}
          {[
            ["Tomorrow", snooze ? snoozeStart : weekdayOnOrAfter(addDays(today, 1))],
            ...(snooze
              ? [
                  ["In 3 days", addDays(today, 3)],
                  ["Next Monday", addDays(today, (8 - new Date(today + "T12:00:00Z").getUTCDay()) % 7 || 7)],
                ]
              : []),
          ].map(([label, d]) => (
            <button
              type="button"
              key={label}
              aria-pressed={day === d && (snooze || day !== suggested)}
              disabled={snooze && d < snoozeFloor}
              onClick={() => setDay(d)}
            >
              {label === "Tomorrow" && snooze && d !== addDays(today, 1)
                ? dayLabelYear(d, today)
                : label}
            </button>
          ))}
          {task.bid_eve && !snooze && (
            <button
              type="button"
              aria-pressed={day === task.bid_eve && day !== suggested}
              onClick={() => setDay(task.bid_eve!)}
            >
              Day before bid
            </button>
          )}
        </div>
        {retry && (
          <p className="stepHint">
            Second try today, so the cadence stays at this step. The next step starts
            from the one already set.
          </p>
        )}
        <div className="whenLine">
          <DayField
            label="When"
            value={day}
            onChange={setDay}
            onTime={setClock}
            today={today}
            required
            picks={false}
            min={snooze ? snoozeFloor : undefined}
          />
          <TimeField
            label={"Their time, " + zoneShort}
            value={clock}
            onChange={setClock}
            inputRef={timeBox}
            hint={localInstant ? pktLabel(localInstant) : undefined}
          />
        </div>
        {warnings.length > 0 && (
          <ul className="timeWarnings" aria-label="Check the time">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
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
          <DayField
            label="New decision date"
            value={decision}
            onChange={setDecision}
            today={today}
            min={today}
            required
            picks={false}
          />
        )}
      </div>
      )}
      <div className="workButtons">
        <button className="primaryBtn" disabled={busy}>
          {isNote ? "Save note" : snooze ? "Save snooze" : "Log and schedule"}{" "}
          <kbd>Ctrl Enter</kbd>
        </button>
        <button type="button" onClick={() => setSnoozing(!snooze)}>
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
