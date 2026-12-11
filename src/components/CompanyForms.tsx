"use client";
import { PickField, ToggleField } from "./Controls";
import { useEffect, useRef, useState } from "react";
import { Modal } from "./Command";
import {
  dateLabel,
  message,
  nextDate,
  splitList,
  stateList,
  types,
  words,
  zoneFor,
  zonelist,
  type CompanyCall,
  type Directory,
  type Match,
  type Payload,
} from "../lib/companies";
import type { Profile } from "../lib/workspace";
export function Field({
  label,
  name,
  initial = "",
  required = false,
  type = "text",
  items,
  list,
}: {
  label: string;
  name: string;
  initial?: string | null;
  required?: boolean;
  type?: string;
  items?: string[];
  list?: string;
}) {
  return (
    <label>
      {label}
      {items ? (
        <PickField
          label={label}
          name={name}
          required={required}
          initial={initial}
          options={[
            ...(required ? [] : [["", "Select"] as const]),
            ...items.map((i) => [i, words(i)] as const),
          ]}
        />
      ) : (
        <input
          aria-label={label}
          name={name}
          type={type}
          defaultValue={initial ?? ""}
          list={list}
          required={required}
        />
      )}
    </label>
  );
}
export function Campaigns({ values = [] }: { values?: string[] }) {
  return (
    <fieldset className="checkStrip">
      <legend>Campaigns</legend>
      {["estimating", "design"].map((x) => (
        <label key={x}>
          <input
            type="checkbox"
            name="campaigns"
            value={x}
            defaultChecked={values.includes(x)}
          />
          {words(x)}
        </label>
      ))}
    </fieldset>
  );
}
export function formValues(form: HTMLFormElement) {
  const fd = new FormData(form);
  const v = Object.fromEntries([...fd].map(([k, v]) => [k, String(v).trim()]));
  return {
    ...v,
    trades: splitList(v.trades ?? ""),
    samples: fd.getAll("samples"),
    campaigns: fd.getAll("campaigns"),
  };
}
/** What a Dialer mode capture fills in (PLAN-6D section 1.2). */
export type ProspectStart = {
  name?: string;
  first?: string;
  last?: string;
  email?: string;
  phone?: string;
  zone?: string;
  source?: string;
  note?: string;
  captured?: string;
};
export function Prospect({
  dir,
  call,
  profile,
  refresh,
  close,
  start,
  submit,
}: {
  dir: Directory;
  call: CompanyCall;
  profile: Profile;
  refresh: () => void;
  close: () => void;
  start?: ProspectStart;
  /** Saves in place of a plain create, as Dialer mode's convert does. */
  submit?: (p: Payload) => Promise<void>;
}) {
  const [identity, setIdentity] = useState({
      name: start?.name ?? "",
      email: start?.email ?? "",
      phone: start?.phone ?? "",
    }),
    [state, setState] = useState(""),
    [zone, setZone] = useState(start?.zone ?? ""),
    [date, setDate] = useState(""),
    [sent, setSent] = useState(true);
  const [matches, setMatches] = useState<Match[]>([]),
    [checked, setChecked] = useState(""),
    [fault, setFault] = useState(""),
    [checkFault, setCheckFault] = useState(""),
    [retry, setRetry] = useState(0),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const targetZone = zone || zoneFor(state, identity.phone),
    fingerprint = JSON.stringify(identity),
    first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, []);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const found = (await call(
          "matches",
          JSON.parse(fingerprint),
        )) as Match[];
        if (active) {
          setMatches(found);
          setChecked(fingerprint);
          setCheckFault("");
        }
      } catch (e) {
        if (active) setCheckFault(message(e));
      }
    }, 160);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [fingerprint, call, retry]);
  const visible = checked === fingerprint ? matches : [],
    blocked = visible.some((m) => m.blocking);
  async function matchAction(action: string, id: string) {
    setBusy(true);
    try {
      await call(action, { company: id });
      if (action === "claim") {
        refresh();
        location.hash = "companies/" + id;
      } else setNotice("Ownership request sent to management.");
    } catch (e) {
      setFault(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="New prospect" close={close}>
      <form
        className="prospectForm coForm"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || blocked || checked !== fingerprint) return;
          if (!identity.email.trim() && !identity.phone.trim()) {
            setFault("Enter an email address or a phone number.");
            return;
          }
          // QA item 23: samples sent needs the sets that went out.
          if (sent && !new FormData(e.currentTarget).getAll("samples").length) {
            setFault(
              "Pick the sample sets you sent, or untick Samples sent now?",
            );
            return;
          }
          setBusy(true);
          setFault("");
          try {
            const p: Payload = {
              ...formValues(e.currentTarget),
              sent,
              zone: targetZone,
            };
            if (submit) {
              await submit(p);
              return;
            }
            const id = await call("create", p);
            refresh();
            location.hash = "companies/" + id;
          } catch (e) {
            setFault(message(e));
            setRetry((n) => n + 1);
          } finally {
            setBusy(false);
          }
        }}
      >
        {start?.captured && (
          <p className="fromDialer">
            From Dialer mode, captured {start.captured}.
            {start.note ? " Note: " + start.note : ""} The note goes on the new
            company&apos;s timeline.
          </p>
        )}
        <div className="formSection">
          <h3>Company and decision maker</h3>
          <label>
            Company name
            <input
              aria-label="Company name"
              name="name"
              required
              ref={first}
              value={identity.name}
              onChange={(e) =>
                setIdentity({ ...identity, name: e.target.value })
              }
            />
          </label>
          {!!visible.length && (
            <div
              className={blocked ? "matchBox blocked" : "matchBox"}
              role="status"
            >
              <b>
                {blocked ? "Existing company found" : "Possible company match"}
              </b>
              {visible.map((m) => (
                <div key={m.id}>
                  <strong>{m.name}</strong>
                  <small>
                    {words(m.reason)} match / {m.owner} / Last touch{" "}
                    {dateLabel(m.last_touch_at)}
                  </small>
                  {(profile.role !== "bde" ||
                    !m.owner_id ||
                    m.owner_id === profile.id) && (
                    <button
                      type="button"
                      onClick={() => (location.hash = "companies/" + m.id)}
                    >
                      Open record
                    </button>
                  )}
                  {m.owner_id && m.owner_id !== profile.id && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void matchAction("ask", m.id)}
                    >
                      Ask for it
                    </button>
                  )}
                  {!m.owner_id && profile.role === "bde" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void matchAction("claim", m.id)}
                    >
                      Claim
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {checkFault && (
            <p role="alert">
              {checkFault}{" "}
              <button type="button" onClick={() => setRetry((n) => n + 1)}>
                Retry check
              </button>
            </p>
          )}
          <div className="formGrid">
            <Field
              name="first"
              label="First name"
              required
              initial={start?.first}
            />
            <Field
              name="last"
              label="Last name"
              required
              initial={start?.last}
            />
            <Field name="title" label="Title" />
            <label>
              Email
              <input
                aria-label="Email"
                type="email"
                name="email"
                value={identity.email}
                onChange={(e) =>
                  setIdentity({ ...identity, email: e.target.value })
                }
              />
            </label>
            <label>
              Phone
              <input
                aria-label="Phone"
                type="tel"
                name="phone"
                value={identity.phone}
                onChange={(e) =>
                  setIdentity({ ...identity, phone: e.target.value })
                }
              />
            </label>
            <Field label="Trades" name="trades" list="tradeOptions" />
            <datalist id="tradeOptions">
              {dir.choices.trade?.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </datalist>
            <Field name="city" label="City" />
            <label>
              State
              <PickField
                label="State"
                name="state"
                value={state}
                onChange={setState}
                options={[
                  ["", "Select"] as const,
                  ...stateList.map((s) => [s, s] as const),
                ]}
              />
            </label>
            <Field name="type" label="Company type" items={types} />
            <Field
              name="source"
              label="Source"
              items={dir.choices.source ?? []}
              initial={start?.source}
            />
          </div>
          <Campaigns />
        </div>
        <div className="formSection">
          <label className="checkLine">
            <input
              type="checkbox"
              aria-label="Samples sent now?"
              checked={sent}
              onChange={(e) => setSent(e.target.checked)}
            />
            Samples sent now?
          </label>
          {sent && (
            <ToggleField
              label="Sample sets"
              name="samples"
              options={dir.samples.map((s) => [s.id, s.name] as const)}
            />
          )}
        </div>
        <div className="formSection nextForm">
          <h3>Next follow-up</h3>
          <div className="formGrid">
            <Field
              label="Channel"
              name="channel"
              initial="call"
              required
              items={[
                "call",
                "email",
                "text",
                "linkedin",
                "facebook",
                "meeting",
                "other",
              ]}
            />
            <label>
              Due date
              <input
                aria-label="Due date"
                required
                name="date"
                type="date"
                // New lead: call within 1 working day; samples: check in 2 (QA item 25).
                value={date || nextDate(targetZone, sent ? 2 : 1)}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
          </div>
          <label>
            Company time zone
            <PickField
              label="Company time zone"
              name="zone"
              required
              value={targetZone}
              onChange={setZone}
              placeholder="Choose the client time zone"
              options={zonelist.map((z) => [z, z] as const)}
            />
          </label>
          <Field
            key={String(sent)}
            name="purpose"
            label="Purpose"
            required
            initial={
              sent ? "Confirm samples arrived" : "Follow up after introduction"
            }
          />
        </div>
        <div className="coActions">
          {(fault || notice) && <span role="status">{fault || notice}</span>}
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button
            className="primaryBtn"
            disabled={
              busy || blocked || checked !== fingerprint || !!checkFault
            }
          >
            Create prospect
          </button>
        </div>
      </form>
    </Modal>
  );
}
