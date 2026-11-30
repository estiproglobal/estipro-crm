"use client";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  CopySimple,
  EnvelopeSimple,
  LockSimple,
  Phone,
} from "@phosphor-icons/react";
import { Cadence, Timeline, WorkLog } from "./WorkLog";
import { Modal } from "./Command";
import { Campaigns, Field, formValues } from "./CompanyForms";
import { callableNow } from "../lib/time";
import {
  dateLabel,
  localTime,
  message,
  stateList,
  types,
  words,
  zonelist,
  type Company,
  type CompanyCall,
  type Detail,
  type Directory,
  type Person,
} from "../lib/companies";
import type { Profile } from "../lib/workspace";
const discoveryFields: Record<string, string> = {
  bidding_mode: "Bidding",
  estimating_setup: "Estimating setup",
  estimators_count: "Estimators",
  bids_per_month: "Bids per month",
  deadline_handling: "Deadline crunch",
  pain_points: "Pain points",
  software: "Software",
  notes: "Notes",
};
const money = (n: number | null) =>
  n === null
    ? "Restricted"
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
      }).format(n);
function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="coFacts">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v || "Unrecorded"}</dd>
        </div>
      ))}
    </dl>
  );
}
export function CompanyRecord({
  company: c,
  dir,
  profile,
  call,
  refresh,
}: {
  company: Company;
  dir: Directory;
  profile: Profile;
  call: CompanyCall;
  refresh: () => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null),
    [edit, setEdit] = useState(""),
    [person, setPerson] = useState<Person | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [formError, setFormError] = useState(""),
    [busy, setBusy] = useState(false),
    [rev, setRev] = useState(0);
  const [workingDeal, setWorkingDeal] = useState<string | null | undefined>(
    undefined,
  );
  const task =
    detail?.tasks?.find((f) => f.deal_id === workingDeal) ?? detail?.tasks?.[0];
  const canEdit = profile.role !== "bde" || profile.id === c.owner_id;
  useEffect(() => {
    let active = true;
    call("detail", { company: c.id })
      .then((x) => {
        if (active) {
          setDetail(x as Detail);
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError(message(e));
      });
    return () => {
      active = false;
    };
  }, [c.id, call, rev]);
  const deal = detail?.deals.find((d) =>
    ["price_sent", "plans_received"].includes(d.stage),
  );
  const journey = deal
    ? [
        ["Samples sent", c.samples_sent_at],
        ["Plans received", deal.plans_received_at],
        ["Price sent", deal.price_sent_at],
        ["Won or lost", null],
      ]
    : [
        ["Added", c.created_at],
        ["Samples sent", c.samples_sent_at],
        ["Client", c.lifecycle === "client" ? c.last_touch_at : null],
      ];
  const active = deal
    ? deal.stage === "price_sent"
      ? 2
      : 1
    : c.lifecycle === "client"
      ? 2
      : c.samples_sent_at
        ? 1
        : 0;
  function start(action: string, p: Person | null = null) {
    setPerson(p);
    setFormError("");
    setEdit(action);
  }
  async function change(action: string, p: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setFormError("");
    try {
      await call(action, { company: c.id, ...p });
      setEdit("");
      setNotice(
        action === "ask" ? "Ownership request sent to management." : "Saved.",
      );
      setRev((n) => n + 1);
      refresh();
    } catch (e) {
      setFormError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function copy(v: string) {
    try {
      await navigator.clipboard.writeText(v);
      setNotice("Copied.");
    } catch {
      setNotice("Select the contact detail and copy it.");
    }
  }
  return (
    <div className="coRecord">
      <a className="backLink" href="#companies">
        <ArrowLeft size={14} /> Companies
      </a>
      <div className="coHeading">
        <div>
          <h2>{c.name}</h2>
          <div className="coSubtitle">
            <code>{c.ref}</code>
            <span>{[words(c.company_type), ...c.trades].join(" / ")}</span>
            <span>{[c.city, c.state].filter(Boolean).join(", ")}</span>
            {c.website && <span>{c.website}</span>}
          </div>
        </div>
        {canEdit ? (
          <div className="workButtons">
            <button onClick={() => start("facts")}>Edit company</button>
            {task && (
              <button
                className="primaryBtn"
                onClick={() => {
                  const el =
                    document.querySelector<HTMLButtonElement>(
                      ".workTabs button",
                    );
                  el?.click();
                  el?.focus();
                }}
              >
                Log call <kbd>L</kbd>
              </button>
            )}
          </div>
        ) : (
          <span className="lockLabel">
            <LockSimple size={15} /> Read-only
          </span>
        )}
      </div>
      {!canEdit && (
        <div className="ownerStrip">
          {c.owner_id ? "Owned by " + c.owner + "." : "Available in the pool."}{" "}
          <button
            disabled={busy}
            onClick={() => void change(c.owner_id ? "ask" : "claim", {})}
          >
            {c.owner_id ? "Ask for it" : "Claim"}
          </button>
        </div>
      )}
      <div className="coLedger">
        {[
          ["Owner", c.owner],
          ["Stage", words(c.display_stage)],
          ["Temperature", words(c.temperature)],
          ["Source", c.source || "Unrecorded"],
          [
            "Their time",
            localTime(c.timezone) +
              " / " +
              (callableNow(
                new Date(),
                c.timezone,
                c.calling_window ?? undefined,
              )
                ? "Open"
                : "Closed"),
          ],
          [
            "Next step",
            c.due
              ? dateLabel(c.due)
              : canEdit
                ? "None scheduled"
                : "Restricted",
          ],
          ["Paid to date", money(c.paid) + " / " + c.jobs + " jobs"],
        ].map(([k, v]) => (
          <div key={k} className={k === "Next step" && c.due ? "dueCell" : ""}>
            <small>{k}</small>
            <strong title={k === "Next step" ? (c.next_step ?? "") : v}>
              {v}
            </strong>
          </div>
        ))}
      </div>
      {error ? (
        <p role="alert">
          {error}{" "}
          <button onClick={() => setRev((n) => n + 1)}>Try again</button>
        </p>
      ) : !detail ? (
        <p role="status">Loading company record...</p>
      ) : (
        <>
          <div className="journey">
            <div className="journeyTitle">
              {deal ? deal.name : "Company journey"}{" "}
              {deal && <span>{deal.ref}</span>}
            </div>
            <div className="milestones">
              {journey.map(([label, date], i) => (
                <div
                  key={label}
                  className={
                    i === active ? "current" : i > active ? "future" : ""
                  }
                >
                  <small>
                    {i > 0 && date && journey[i - 1][1]
                      ? Math.max(
                          0,
                          Math.floor(
                            (Date.parse(date) -
                              Date.parse(journey[i - 1][1]!)) /
                              86400000,
                          ),
                        ) + " days"
                      : " "}
                  </small>
                  <b>{label}</b>
                  <span>{date ? dateLabel(date) : "Pending"}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="recordGrid">
            <div>
              <section>
                <div className="sectionHead">
                  <h3>
                    People <small>{detail.people.length}</small>
                  </h3>
                  {canEdit && (
                    <button onClick={() => start("contact")}>Add</button>
                  )}
                </div>
                {detail.people.map((p) => (
                  <div className="personRow" key={p.id}>
                    <div>
                      <strong>
                        {p.first_name} {p.last_name}
                      </strong>{" "}
                      {p.is_decision_maker && (
                        <abbr title="Decision maker">DM</abbr>
                      )}
                      {canEdit && (
                        <button
                          aria-label={
                            "Edit " + p.first_name + " " + p.last_name
                          }
                          onClick={() => start("contact", p)}
                        >
                          Edit
                        </button>
                      )}
                    </div>
                    {p.title && <small>{p.title}</small>}
                    {[
                      [p.phone, "tel:"],
                      [p.email, "mailto:"],
                    ].map(
                      ([v, prefix]) =>
                        v && (
                          <div className="contactLine" key={prefix}>
                            {prefix === "tel:" ? (
                              <Phone size={13} />
                            ) : (
                              <EnvelopeSimple size={13} />
                            )}
                            <a href={prefix + v}>{v}</a>
                            <button
                              aria-label={"Copy " + v}
                              onClick={() => void copy(v)}
                            >
                              <CopySimple size={13} />
                            </button>
                          </div>
                        ),
                    )}
                  </div>
                ))}
                {!detail.people.length && <p>No contacts recorded.</p>}
              </section>
              <section>
                <div className="sectionHead">
                  <h3>Discovery</h3>
                  {canEdit && (
                    <button onClick={() => start("discovery")}>
                      Edit discovery
                    </button>
                  )}
                </div>
                {edit === "discovery" ? (
                  <form
                    className="coForm inlineDiscovery"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const fd = new FormData(e.currentTarget);
                      void change("discovery", {
                        discovery: Object.fromEntries(
                          Object.keys(discoveryFields).map((k) => [
                            k,
                            fd.get(k),
                          ]),
                        ),
                        objections: fd.getAll("objections"),
                        notes: fd.get("notesExtra"),
                      });
                    }}
                  >
                    {Object.entries(discoveryFields).map(([k, v]) => (
                      <Field
                        key={k}
                        name={k}
                        label={v}
                        initial={c.discovery[k]}
                      />
                    ))}
                    <label>
                      Objections
                      <select
                        multiple
                        name="objections"
                        defaultValue={c.objections}
                      >
                        {dir.choices.objection?.map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </label>
                    <Field
                      label="Objection notes"
                      name="notesExtra"
                      initial={c.objection_notes}
                    />
                    <button disabled={busy}>Save discovery</button>
                    <button type="button" onClick={() => setEdit("")}>
                      Cancel
                    </button>
                  </form>
                ) : (
                  <Facts
                    rows={[
                      ...Object.entries(discoveryFields)
                        .filter(([k]) => !!c.discovery[k])
                        .map(([k, v]): [string, string] => [v, c.discovery[k]]),
                      ["Objections", c.objections.join(", ")],
                      ...(c.objection_notes
                        ? [
                            ["Objection notes", c.objection_notes] as [
                              string,
                              string,
                            ],
                          ]
                        : []),
                    ]}
                  />
                )}
              </section>
              <section>
                <div className="sectionHead">
                  <h3>Company facts</h3>
                </div>
                <Facts
                  rows={[
                    ["Type", words(c.company_type)],
                    ["Trades", c.trades.join(", ")],
                    ["Campaigns", c.campaigns.map(words).join(", ")],
                    ["Time zone", c.timezone],
                    ["Added", dateLabel(c.created_at)],
                  ]}
                />
              </section>
            </div>
            <div>
              {canEdit && task && (
                <WorkLog
                  key={task.id + task.revision}
                  task={task}
                  c={c}
                  detail={detail}
                  dir={dir}
                  profile={profile}
                  call={call}
                  choose={(id) =>
                    setWorkingDeal(
                      detail.tasks.find((f) => f.id === id)?.deal_id,
                    )
                  }
                  reload={() => setRev((n) => n + 1)}
                  saved={async (s) => {
                    const fresh = (await call("detail", {
                      company: c.id,
                    })) as Detail;
                    setWorkingDeal(task.deal_id);
                    setDetail(fresh);
                    setNotice(s);
                    refresh();
                  }}
                />
              )}
              {notice && (
                <p className="workNotice" role="status">
                  {notice}
                </p>
              )}
              <Timeline entries={detail.history} />
            </div>
            <div>
              <section>
                <div className="sectionHead">
                  <h3>
                    Deals <small>{c.jobs}</small>
                  </h3>
                </div>
                {detail.deals.map((d) => (
                  <div className="dealSlab" key={d.ref}>
                    <small>{d.ref}</small>
                    <strong>{d.name}</strong>
                    <Facts
                      rows={[
                        ["Stage", words(d.stage)],
                        [
                          "Price",
                          d.price_amount ? money(d.price_amount) : "Unpriced",
                        ],
                        ["Bid due", dateLabel(d.bid_due_date)],
                      ]}
                    />
                  </div>
                ))}
                {!c.jobs && <p>No plans received yet.</p>}
              </section>
              <section>
                <div className="sectionHead">
                  <h3>Next follow-up</h3>
                </div>
                <p>
                  {c.next_step ||
                    (canEdit ? "None scheduled" : "Visible to the owner")}
                </p>
                {c.due && <small>{dateLabel(c.due)}</small>}
              </section>
              <Cadence task={task} />
              <section>
                <div className="sectionHead">
                  <h3>Samples sent</h3>
                </div>
                {detail.activities
                  .filter((a) => a.type === "samples_sent")
                  .map((a) => (
                    <p key={a.id}>
                      {a.sample_set_ids
                        ?.map(
                          (id) => dir.samples.find((s) => s.id === id)?.name,
                        )
                        .filter(Boolean)
                        .join(", ") || "Samples sent"}{" "}
                      <small>{dateLabel(a.occurred_at)}</small>
                    </p>
                  ))}
                {!detail.activities.some((a) => a.type === "samples_sent") && (
                  <p>No sample sets recorded.</p>
                )}
              </section>
            </div>
          </div>
        </>
      )}
      <div role="status">
        {!detail && notice}
        {!["contact", "facts"].includes(edit) && formError}
      </div>
      {(edit === "contact" || edit === "facts") && (
        <Modal
          title={
            edit === "facts"
              ? "Edit company"
              : person
                ? "Edit contact"
                : "Add contact"
          }
          close={() => setEdit("")}
        >
          <form
            className="coForm editForm"
            onSubmit={(e) => {
              e.preventDefault();
              const node = e.currentTarget;
              void change(edit, {
                ...formValues(node),
                ...(edit === "contact"
                  ? { id: person?.id, dm: new FormData(node).has("dm") }
                  : {}),
              });
            }}
          >
            <div className="formGrid">
              {edit === "contact" ? (
                <>
                  <Field
                    label="First name"
                    name="first"
                    required
                    initial={person?.first_name}
                  />
                  <Field
                    label="Last name"
                    name="last"
                    initial={person?.last_name}
                  />
                  <Field label="Title" name="title" initial={person?.title} />
                  <Field
                    label="Phone"
                    name="phone"
                    type="tel"
                    initial={person?.phone}
                  />
                  <Field
                    label="Email"
                    name="email"
                    type="email"
                    initial={person?.email}
                  />
                  <label className="checkLine">
                    <input
                      type="checkbox"
                      name="dm"
                      defaultChecked={
                        person?.is_decision_maker ?? !detail?.people.length
                      }
                    />
                    Decision maker
                  </label>
                </>
              ) : (
                <>
                  <Field
                    label="Company name"
                    name="name"
                    required
                    initial={c.name}
                  />
                  <Field label="Website" name="website" initial={c.website} />
                  <Field label="City" name="city" initial={c.city} />
                  <Field
                    label="State"
                    name="state"
                    items={stateList}
                    initial={c.state}
                  />
                  <Field
                    label="Time zone"
                    name="zone"
                    required
                    items={zonelist}
                    initial={c.timezone}
                  />
                  <Field
                    label="Company type"
                    name="type"
                    items={types}
                    initial={c.company_type}
                  />
                  <Field
                    label="Source"
                    name="source"
                    items={dir.choices.source}
                    initial={c.source}
                  />
                  <Field
                    label="Trades"
                    name="trades"
                    initial={c.trades.join(", ")}
                  />
                  <Field
                    label="Temperature"
                    name="temperature"
                    required
                    items={["hot", "warm", "cold"]}
                    initial={c.temperature}
                  />
                  <Campaigns values={c.campaigns} />
                </>
              )}
            </div>
            {formError && <p role="alert">{formError}</p>}
            <div className="coActions">
              <button type="button" onClick={() => setEdit("")}>
                Cancel
              </button>
              <button className="primaryBtn" disabled={busy}>
                Save changes
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
