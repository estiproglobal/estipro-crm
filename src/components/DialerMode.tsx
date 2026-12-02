"use client";
// Dialer mode (decisions 52 to 54, PRODUCT-SPEC section 4): a scratchpad for predictive-dialer
// calls. Capture a name and number in seconds, sort the list later, and turn a capture into a
// company with one click when the person agrees to samples.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CopySimple, PencilSimple, Plus, UserPlus, Warning, X } from "@phosphor-icons/react";
import { Modal } from "./Command";
import { Prospect } from "./CompanyForms";
import { callableNow, shiftDay } from "../lib/time";
import { dayLabel } from "../lib/stages";
import { clockText, shiftCall } from "../lib/shift";
import { dateLabel, message, phoneLabel, type CompanyCall, type Directory } from "../lib/companies";
import {
  ageLabel,
  capturedLabel,
  dropReasons,
  shiftAge,
  splitName,
  zoneFromPhone,
  type DialerLead,
  type DialerList,
  type DialerMatches,
} from "../lib/dialer";
import type { Profile } from "../lib/workspace";

type Fields = { name: string; company: string; phone: string; email: string; note: string };
const empty: Fields = { name: "", company: "", phone: "", email: "", note: "" };
const views = [
  ["open", "To sort"],
  ["converted", "Converted"],
  ["dropped", "Dropped"],
  ["all", "All"],
] as const;
type View = (typeof views)[number][0];

export function DialerMode({
  profile,
  call,
  route,
}: {
  profile: Profile;
  call: CompanyCall;
  route: string;
}) {
  const [list, setList] = useState<DialerList | null>(null),
    [fault, setFault] = useState(""),
    [view, setView] = useState<View>("open"),
    [f, setF] = useState<Fields>(empty),
    [error, setError] = useState(""),
    [matches, setMatches] = useState<DialerMatches>({}),
    [sel, setSel] = useState(route),
    [toast, setToast] = useState<{ text: string; undo?: string; open?: string; left: number } | null>(null),
    [editing, setEditing] = useState<DialerLead | null>(null),
    [dropping, setDropping] = useState<DialerLead | null>(null),
    [converting, setConverting] = useState<DialerLead | null>(null),
    [meta, setMeta] = useState<Directory | null>(null),
    [now, setNow] = useState(() => new Date());
  const first = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => {
    try {
      const l = await shiftCall<DialerList>(call, "dialer-list", {});
      setList((old) => ({
        ...l,
        // Keep a capture that is still saving at the top until the database has it.
        rows: [...(old?.rows.filter((r) => r.saving) ?? []), ...l.rows],
      }));
      setFault("");
    } catch (e) {
      setFault(message(e));
    }
  }, [call]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    window.addEventListener("crm-live", load);
    const clock = setInterval(() => setNow(new Date()), 30000);
    first.current?.focus();
    return () => {
      clearTimeout(t);
      clearInterval(clock);
      window.removeEventListener("crm-live", load);
    };
  }, [load]);
  // Match warnings while typing: they never block a capture.
  const probe = JSON.stringify({ phone: f.phone, email: f.email, company: f.company });
  useEffect(() => {
    const q = JSON.parse(probe) as Partial<Fields>;
    if ((q.phone ?? "").replace(/\D/g, "").length < 7 && !(q.email ?? "").includes("@") && (q.company ?? "").trim().length < 3) {
      const t = setTimeout(() => setMatches({}), 0);
      return () => clearTimeout(t);
    }
    const stop = new AbortController();
    const t = setTimeout(async () => {
      const m = await call("dialer-matches", q, stop.signal);
      if (!stop.signal.aborted && m && typeof m === "object" && !("failure" in m)) setMatches(m as DialerMatches);
    }, 250);
    return () => {
      stop.abort();
      clearTimeout(t);
    };
  }, [probe, call]);
  // The Undo toast counts down for 8 seconds.
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(
      () => setToast((x) => (x && x.left > 1 ? { ...x, left: x.left - 1 } : null)),
      1000,
    );
    return () => clearTimeout(t);
  }, [toast]);
  const rows = useMemo(
    () => (list?.rows ?? []).filter((r) => view === "all" || r.status === view),
    [list, view],
  );
  const counts = useMemo(() => {
    const all = list?.rows ?? [];
    return {
      open: all.filter((r) => r.status === "open").length,
      converted: all.filter((r) => r.status === "converted").length,
      dropped: all.filter((r) => r.status === "dropped").length,
      all: all.length,
    } as Record<View, number>;
  }, [list]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!f.phone.replace(/\D/g, "") && !f.email.trim()) {
      setError("Type a phone number or an email. Everything else can wait.");
      return;
    }
    const typed = f,
      temp = "saving-" + Date.now();
    const at = new Date().toISOString();
    // The row shows at once and confirms in the background.
    setList((l) => ({
      days: l?.days ?? 2,
      shift: l?.shift ?? shiftDay(new Date()),
      rows: [
        {
          id: temp,
          owner_id: profile.id,
          owner: profile.full_name,
          contact_name: typed.name.trim() || null,
          company_name: typed.company.trim() || null,
          phone: typed.phone.trim() || null,
          phone_digits: null,
          email: typed.email.trim().toLowerCase() || null,
          note: typed.note.trim() || null,
          captured_at: at,
          shift: shiftDay(new Date()),
          status: "open",
          company_id: null,
          company_ref: null,
          converted_name: null,
          converted_at: null,
          dropped_at: null,
          drop_reason: null,
          saving: true,
        },
        ...(l?.rows ?? []),
      ],
    }));
    setF(empty);
    setMatches({});
    first.current?.focus();
    try {
      const saved = await shiftCall<DialerLead>(call, "dialer-capture", typed);
      setList((l) =>
        l
          ? {
              ...l,
              rows: l.rows.map((r) =>
                r.id === temp ? { ...r, ...saved, shift: shiftDay(new Date(saved.captured_at)), saving: false } : r,
              ),
            }
          : l,
      );
      setToast({
        text: "Saved. " + [typed.name.trim(), phoneLabel(typed.phone) || typed.email.trim()].filter(Boolean).join(", "),
        undo: saved.id,
        left: 8,
      });
      window.dispatchEvent(new Event("crm-live"));
    } catch (err) {
      // Roll back: the row goes, and what was typed comes back.
      setList((l) => (l ? { ...l, rows: l.rows.filter((r) => r.id !== temp) } : l));
      setF(typed);
      setError(message(err));
    }
  }
  async function undo(id: string) {
    setToast(null);
    try {
      await shiftCall(call, "dialer-undo", { id });
      setList((l) => (l ? { ...l, rows: l.rows.filter((r) => r.id !== id) } : l));
      window.dispatchEvent(new Event("crm-live"));
    } catch (e) {
      setToast({ text: message(e), left: 8 });
    }
  }
  async function reopen(r: DialerLead) {
    try {
      await shiftCall(call, "dialer-update", { id: r.id, action: "reopen" });
      await load();
      window.dispatchEvent(new Event("crm-live"));
    } catch (e) {
      setToast({ text: message(e), left: 8 });
    }
  }
  async function startConvert(r: DialerLead) {
    if (r.status !== "open" || r.saving) return;
    if (!meta) {
      try {
        setMeta(await shiftCall<Directory>(call, "directory-meta", {}));
      } catch (e) {
        setToast({ text: message(e), left: 8 });
        return;
      }
    }
    setConverting(r);
  }
  // J and K move, Enter creates the prospect, E edits, Shift D drops, C goes back to the capture bar.
  const visible = rows.filter((r) => !r.saving);
  const latest = useRef({ visible, sel, startConvert });
  useEffect(() => {
    latest.current = { visible, sel, startConvert };
  });
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
      if (t.closest("input,textarea,select,[contenteditable=true]")) return;
      const { visible: list, sel: current, startConvert: convert } = latest.current;
      const k = e.key.toLowerCase();
      const at = list.findIndex((r) => r.id === current);
      const row = list[Math.max(0, at)];
      if (k === "j" || k === "k") {
        e.preventDefault();
        const next = list[Math.max(0, Math.min(list.length - 1, at + (k === "j" ? 1 : -1)))];
        if (next) {
          setSel(next.id);
          document.getElementById("capture-" + next.id)?.focus();
        }
      } else if (k === "c") {
        e.preventDefault();
        first.current?.focus();
      } else if (row && at >= 0 && k === "enter" && !t.closest("button,a")) {
        e.preventDefault();
        void convert(row);
      } else if (row && at >= 0 && k === "e" && row.status === "open") {
        e.preventDefault();
        setEditing(row);
      } else if (row && at >= 0 && k === "d" && e.shiftKey && row.status === "open") {
        e.preventDefault();
        setDropping(row);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  // A search hit opens Dialer mode on that capture.
  useEffect(() => {
    if (!route || !list) return;
    const r = list.rows.find((x) => x.id === route);
    const t = setTimeout(() => {
      if (r && r.status !== "open") setView("all");
      setSel(route);
      document.getElementById("capture-" + route)?.focus();
    }, 0);
    return () => clearTimeout(t);
  }, [route, list]);
  const today = shiftDay(now);
  const groups: [string, DialerLead[]][] = [];
  for (const r of rows) {
    const g = groups.find(([d]) => d === r.shift);
    if (g) g[1].push(r);
    else groups.push([r.shift, [r]]);
  }
  const old = (r: DialerLead) => r.status === "open" && shiftAge(r.captured_at, now) >= (list?.days ?? 2);
  return (
    <div className="dialerPage">
      <form className="capCard" onSubmit={save} onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          setF(empty);
          setError("");
          setMatches({});
          first.current?.focus();
        }
      }} aria-label="New capture">
        <div className="capHead">
          <h2>New capture</h2>
          <span>Saves as {capturedLabel(now)}</span>
        </div>
        <div className="capRow">
          {(
            [
              ["name", "Name", "As heard", "off"],
              ["company", "Company", "", "off"],
              ["phone", "Phone", "Any format", "off"],
              ["email", "Email", "name@company.com", "off"],
            ] as const
          ).map(([k, label, hint]) => (
            <label key={k} className={"capField cap-" + k}>
              <span>{label}</span>
              <input
                ref={k === "name" ? first : undefined}
                aria-label={label}
                value={f[k]}
                placeholder={hint}
                inputMode={k === "phone" ? "tel" : k === "email" ? "email" : undefined}
                autoComplete="off"
                maxLength={k === "email" ? 254 : 160}
                onChange={(e) => setF({ ...f, [k]: e.target.value })}
              />
            </label>
          ))}
          <label className="capField cap-note">
            <span>
              Note <em>optional</em>
            </span>
            <input
              aria-label="Note"
              value={f.note}
              maxLength={200}
              autoComplete="off"
              placeholder="wants drywall samples, call back after 3"
              onChange={(e) => setF({ ...f, note: e.target.value })}
            />
            {f.note.length > 150 && <small className="capCount">{f.note.length} / 200</small>}
          </label>
          <button className="primaryBtn capSave" aria-label="Save capture">
            <Plus size={15} weight="bold" aria-hidden />
            <span>Save</span> <kbd>Enter</kbd>
          </button>
        </div>
        {(!!matches.crm?.length || !!matches.captures?.length) && (
          <div className="capMatch" role="status">
            {matches.crm?.map((m) => (
              <div key={m.id}>
                <Warning size={15} aria-hidden />
                <span>
                  Already in the CRM: <b>{m.name}</b> <code>{m.ref}</code>,{" "}
                  {m.mine ? "yours" : "owned by " + m.owner}
                  {m.due ? ", next step " + dateLabel(m.due) : ""}.{" "}
                  <a href={"#companies/" + m.id}>Open</a>
                </span>
              </div>
            ))}
            {matches.captures?.map((c, i) => (
              <div key={i}>
                <Warning size={15} aria-hidden />
                <span>
                  {c.mine ? "You captured this" : "Captured by " + c.who}{" "}
                  {shiftDay(new Date(c.at)) === today ? "today" : dayLabel(shiftDay(new Date(c.at)))} at{" "}
                  {clockText(c.at, "Asia/Karachi")}.
                </span>
              </div>
            ))}
          </div>
        )}
        {error && (
          <p className="capError" role="alert">
            {error}
          </p>
        )}
        <div className="capFoot">
          <span>Phone or email is needed. Everything else can wait.</span>
          <span className="capKeys">
            <span>
              <kbd>Tab</kbd> next field
            </span>
            <span>
              <kbd>Enter</kbd> save
            </span>
            <span>
              <kbd>Esc</kbd> clear
            </span>
          </span>
        </div>
      </form>

      <div className="dlHead">
        <h2>Your dialer leads</h2>
        <div className="dlTabs" role="tablist" aria-label="Dialer leads">
          {views.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)}>
              {label} <b>{counts[k]}</b>
            </button>
          ))}
        </div>
        <span className="dlNote">Red after {list?.days ?? 2} shift days</span>
      </div>
      {fault && (
        <p role="alert" className="inlineState">
          {fault} <button onClick={() => void load()}>Try again</button>
        </p>
      )}
      {!list && !fault && <p className="loadingLine">Loading your dialer leads...</p>}
      {list && !rows.length && (
        <p className="dlEmpty">
          {view === "open"
            ? "Nothing to sort. Captures from your dialer calls show here."
            : "No captures here."}
        </p>
      )}
      {groups.map(([day, items]) => (
        <section key={day} className="dlDay" aria-label={day === today ? "Today" : dayLabel(day)}>
          <h3>
            {day === today ? (
              <>
                <b>Today</b> {dayLabel(day)}
              </>
            ) : (
              <b>{dateLabel(day)}</b>
            )}{" "}
            <small>{items.length}</small>
          </h3>
          {items.map((r) => {
            const zone = zoneFromPhone(r.phone);
            const age = shiftAge(r.captured_at, now);
            return (
              <div
                key={r.id}
                id={"capture-" + r.id}
                tabIndex={0}
                className={"dlRow" + (sel === r.id ? " picked" : "") + (r.saving ? " saving" : "")}
                onFocus={() => setSel(r.id)}
              >
                <span className="dlTime">{clockText(r.captured_at, "Asia/Karachi")}</span>
                <div className="dlWho">
                  <b className={r.contact_name ? "" : "quiet"}>{r.contact_name ?? "No name"}</b>
                  <span className={r.company_name ? "" : "quiet"}>{r.company_name ?? "No company"}</span>
                </div>
                <div className="dlContact">
                  {r.phone ? (
                    <span>
                      <a href={"tel:" + r.phone}>{phoneLabel(r.phone)}</a>
                      <Copy text={r.phone} label="phone" />
                    </span>
                  ) : (
                    <span className="quiet noPhone">No phone</span>
                  )}
                  {r.email ? (
                    <span className={"dlEmail" + (r.phone ? "" : " only")}>
                      <span>{r.email}</span>
                      <Copy text={r.email} label="email" />
                    </span>
                  ) : (
                    <span className="quiet dlEmail">No email</span>
                  )}
                </div>
                <span className="dlNoteText" title={r.note ?? ""}>
                  {r.status === "dropped" ? (
                    <span className="quiet">Dropped: {r.drop_reason}</span>
                  ) : (
                    r.note
                  )}
                </span>
                <div className="dlZone">
                  {zone ? (
                    <>
                      <b>{clockText(now, zone, true)}</b>
                      <span>{callableNow(now, zone) ? "Open now" : "Closed now"}</span>
                    </>
                  ) : (
                    <>
                      <b className="quiet">Zone unknown</b>
                      <span>{r.phone ? "Not a US number" : "No phone"}</span>
                    </>
                  )}
                </div>
                <span className={"dlAge" + (old(r) ? " old" : "")}>{r.saving ? "Saving" : ageLabel(age)}</span>
                <div className="dlActs">
                  {r.status === "open" ? (
                    <>
                      <button
                        className={sel === r.id ? "primaryBtn" : ""}
                        disabled={r.saving}
                        onClick={() => void startConvert(r)}
                        aria-label={"Create prospect from " + (r.contact_name ?? r.phone ?? r.email)}
                      >
                        <UserPlus size={15} aria-hidden />
                        <span className="dlLabel">Create prospect</span>
                        {sel === r.id && <kbd>Enter</kbd>}
                      </button>
                      <button className="iconBtn" disabled={r.saving} aria-label="Edit (E)" title="Edit (E)" onClick={() => setEditing(r)}>
                        <PencilSimple size={15} aria-hidden />
                      </button>
                      <button className="iconBtn" disabled={r.saving} aria-label="Drop (Shift D)" title="Drop (Shift D)" onClick={() => setDropping(r)}>
                        <X size={15} aria-hidden />
                      </button>
                    </>
                  ) : r.status === "converted" ? (
                    <a className="dlConverted" href={"#companies/" + r.company_id}>
                      Converted: {r.company_ref}
                    </a>
                  ) : (
                    <button onClick={() => void reopen(r)}>Reopen</button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      ))}
      <p className="dlKeys">
        <span>
          <kbd>J</kbd> <kbd>K</kbd> move
        </span>
        <span>
          <kbd>Enter</kbd> create prospect
        </span>
        <span>
          <kbd>E</kbd> edit
        </span>
        <span>
          <kbd>Shift D</kbd> drop
        </span>
        <span>
          <kbd>C</kbd> back to the capture bar
        </span>
      </p>
      {toast && (
        <div className="dlToast" role="status">
          <span>{toast.text}</span>
          {toast.undo && (
            <button onClick={() => void undo(toast.undo!)}>Undo</button>
          )}
          {toast.open && <a href={"#companies/" + toast.open}>Open</a>}
          <small>{toast.left} s</small>
        </div>
      )}
      {editing && (
        <EditCapture
          lead={editing}
          call={call}
          close={() => setEditing(null)}
          done={async () => {
            setEditing(null);
            await load();
          }}
        />
      )}
      {dropping && (
        <DropCapture
          lead={dropping}
          call={call}
          close={() => setDropping(null)}
          done={async () => {
            setDropping(null);
            await load();
            window.dispatchEvent(new Event("crm-live"));
          }}
        />
      )}
      {converting && meta && (
        <Prospect
          dir={meta}
          call={call}
          profile={profile}
          refresh={() => {}}
          close={() => setConverting(null)}
          start={{
            name: converting.company_name ?? "",
            ...splitName(converting.contact_name),
            phone: converting.phone ?? "",
            email: converting.email ?? "",
            zone: zoneFromPhone(converting.phone),
            source: "Cold call, predictive dialer",
            note: converting.note ?? "",
            captured: capturedLabel(converting.captured_at),
          }}
          submit={async (p) => {
            const id = await shiftCall<string>(call, "dialer-convert", { lead: converting.id, p });
            setConverting(null);
            await load();
            setToast({ text: "Converted. The capture note is on the new company's timeline.", open: id, left: 8 });
            window.dispatchEvent(new Event("crm-live"));
          }}
        />
      )}
    </div>
  );
}

function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="miniBtn"
      aria-label={"Copy " + label}
      title={done ? "Copied" : "Copy"}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          setDone(false);
        }
      }}
    >
      <CopySimple size={13} aria-hidden />
    </button>
  );
}

function EditCapture({
  lead,
  call,
  close,
  done,
}: {
  lead: DialerLead;
  call: CompanyCall;
  close: () => void;
  done: () => Promise<void>;
}) {
  const [f, setF] = useState<Fields>({
    name: lead.contact_name ?? "",
    company: lead.company_name ?? "",
    phone: lead.phone ?? "",
    email: lead.email ?? "",
    note: lead.note ?? "",
  });
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Modal title="Edit capture" close={close}>
      <form
        className="coForm editForm"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          try {
            await shiftCall(call, "dialer-update", { id: lead.id, action: "edit", ...f });
            await done();
          } catch (err) {
            setError(message(err));
            setBusy(false);
          }
        }}
      >
        {(
          [
            ["name", "Name"],
            ["company", "Company"],
            ["phone", "Phone"],
            ["email", "Email"],
            ["note", "Note"],
          ] as const
        ).map(([k, label], i) => (
          <label key={k}>
            {label}
            <input
              autoFocus={i === 0}
              aria-label={label}
              value={f[k]}
              maxLength={k === "note" ? 200 : 254}
              onChange={(e) => setF({ ...f, [k]: e.target.value })}
            />
          </label>
        ))}
        {error && <p role="alert">{error}</p>}
        <div className="coActions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primaryBtn" disabled={busy}>
            Save changes
          </button>
        </div>
      </form>
    </Modal>
  );
}

function DropCapture({
  lead,
  call,
  close,
  done,
}: {
  lead: DialerLead;
  call: CompanyCall;
  close: () => void;
  done: () => Promise<void>;
}) {
  const [reason, setReason] = useState(""),
    [note, setNote] = useState(""),
    [company, setCompany] = useState(""),
    [found, setFound] = useState<DialerMatches["crm"]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (reason !== "Already in the CRM") return;
    let live = true;
    shiftCall<DialerMatches>(call, "dialer-matches", {
      id: lead.id,
      phone: lead.phone,
      email: lead.email,
      company: lead.company_name,
    })
      .then((m) => {
        if (!live) return;
        setFound(m.crm ?? []);
        if (m.crm?.length === 1) setCompany(m.crm[0].id);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [reason, call, lead]);
  return (
    <Modal title="Drop capture" close={close}>
      <form
        className="stageForm"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          if (!reason) return setError("Pick a reason.");
          if (reason === "Other" && !note.trim()) return setError("Say why in the note.");
          setBusy(true);
          try {
            await shiftCall(call, "dialer-update", {
              id: lead.id,
              action: "drop",
              reason,
              note,
              company_id: company,
            });
            await done();
          } catch (err) {
            setError(message(err));
            setBusy(false);
          }
        }}
      >
        <p>
          {lead.contact_name ?? "No name"}
          {lead.phone ? ", " + phoneLabel(lead.phone) : lead.email ? ", " + lead.email : ""}. Dropped captures stay
          searchable and can be reopened.
        </p>
        <fieldset className="choice">
          <legend>Reason</legend>
          {dropReasons.map((r) => (
            <button type="button" key={r} aria-pressed={reason === r} onClick={() => setReason(r)}>
              {r}
            </button>
          ))}
        </fieldset>
        {reason === "Already in the CRM" && (
          <fieldset className="choice">
            <legend>Which company?</legend>
            {found?.length ? (
              found.map((m) => (
                <button type="button" key={m.id} aria-pressed={company === m.id} onClick={() => setCompany(m.id)}>
                  {m.name} {m.ref}
                </button>
              ))
            ) : (
              <span className="quiet">No match found by phone, email or name. You can still drop it.</span>
            )}
          </fieldset>
        )}
        {reason === "Other" && (
          <label>
            Note (required)
            <input autoFocus value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="coActions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primaryBtn" disabled={busy}>
            Drop
          </button>
        </div>
      </form>
    </Modal>
  );
}
