"use client";
// House controls (PLAN-V2 D1): typed dates and times, a keyboard dropdown and toggle chips,
// in place of the browser's own select, date and time boxes.
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { CaretDown } from "@phosphor-icons/react";
import { addDays, clockLabel, dayLabel, parseClock, parseDay, parseWhen, weekday } from "../lib/stages";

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
  onTime,
  min,
}: {
  label: string;
  value: string;
  onChange: (day: string) => void;
  today: string;
  required?: boolean;
  picks?: boolean;
  onTime?: (time: string) => void;
  min?: string;
}) {
  const id = useId();
  const [text, setText] = useState(value ? dayLabel(value) : "");
  const [seen, setSeen] = useState(value);
  const read = (t: string) => (onTime ? parseWhen(t, today) : null)?.day ?? parseDay(t, today);
  // A quick pick or the parent changed the day: show it, unless the typed text already says it.
  if (value !== seen) {
    setSeen(value);
    if (read(text) !== value) setText(value ? dayLabel(value) : "");
  }
  const parsed = read(text);
  const early = !!(parsed && min && parsed < min);
  const bad = (text.trim() !== "" && !parsed) || early;
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    box.current?.setCustomValidity(
      early ? "Choose " + dayLabel(min!) + " or later." : bad ? "Type a day like thu, +3 or 9 jan." : "",
    );
  }, [bad, early, min]);
  return (
    <div className="dayField">
      <label htmlFor={id}>{label}</label>
      <div className="dayInput">
        <input
          ref={box}
          id={id}
          value={text}
          required={required}
          autoComplete="off"
          placeholder={onTime ? "thu, +3, mon 9pm" : "thu, +3 or 9 jan"}
          aria-invalid={bad}
          onChange={(e) => {
            setText(e.target.value);
            const w = onTime ? parseWhen(e.target.value, today) : null;
            const d = w?.day ?? parseDay(e.target.value, today);
            if (d) {
              setSeen(d);
              onChange(d);
            }
            if (w?.time) onTime?.(w.time);
          }}
          onBlur={() => value && !bad && setText(dayLabel(value))}
        />
        {parsed && text.trim().toLowerCase() !== dayLabel(parsed).toLowerCase() && (
          <small className="echo">{dayLabel(parsed)}</small>
        )}
      </div>
      {picks && (
        <div className="dayPicks">
          {[
            ["Tomorrow", weekday(addDays(today, 1))],
            ["+3", weekday(addDays(today, 3))],
            ["Next week", weekday(addDays(today, 7))],
          ].map(([l, d]) => (
            <button
              type="button"
              key={l}
              aria-pressed={value === d}
              onClick={() => {
                setSeen(d);
                onChange(d);
                setText(dayLabel(d));
              }}
            >
              {l}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A time box that reads "2pm", "9:30", "21:30". Empty means no set time. */
export function TimeField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: string;
  onChange: (clock: string) => void;
  hint?: string;
}) {
  const id = useId();
  const [text, setText] = useState(clockLabel(value));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (parseClock(text) !== value) setText(clockLabel(value));
  }
  const bad = text.trim() !== "" && !parseClock(text);
  const box = useRef<HTMLInputElement>(null);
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
  const [place, setPlace] = useState<{ top: number; left: number; minWidth: number } | null>(null);
  const current = options.find((o) => o[0] === value);
  useLayoutEffect(() => {
    if (!open) return;
    list.current?.focus({ preventScroll: true });
    const shut = () => setOpen(false);
    addEventListener("resize", shut);
    addEventListener("scroll", shut, true);
    return () => {
      removeEventListener("resize", shut);
      removeEventListener("scroll", shut, true);
    };
  }, [open]);
  useEffect(() => {
    if (open) list.current?.querySelector(".active")?.scrollIntoView({ block: "nearest" });
  }, [open, active]);
  function show() {
    // The list floats above the page so a card's rounded edge cannot clip it.
    const r = btn.current!.getBoundingClientRect();
    const tall = Math.min(260, options.length * 30 + 10);
    const below = r.bottom + 4 + tall < innerHeight;
    setPlace({ top: below ? r.bottom + 4 : Math.max(8, r.top - 4 - tall), left: r.left, minWidth: r.width });
    setActive(Math.max(0, options.findIndex((o) => o[0] === value)));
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
          style={place ? { position: "fixed", ...place } : { visibility: "hidden" }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget) && e.relatedTarget !== btn.current) setOpen(false);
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
            else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
              e.preventDefault();
              const k = e.key.toLowerCase();
              const order = [...options.keys()].map((n) => (active + 1 + n) % options.length);
              const hit = order.find((n) => options[n][1].toLowerCase().startsWith(k));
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
              onClick={() => pick(i)}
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
          onClick={() => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k])}
        >
          {l}
        </button>
      ))}
    </fieldset>
  );
}
