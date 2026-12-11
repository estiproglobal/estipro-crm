"use client";
// House controls (PLAN-V2 D1): typed dates and times, a keyboard dropdown and toggle chips,
// in place of the browser's own select, date and time boxes.
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  CalendarBlank,
  CaretDown,
  CaretLeft,
  CaretRight,
} from "@phosphor-icons/react";
import {
  addDays,
  clockLabel,
  dayLabelYear,
  parseClock,
  readDay,
  readWhen,
  weekday,
} from "../lib/stages";

/**
 * A date box that reads typed dates ("thu", "+3", "9 jan") and offers quick picks.
 * With `onTime`, it also reads a time after the day ("mon 9pm").
 */
export function DayField({
  label,
  value,
  onChange,
  today,
  required = false,
  picks = true,
  calendar = false,
  popup = false,
  onTime,
  min,
  max,
}: {
  label: string;
  value: string;
  onChange: (day: string) => void;
  today: string;
  required?: boolean;
  /** Quick picks: the default three, none, or a list of [label, day]. */
  picks?: boolean | [string, string][];
  /** A "Pick a date" button that opens a month calendar (decision 76). */
  calendar?: boolean;
  /**
   * Clicking the box (or its calendar button) opens a month calendar under it (decision 81).
   * Typing still works: the calendar opens only on a click, never on keyboard focus.
   */
  popup?: boolean;
  onTime?: (time: string) => void;
  min?: string;
  /** The latest day allowed, for things that already happened (payments, deliveries). */
  max?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false),
    [fromBox, setFromBox] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  // A click anywhere outside the box and its calendar closes the calendar.
  useEffect(() => {
    if (!open || !popup) return;
    const away = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open, popup]);
  const show = (d: string) => (d ? dayLabelYear(d, today) : "");
  const [text, setText] = useState(show(value));
  const [seen, setSeen] = useState(value);
  // A day and month already past this year is read as next year only once the BDE says yes
  // (QA item 11). This holds the text they confirmed.
  const [confirmed, setConfirmed] = useState("");
  const read = (t: string) => {
    if (onTime) return readWhen(t, today);
    const r = readDay(t, today);
    // A box for something that already happened reads "1 nov" as this year's 1 Nov.
    if (r?.rolled && max)
      return {
        ...r,
        day: Number(r.day.slice(0, 4)) - 1 + r.day.slice(4),
        rolled: false,
        far: false,
        time: "",
      };
    return r && { ...r, time: "" };
  };
  // A quick pick or the parent changed the day: show it, unless the typed text already says it.
  if (value !== seen) {
    setSeen(value);
    if (read(text)?.day !== value) setText(show(value));
  }
  const parsed = read(text);
  const asking = !!parsed?.rolled && confirmed !== text;
  const early = !!(parsed && min && parsed.day < min);
  const late = !!(parsed && max && parsed.day > max);
  const far = !!parsed?.far && !max;
  const bad = (text.trim() !== "" && !parsed) || early || late || far || asking;
  const box = useRef<HTMLInputElement>(null);
  const why = early
    ? "Choose " + show(min!) + " or later."
    : late
      ? max === today
        ? "Pick today or an earlier day."
        : "Choose " + show(max!) + " or earlier."
      : far
        ? "Choose a date within a year."
        : asking
          ? "Is " + show(parsed!.day) + " right? Confirm the year."
          : bad
            ? "Type a day like thu, +3 or 9 dec."
            : "";
  useEffect(() => {
    box.current?.setCustomValidity(why);
  }, [why]);
  function take(t: string, ok = confirmed) {
    const r = read(t);
    if (r && !r.far && (!r.rolled || ok === t)) {
      setSeen(r.day);
      onChange(r.day);
      if (r.time) onTime?.(r.time);
    }
  }
  return (
    <div className={"dayField" + (popup ? " popField" : "")} ref={wrap}>
      <label htmlFor={id}>{label}</label>
      <div className="dayInput">
        <input
          ref={box}
          id={id}
          value={text}
          required={required}
          autoComplete="off"
          placeholder={onTime ? "thu, +3, mon 9pm" : "thu, +3 or 9 dec"}
          aria-invalid={bad}
          aria-describedby={bad && text.trim() ? id + "-why" : undefined}
          onChange={(e) => {
            setText(e.target.value);
            take(e.target.value);
          }}
          onBlur={() => value && !bad && setText(show(value))}
          onClick={
            popup
              ? () => {
                  setFromBox(true);
                  setOpen(true);
                }
              : undefined
          }
          onKeyDown={
            popup
              ? (e) => {
                  if (e.key === "Escape" && open) {
                    e.preventDefault();
                    e.stopPropagation();
                    setOpen(false);
                  } else if (e.key === "Tab") setOpen(false);
                }
              : undefined
          }
        />
        {popup && (
          <button
            type="button"
            className="calBtn"
            aria-label="Open the calendar"
            aria-expanded={open}
            tabIndex={-1}
            onClick={() => {
              setFromBox(false);
              setOpen(!open);
            }}
          >
            <CalendarBlank size={15} aria-hidden />
          </button>
        )}
        {parsed &&
          !bad &&
          text.trim().toLowerCase() !== show(parsed.day).toLowerCase() && (
            <small className="echo">{show(parsed.day)}</small>
          )}
      </div>
      {bad && text.trim() && (
        <small className="dayWhy" id={id + "-why"} role="status">
          {why}{" "}
          {asking && (
            <button
              type="button"
              onClick={() => {
                setConfirmed(text);
                take(text, text);
              }}
            >
              Yes, {parsed!.day.slice(0, 4)}
            </button>
          )}
        </small>
      )}
      {picks && (
        <div className="dayPicks">
          {(Array.isArray(picks)
            ? picks
            : [
                ["Tomorrow", weekday(addDays(today, 1))],
                ["+3", weekday(addDays(today, 3))],
                ["Next week", weekday(addDays(today, 7))],
              ]
          ).map(([l, d]) => (
            <button
              type="button"
              key={l}
              aria-pressed={value === d}
              onClick={() => {
                setSeen(d);
                onChange(d);
                setText(show(d));
                setOpen(false);
              }}
            >
              {l}
            </button>
          ))}
          {calendar && (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              Pick a date
            </button>
          )}
        </div>
      )}
      {(calendar || popup) && open && (
        <MonthCalendar
          value={value}
          takeFocus={!(popup && fromBox)}
          today={today}
          min={min ?? (max ? undefined : today)}
          max={max}
          close={() => setOpen(false)}
          pick={(d) => {
            setSeen(d);
            onChange(d);
            setText(show(d));
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

const monthName = (day: string) =>
  new Date(day + "T00:00:00Z").toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/** A month of days to click, Sunday first like a US wall calendar. Arrow keys move, Escape closes. */
function MonthCalendar({
  value,
  today,
  min,
  max,
  pick,
  close,
  takeFocus = true,
}: {
  value: string;
  today: string;
  /** Move keyboard focus into the calendar when it opens; off when it opened from a click in the box. */
  takeFocus?: boolean;
  min?: string;
  max?: string;
  pick: (day: string) => void;
  close: () => void;
}) {
  const [month, setMonth] = useState((value || today).slice(0, 8) + "01");
  const [focus, setFocus] = useState(value || today);
  const grid = useRef<HTMLDivElement>(null),
    opening = useRef(true);
  const first = new Date(month + "T00:00:00Z").getUTCDay();
  const start = addDays(month, -first);
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const shift = (n: number) => {
    const d = new Date(month + "T00:00:00Z");
    d.setUTCMonth(d.getUTCMonth() + n);
    setMonth(d.toISOString().slice(0, 10));
  };
  const allowed = (d: string) => (!min || d >= min) && (!max || d <= max);
  useEffect(() => {
    const wait = opening.current && !takeFocus;
    opening.current = false;
    if (!wait)
      grid.current
        ?.querySelector<HTMLButtonElement>('[data-day="' + focus + '"]')
        ?.focus();
  }, [focus, month, takeFocus]);
  return (
    <div
      className="monthCal"
      role="dialog"
      aria-label="Pick a date"
      onKeyDown={(e) => {
        const step = {
          ArrowLeft: -1,
          ArrowRight: 1,
          ArrowUp: -7,
          ArrowDown: 7,
        }[e.key];
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close();
        } else if (step) {
          e.preventDefault();
          const next = addDays(focus, step);
          if (next.slice(0, 7) !== month.slice(0, 7))
            setMonth(next.slice(0, 8) + "01");
          setFocus(next);
        }
      }}
    >
      <div className="monthHead">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => shift(-1)}
        >
          <CaretLeft />
        </button>
        <b>{monthName(month)}</b>
        <button type="button" aria-label="Next month" onClick={() => shift(1)}>
          <CaretRight />
        </button>
      </div>
      <div className="monthGrid" ref={grid}>
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
          <small key={d}>{d}</small>
        ))}
        {days.map((d) => (
          <button
            type="button"
            key={d}
            data-day={d}
            tabIndex={d === focus ? 0 : -1}
            disabled={!allowed(d)}
            aria-pressed={d === value}
            aria-label={dayLabelYear(d, today)}
            className={
              (d.slice(0, 7) !== month.slice(0, 7) ? "outside " : "") +
              (d === today ? "isToday" : "")
            }
            onClick={() => pick(d)}
          >
            {Number(d.slice(8))}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A time box that reads "2pm", "9:30", "21:30". Empty means no set time. */
export function TimeField({
  label,
  value,
  onChange,
  hint,
  inputRef,
}: {
  label: string;
  value: string;
  onChange: (clock: string) => void;
  hint?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const id = useId();
  const [text, setText] = useState(clockLabel(value));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (parseClock(text) !== value) setText(clockLabel(value));
  }
  const bad = text.trim() !== "" && !parseClock(text);
  const own = useRef<HTMLInputElement>(null);
  const box = inputRef ?? own;
  useEffect(() => {
    box.current?.setCustomValidity(bad ? "Type a time like 2pm or 9:30." : "");
  }, [bad]);
  return (
    <div className="timeField">
      <label htmlFor={id}>{label}</label>
      <input
        ref={box}
        id={id}
        value={text}
        autoComplete="off"
        placeholder="Any time"
        aria-invalid={bad}
        onChange={(e) => {
          setText(e.target.value);
          const c = e.target.value.trim() ? parseClock(e.target.value) : "";
          if (c !== null) {
            setSeen(c);
            onChange(c);
          }
        }}
        onBlur={() => !bad && setText(clockLabel(value))}
      />
      {hint && <small className="echo">{hint}</small>}
    </div>
  );
}

/**
 * A dropdown that looks the same in every browser. Arrow keys, Home, End, Enter, Escape
 * and first-letter jumps work as in a native select.
 */
export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
  buttonRef,
  placeholder = "Choose",
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  disabled?: boolean;
  buttonRef?: RefObject<HTMLButtonElement | null>;
  placeholder?: string;
}) {
  const id = useId();
  const own = useRef<HTMLButtonElement>(null);
  const btn = buttonRef ?? own;
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<{
    top: number;
    left: number;
    minWidth: number;
  } | null>(null);
  const current = options.find((o) => o[0] === value);
  useLayoutEffect(() => {
    if (!open) return;
    list.current?.focus({ preventScroll: true });
    // Scrolling the page closes the list; scrolling inside a long list (states) does not.
    const shut = (e: Event) => {
      if (e.target instanceof Node && list.current?.contains(e.target)) return;
      setOpen(false);
    };
    addEventListener("resize", shut);
    addEventListener("scroll", shut, true);
    return () => {
      removeEventListener("resize", shut);
      removeEventListener("scroll", shut, true);
    };
  }, [open]);
  useEffect(() => {
    if (open)
      list.current
        ?.querySelector(".active")
        ?.scrollIntoView({ block: "nearest" });
  }, [open, active]);
  function show() {
    // The list floats above the page so a card's rounded edge cannot clip it.
    const r = btn.current!.getBoundingClientRect();
    const tall = Math.min(260, options.length * 30 + 10);
    const below = r.bottom + 4 + tall < innerHeight;
    setPlace({
      top: below ? r.bottom + 4 : Math.max(8, r.top - 4 - tall),
      left: r.left,
      minWidth: r.width,
    });
    setActive(
      Math.max(
        0,
        options.findIndex((o) => o[0] === value),
      ),
    );
    setOpen(true);
  }
  function close() {
    setOpen(false);
    btn.current?.focus();
  }
  function pick(i: number) {
    onChange(options[i][0]);
    close();
  }
  return (
    <>
      <button
        type="button"
        ref={btn}
        className="pickBtn"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label + ", " + (current?.[1] ?? placeholder)}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            show();
          }
        }}
      >
        <span>{current?.[1] ?? placeholder}</span>
        <CaretDown size={12} weight="bold" aria-hidden />
      </button>
      {open && (
        <ul
          ref={list}
          id={id}
          role="listbox"
          tabIndex={-1}
          aria-label={label}
          aria-activedescendant={id + "-" + active}
          className="pickList"
          style={
            place ? { position: "fixed", ...place } : { visibility: "hidden" }
          }
          onBlur={(e) => {
            if (
              !e.currentTarget.contains(e.relatedTarget) &&
              e.relatedTarget !== btn.current
            )
              setOpen(false);
          }}
          onKeyDown={(e) => {
            // Keys typed in an open list belong to it, not to the page shortcuts (D, M, J, K).
            if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
            const last = options.length - 1;
            const go = (i: number) => {
              e.preventDefault();
              setActive(Math.max(0, Math.min(last, i)));
            };
            if (e.key === "ArrowDown") go(active + 1);
            else if (e.key === "ArrowUp") go(active - 1);
            else if (e.key === "Home") go(0);
            else if (e.key === "End") go(last);
            else if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              pick(active);
            } else if (e.key === "Escape") {
              e.preventDefault();
              close();
            } else if (e.key === "Tab") setOpen(false);
            else if (
              e.key.length === 1 &&
              !e.ctrlKey &&
              !e.metaKey &&
              !e.altKey
            ) {
              e.preventDefault();
              const k = e.key.toLowerCase();
              const order = [...options.keys()].map(
                (n) => (active + 1 + n) % options.length,
              );
              const hit = order.find((n) =>
                options[n][1].toLowerCase().startsWith(k),
              );
              if (hit !== undefined) setActive(hit);
            }
          }}
        >
          {options.map(([v, l], i) => (
            <li
              key={v}
              id={id + "-" + i}
              role="option"
              aria-selected={v === value}
              className={i === active ? "active" : undefined}
              onPointerDown={(e) => e.preventDefault()}
              onPointerMove={() => setActive(i)}
              onClick={(e) => {
                // Inside a label, a click would also press the button again and reopen the list.
                e.preventDefault();
                pick(i);
              }}
            >
              {l}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Chips that switch on and off, for picking several things (sample sets). */
export function Toggles({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [string, string])[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  return (
    <fieldset className="choice toggles">
      <legend>{label}</legend>
      {options.map(([k, l]) => (
        <button
          type="button"
          key={k}
          aria-pressed={value.includes(k)}
          onClick={() =>
            onChange(
              value.includes(k) ? value.filter((x) => x !== k) : [...value, k],
            )
          }
        >
          {l}
        </button>
      ))}
    </fieldset>
  );
}

/**
 * The house dropdown for a plain form (decision 42): it carries a name like a select did, and
 * "required" still stops the form, through a one-pixel box the browser can point at.
 */
export function PickField({
  label,
  name,
  options,
  initial = "",
  value,
  onChange,
  required = false,
  placeholder = "Select",
}: {
  label: string;
  name?: string;
  options: readonly (readonly [string, string])[];
  initial?: string | null;
  value?: string;
  onChange?: (v: string) => void;
  required?: boolean;
  placeholder?: string;
}) {
  const [own, setOwn] = useState(initial ?? "");
  const v = value ?? own;
  return (
    <span className="pickField">
      <Select
        label={label}
        value={v}
        options={options}
        placeholder={placeholder}
        onChange={(x) => {
          setOwn(x);
          onChange?.(x);
        }}
      />
      {name && (
        <input
          className="pickProxy"
          name={name}
          value={v}
          required={required}
          onChange={() => {}}
          tabIndex={-1}
          aria-hidden="true"
        />
      )}
    </span>
  );
}

/** Chips for picking several things in a plain form: each chosen one is sent under the name. */
export function ToggleField({
  label,
  name,
  options,
  initial = [],
}: {
  label: string;
  name: string;
  options: readonly (readonly [string, string])[];
  initial?: string[] | null;
}) {
  const [value, setValue] = useState<string[]>(initial ?? []);
  return (
    <>
      <Toggles
        label={label}
        options={options}
        value={value}
        onChange={setValue}
      />
      {value.map((v) => (
        <input key={v} type="hidden" name={name} value={v} />
      ))}
    </>
  );
}
