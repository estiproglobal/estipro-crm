"use client";
// Stage 7C part 2 (PLAN-7): templates and call scripts, follow-up timings, a target for each
// BDE, inviting a person, export and the last backup line.
import { useState } from "react";
import { Select, Toggles } from "./Controls";
import { Choice } from "./StageLadder";
import { message, words, type CompanyCall } from "../lib/companies";
import type { WorkspaceAPI } from "../lib/workspace";

export type Save = (
  p: Record<string, unknown>,
  done: string,
  route?: string,
) => Promise<boolean>;
type Template = {
  id: string;
  name: string;
  channel: "call" | "email" | "text";
  stage_tag: string | null;
  subject: string | null;
  body: string;
  is_active: boolean;
  in_timing: boolean;
};
type Step = { offset_days: number; channel: string; purpose: string };
export type More = {
  templates: Template[];
  cadences: { key: string; name: string; steps: Step[] }[];
  rep_targets: Record<string, number>;
  last_backup: string | null;
};
const MORE = "settings-more-admin";
const stageOptions = [
  ["", "Any stage"],
  ["new_lead", "New lead"],
  ["samples_sent", "Samples sent"],
  ["project_asked", "Project asked"],
  ["awaiting_project", "Awaiting project"],
  ["nurture", "Nurture"],
  ["plans_received", "Plans received"],
  ["price_sent", "Price sent"],
  ["won", "Won"],
] as const;
const channelOptions = [
  ["call", "Call"],
  ["email", "Email"],
  ["text", "Text"],
] as const;
const kindOptions = [
  ["call", "Call script"],
  ["email", "Email"],
  ["text", "Text message"],
] as const;
const campaignOptions = [
  ["estimating", "Estimating"],
  ["design", "Design"],
] as const;
const stageName = (t: string | null) =>
  stageOptions.find(([k]) => k === (t ?? ""))?.[1] ?? "Any stage";
const pkt = (at: string) =>
  new Date(at).toLocaleString("en-GB", {
    timeZone: "Asia/Karachi",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

export function TemplateEditor({ more, save }: { more: More; save: Save }) {
  const blank = {
    id: "",
    name: "",
    channel: "call" as Template["channel"],
    stage_tag: "",
    subject: "",
    body: "",
    is_active: true,
  };
  const [f, setF] = useState(blank);
  const [open, setOpen] = useState(false);
  const edit = (t: Template) => {
    setF({
      id: t.id,
      name: t.name,
      channel: t.channel,
      stage_tag: t.stage_tag ?? "",
      subject: t.subject ?? "",
      body: t.body,
      is_active: t.is_active,
    });
    setOpen(true);
  };
  const group = (label: string, rows: Template[]) => (
    <div className="setGroup">
      <h3>{label}</h3>
      {rows.length ? (
        <ul className="setList">
          {rows.map((t) => (
            <li key={t.id} className={t.is_active ? "" : "off"}>
              <span>
                {t.name}
                <small>
                  {" "}
                  {t.channel === "call"
                    ? stageName(t.stage_tag)
                    : words(t.channel)}
                </small>
                {!t.is_active && <small> Off</small>}
              </span>
              <span>
                <button
                  className="smallBtn ghostBtn"
                  aria-label={"Edit " + t.name}
                  onClick={() => edit(t)}
                >
                  Edit
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p>None yet.</p>
      )}
    </div>
  );
  return (
    <section aria-label="Templates and call scripts">
      <h2>
        Templates and call scripts{" "}
        <small>A call script shows in Follow-up mode for its stage.</small>
      </h2>
      <div className="setCards">
        <div className="setCard">
          {group(
            "Call scripts",
            more.templates.filter((t) => t.channel === "call"),
          )}
          {group(
            "Messages",
            more.templates.filter((t) => t.channel !== "call"),
          )}
          <div className="coActions">
            <button
              className="primaryBtn"
              onClick={() => {
                setF(blank);
                setOpen(true);
              }}
            >
              New script or template
            </button>
          </div>
        </div>
        {open && (
          <form
            className="setCard"
            aria-label={f.id ? "Edit " + f.name : "New script or template"}
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await save(
                  { kind: "template", ...f },
                  (f.name || "Template") + " saved.",
                  MORE,
                )
              )
                setOpen(false);
            }}
          >
            <h3>{f.id ? f.name : "New script or template"}</h3>
            {!f.id && (
              <>
                <label>
                  Name
                  <input
                    value={f.name}
                    maxLength={80}
                    onChange={(e) => setF({ ...f, name: e.target.value })}
                  />
                </label>
                <span className="ahPick">
                  Kind
                  <Select
                    label="Kind"
                    value={f.channel}
                    onChange={(v) => setF({ ...f, channel: v })}
                    options={kindOptions}
                  />
                </span>
              </>
            )}
            {f.channel === "call" && (
              <span className="ahPick">
                Stage
                <Select
                  label="Stage"
                  value={f.stage_tag}
                  onChange={(v) => setF({ ...f, stage_tag: v })}
                  options={stageOptions}
                />
              </span>
            )}
            {f.channel === "email" && (
              <label>
                Subject
                <input
                  value={f.subject}
                  maxLength={200}
                  onChange={(e) => setF({ ...f, subject: e.target.value })}
                />
              </label>
            )}
            <label>
              {f.channel === "call" ? "Script" : "Text"}
              <textarea
                rows={10}
                value={f.body}
                maxLength={6000}
                onChange={(e) => setF({ ...f, body: e.target.value })}
              />
            </label>
            <small>
              These fill in by themselves: {"{first_name}"}, {"{company_name}"},{" "}
              {"{trade}"}, {"{calling_name}"}.
            </small>
            <div className="coActions">
              <button className="primaryBtn">Save</button>
              <button type="button" onClick={() => setOpen(false)}>
                Cancel
              </button>
              {f.id && (
                <button
                  type="button"
                  className="dangerBtn"
                  onClick={() =>
                    void save(
                      { kind: "template", ...f, is_active: !f.is_active },
                      f.name +
                        (f.is_active ? " switched off." : " switched on."),
                      MORE,
                    )
                  }
                >
                  {f.is_active ? "Switch off" : "Switch on"}
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

function StepRow({
  timing,
  index,
  step,
  save,
}: {
  timing: string;
  index: number;
  step: Step;
  save: Save;
}) {
  const [days, setDays] = useState(String(step.offset_days));
  const [channel, setChannel] = useState(step.channel);
  const changed = days !== String(step.offset_days) || channel !== step.channel;
  const label = "Step " + (index + 1) + ", " + step.purpose;
  return (
    <tr>
      <td>{step.purpose}</td>
      <td>
        <input
          className="setDay"
          inputMode="numeric"
          aria-label={label + ": day"}
          value={days}
          onChange={(e) => setDays(e.target.value)}
        />
      </td>
      <td>
        <Select
          label={label + ": channel"}
          value={channel}
          onChange={setChannel}
          options={channelOptions}
        />
      </td>
      <td className="r">
        <button
          className="smallBtn primaryBtn"
          disabled={!changed}
          aria-label={"Save " + label}
          onClick={() =>
            void save(
              {
                kind: "cadence_step",
                key: timing,
                index,
                offset_days: days,
                channel,
              },
              "Timing saved.",
              MORE,
            )
          }
        >
          Save
        </button>
      </td>
    </tr>
  );
}

export function Timings({ more, save }: { more: More; save: Save }) {
  return (
    <section aria-label="Follow-up timings">
      <h2>
        Follow-up timings{" "}
        <small>
          The day counts from the start of the run. Weekends are skipped.
          Changes apply to the next follow-up set.
        </small>
      </h2>
      <div className="setCards">
        {more.cadences.map((c) => (
          <div key={c.key} className="setCard" role="group" aria-label={c.name}>
            <h3>{c.name}</h3>
            <table className="records ahTable setSteps">
              <thead>
                <tr>
                  <th>Step</th>
                  <th>Day</th>
                  <th>Channel</th>
                  <th aria-label="Save" />
                </tr>
              </thead>
              <tbody>
                {c.steps.map((s, i) => (
                  <StepRow
                    key={i}
                    timing={c.key}
                    index={i}
                    step={s}
                    save={save}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </section>
  );
}

function RepRow({
  id,
  name,
  value,
  save,
  month,
  done,
}: {
  id: string;
  name: string;
  value: number | undefined;
  save: Save;
  month: string;
  done: () => void;
}) {
  const start = value == null ? "" : String(Number(value));
  const [v, setV] = useState(start);
  return (
    <li>
      <span>{name}</span>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save(
            { user: id, amount: v, month },
            "Target for " + name + " saved.",
            "rep-target",
          ).then((ok) => ok && done());
        }}
      >
        <input
          inputMode="decimal"
          aria-label={"Target for " + name + ", USD"}
          placeholder="Not set"
          value={v}
          onChange={(e) => setV(e.target.value)}
        />
        <button className="smallBtn primaryBtn" disabled={v === start}>
          Save
        </button>
      </form>
    </li>
  );
}

export function RepTargets({
  reps,
  people,
  save,
  month,
  label,
  done,
}: {
  reps: Record<string, number>;
  people: { id: string; full_name: string }[];
  save: Save;
  month: string;
  label: string;
  done: () => void;
}) {
  return (
    <div className="setCard" role="group" aria-label="Money paid, per BDE">
      <h3>{label}, money paid, per BDE</h3>
      <ul className="setList setReps">
        {people.map((p) => (
          <RepRow
            key={p.id}
            id={p.id}
            name={p.full_name}
            value={reps[p.id]}
            save={save}
            month={month}
            done={done}
          />
        ))}
      </ul>
      <small>
        Shows on the Command center when you pick that BDE. Leave a box empty
        for no target.
      </small>
    </div>
  );
}

export function Invite({
  invite,
  done,
}: {
  invite: WorkspaceAPI["invite"];
  done: (text: string) => void;
}) {
  const [f, setF] = useState({
    email: "",
    full_name: "",
    calling_name: "",
    role: "bde",
    campaigns: ["estimating"] as string[],
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!invite)
    return (
      <div className="setCard">
        <h3>Invite a person</h3>
        <p>Inviting works on the live CRM only. This demo has no sign-in.</p>
      </div>
    );
  return (
    <form
      className="setCard"
      aria-label="Invite a person"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          const r = await invite(f);
          if (r.ok) done(r.message);
          else setError(r.message);
        } catch {
          setError(
            "Could not reach the CRM. Check the internet and try again.",
          );
        }
        setBusy(false);
      }}
    >
      <h3>Invite a person</h3>
      {error && <p role="alert">{error}</p>}
      <label>
        Company email
        <input
          type="email"
          required
          value={f.email}
          maxLength={254}
          onChange={(e) => setF({ ...f, email: e.target.value })}
        />
        <small>
          They get a sign-in link at this address and choose their own password.
        </small>
      </label>
      <label>
        Full name
        <input
          required
          value={f.full_name}
          maxLength={80}
          onChange={(e) => setF({ ...f, full_name: e.target.value })}
        />
      </label>
      <label>
        Calling name
        <input
          value={f.calling_name}
          maxLength={80}
          onChange={(e) => setF({ ...f, calling_name: e.target.value })}
        />
        <small>The name clients see in emails and calls.</small>
      </label>
      <Choice
        label="Portal"
        options={
          [
            ["bde", "BDE"],
            ["admin", "Admin"],
          ] as const
        }
        value={f.role as "bde"}
        onChange={(v) => setF({ ...f, role: v })}
      />
      <Toggles
        label="Campaigns"
        options={campaignOptions}
        value={f.campaigns}
        onChange={(v) => setF({ ...f, campaigns: v })}
      />
      <div className="coActions">
        <button className="primaryBtn" disabled={busy}>
          {busy ? "Inviting..." : "Send invite"}
        </button>
      </div>
    </form>
  );
}

const exports = [
  ["companies", "Companies"],
  ["contacts", "Contacts"],
  ["jobs", "Jobs"],
  ["payments", "Payments"],
  ["followups", "Open follow-ups"],
] as const;
/** Cells that a spreadsheet would run as a formula get a leading quote mark. */
export function csv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const cell = (v: unknown) => {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
  };
  return [
    cols.map(cell).join(","),
    ...rows.map((r) => cols.map((c) => cell(r[c])).join(",")),
  ].join("\r\n");
}

export function Export({
  call,
  reload,
}: {
  call: CompanyCall;
  reload: () => void;
}) {
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  return (
    <section aria-label="Export">
      <h2>
        Export{" "}
        <small>
          A spreadsheet file of everything in a list. Every export is written to
          the audit log.
        </small>
      </h2>
      <div className="setCard">
        {error && <p role="alert">{error}</p>}
        <div className="setExports">
          {exports.map(([k, label]) => (
            <button
              key={k}
              disabled={!!busy}
              onClick={async () => {
                setBusy(k);
                setError("");
                setNote("");
                try {
                  const rows = ((await call("export", { what: k })) ??
                    []) as Record<string, unknown>[];
                  if (!rows.length)
                    setNote("Nothing to export in " + label + ".");
                  else {
                    const day = new Date().toLocaleDateString("en-CA", {
                      timeZone: "Asia/Karachi",
                    });
                    const a = document.createElement("a");
                    a.href = URL.createObjectURL(
                      new Blob(["﻿" + csv(rows)], {
                        type: "text/csv;charset=utf-8",
                      }),
                    );
                    a.download = "estipro-crm-" + k + "-" + day + ".csv";
                    a.click();
                    URL.revokeObjectURL(a.href);
                    setNote(
                      label +
                        ": " +
                        rows.length +
                        (rows.length === 1 ? " row" : " rows") +
                        " exported.",
                    );
                  }
                  reload();
                } catch (e) {
                  setError(message(e));
                }
                setBusy("");
              }}
            >
              {busy === k ? "Exporting..." : label}
            </button>
          ))}
        </div>
        {note && (
          <p className="workNotice" role="status">
            {note}
          </p>
        )}
        <small>
          The file holds client details. Keep it on a company computer.
        </small>
      </div>
    </section>
  );
}

export function Backups({ more }: { more: More }) {
  // The nightly job should have run within the last day and a half.
  const [now] = useState(() => Date.now());
  const late =
    !more.last_backup ||
    now - new Date(more.last_backup).getTime() > 36 * 3600 * 1000;
  return (
    <section aria-label="Backups">
      <h2>
        Backups{" "}
        <small>
          A locked copy of the whole CRM is made every night at 6:30 AM PKT and
          kept for 30 days.
        </small>
      </h2>
      <div className={"setCard" + (late ? " flag" : "")}>
        <p>
          <b>Last backup:</b>{" "}
          {more.last_backup
            ? pkt(more.last_backup) + " PKT"
            : "none recorded yet"}
        </p>
        {late && (
          <small>
            No backup is recorded for the last day and a half. Tell Claude so
            the nightly job can be checked.
          </small>
        )}
      </div>
    </section>
  );
}
