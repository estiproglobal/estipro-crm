"use client";
import { useEffect, useState } from "react";
import { WorkLog } from "./WorkLog";
import { mergeText, recordFields } from "../lib/logging";
import { dateLabel, message, phoneLabel, words, type CompanyCall } from "../lib/companies";
import type { Profile } from "../lib/workspace";
import { clockText, focusable, shiftCall, type Item, type QueueRow } from "../lib/shift";
export function ShiftWork({
  id,
  profile,
  call,
  mode,
  finish,
  exit,
}: {
  id: string;
  profile: Profile;
  call: CompanyCall;
  mode: "snooze" | "log";
  finish: (msg: string) => Promise<void>;
  exit: () => void;
}) {
  const [item, setItem] = useState<Item | null>(null),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    shiftCall<Item | null>(call, "shift-item", { task: id })
      .then((v) => {
        if (alive) {
          setItem(v);
          setError(v ? "" : "This follow-up is no longer available.");
        }
      })
      .catch((e) => {
        if (alive) setError(message(e));
      });
    return () => {
      alive = false;
    };
  }, [call, id, retry]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        exit();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [exit]);
  if (error)
    return (
      <div role="alert" className="inlineState">
        {error}{" "}
        <button onClick={() => setRetry((n) => n + 1)}>Try again</button>
        <button onClick={exit}>Back to Today</button>
      </div>
    );
  if (!item) return <p role="status">Opening follow-up...</p>;
  const t = item.detail.tasks.find((t) => t.id === id);
  if (!t)
    return (
      <div>
        This follow-up has changed.{" "}
        <button onClick={exit}>Back to Today</button>
      </div>
    );
  const c = item.company,
    touches = item.detail.history
      .filter(
        (e) =>
          !["redline", "system", "stage_change", "payment"].includes(e.kind),
      )
      .slice(0, 3);
  return (
    <div className="focusRecord">
      <div className="coHeading">
        <div>
          <h2>{c.name}</h2>
          <div className="coSubtitle">
            <code>{c.ref}</code>
            {[c.city, c.state].filter(Boolean).join(", ")}{" "}
            <span>{words(c.display_stage)}</span>
          </div>
        </div>
        <a className="linkButton" href={"#companies/" + c.id}>
          Open company
        </a>
      </div>
      <div className="focusReason">
        <small>
          {words(t.channel)} / {t.deal_id ? t.name : "Company follow-up"}
        </small>
        <strong>{t.purpose}</strong>
        <span>{clockText(new Date(), c.timezone, true)} local</span>
      </div>
      <div className="focusGrid">
        <div>
          <h3>People</h3>
          {item.detail.people.map((p) => (
            <div className="focusPerson" key={p.id}>
              <b>
                {p.first_name} {p.last_name}
              </b>
              <small>
                {p.title ||
                  (!p.is_decision_maker ? "Contact" : "Decision maker")}
              </small>
              {[
                ["tel:", p.phone],
                ["mailto:", p.email],
              ].map(
                ([prefix, v]) =>
                  v && (
                    <div key={prefix} className="contactLine">
                      <a href={prefix + v}>{prefix === "tel:" ? phoneLabel(v) : v}</a>
                      <Copy text={v} />
                    </div>
                  ),
              )}
            </div>
          ))}
          <h3>Discovery</h3>
          {Object.entries(c.discovery ?? {})
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div className="focusFact" key={k}>
                <small>{words(k)}</small>
                <span>{String(v)}</span>
              </div>
            ))}
          {!Object.values(c.discovery ?? {}).some(Boolean) && (
            <p>No discovery notes yet.</p>
          )}
        </div>
        <div>
          <WorkLog
            key={t.id + t.revision}
            task={t}
            detail={item.detail}
            dir={{ samples: item.samples }}
            c={c}
            profile={profile}
            call={async (a, p) => shiftCall(call, a, p)}
            choose={() => {}}
            saved={finish}
            reload={() => setRetry((n) => n + 1)}
            shiftMode={mode}
          />
          <h3>Last three touches</h3>
          {touches.map((e) => (
            <div className="focusTouch" key={e.id}>
              <small>
                {dateLabel(e.day)} / {e.author ?? words(e.source)}
              </small>
              <b>{e.title}</b>
              {e.body && <p>{e.body}</p>}
            </div>
          ))}
          {!touches.length && <p>No touches logged yet.</p>}
        </div>
        <div>
          <h3>Open deals</h3>
          {item.detail.deals
            .filter((d) => ["price_sent", "plans_received"].includes(d.stage))
            .map((d) => (
              <div className="dealSlab" key={d.ref}>
                <small>{d.ref}</small>
                <b>{d.name}</b>
                <small>{words(d.stage)}</small>
              </div>
            ))}
          {!c.open_deals &&
            !item.detail.deals.some((d) =>
              ["price_sent", "plans_received"].includes(d.stage),
            ) && <p>No open deals.</p>}
          {/* No heading or empty line when the stage has no script; stage scripts come with the
              Release 2 templates editor (decision 89, QA item 51). */}
          {item.script && (
            <>
              <h3>Call script</h3>
              <p>{mergeText(item.script, recordFields(c, item.detail.people[0], t, profile))}</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
function Copy({ text }: { text: string }) {
  const [label, setLabel] = useState("Copy");
  return (
    <button
      aria-label={"Copy " + text}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setLabel("Copied");
        } catch {
          setLabel("Select to copy");
        }
      }}
    >
      {label}
    </button>
  );
}
/** Follow-up mode (decision 67): Today's ready follow-ups one at a time, log, save, next. */
export function FocusSession({
  rows,
  profile,
  call,
  refresh,
  exit,
}: {
  rows: QueueRow[];
  profile: Profile;
  call: CompanyCall;
  refresh: () => Promise<void>;
  exit: () => void;
}) {
  const [session] = useState(() => ({
      ids: rows
        .filter((r) => r.status === "open" && !r.is_triage)
        .map((r) => r.id),
      start: Date.now(),
    })),
    [handled, setHandled] = useState<string[]>([]),
    [selected, setSelected] = useState(
      () => rows.find((r) => focusable(r, new Date()))?.id,
    ),
    [elapsed, setElapsed] = useState(0),
    [notice, setNotice] = useState("");
  useEffect(() => {
    const timer = setInterval(
      () => setElapsed(Math.floor((Date.now() - session.start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [session.start]);
  const remaining = session.ids
    .filter((id) => !handled.includes(id))
    .map((id) => rows.find((r) => r.id === id))
    .filter((r): r is QueueRow => !!r && r.status === "open");
  const current = remaining.find((r) => r.id === selected),
    skipped = remaining.filter((r) => !focusable(r, new Date()));
  return (
    <div>
      <div className="focusToolbar">
        <b>Follow-up mode</b>
        <span>
          {handled.length} of {session.ids.length} completed
        </span>
        <code>
          {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
        </code>
        <button onClick={exit}>
          Exit follow-up mode <kbd>Esc</kbd>
        </button>
      </div>
      {notice && (
        <p role="status" className="shiftNotice">
          {notice}
        </p>
      )}
      {skipped.length > 0 && (
        <p className="shiftNotice">
          {skipped.length}{" "}
          {skipped.length === 1 ? "follow-up skipped" : "follow-ups skipped"}{" "}
          until the calling window or scheduled time.
        </p>
      )}
      {current ? (
        <ShiftWork
          key={current.id}
          id={current.id}
          profile={profile}
          call={call}
          mode="log"
          exit={exit}
          finish={async (msg) => {
            setSelected(
              remaining.find(
                (r) => r.id !== current.id && focusable(r, new Date()),
              )?.id,
            );
            setHandled((old) => [...old, current.id]);
            setNotice(msg);
            await refresh();
          }}
        />
      ) : (
        <div className="coEmpty">
          <h3>
            {handled.length
              ? "Follow-up session complete"
              : "No callable follow-ups"}
          </h3>
          <p>
            {handled.length
              ? "Your changes are saved."
              : "The current filters and calling windows have no work ready now."}
          </p>
          <button onClick={exit}>Return to Today</button>
        </div>
      )}
    </div>
  );
}
