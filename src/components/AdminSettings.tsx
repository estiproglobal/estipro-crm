"use client";
// Stage 7C part 1 (PLAN-7): Settings for admins, built to design/reference-v3/settings.html.
// One read (settings_page) and one write (settings_action).
import { useCallback, useEffect, useState } from "react";
import { Select, Toggles } from "./Controls";
import { Choice } from "./StageLadder";
import { message, words, type CompanyCall } from "../lib/companies";
import type { WorkspaceAPI } from "../lib/workspace";
import {
  Backups,
  Export,
  Invite,
  RepTargets,
  TemplateEditor,
  Timings,
  type More,
  type Save,
} from "./AdminSettingsMore";

type Person = {
  id: string;
  full_name: string;
  calling_name: string | null;
  email: string;
  role: "bde" | "manager" | "admin";
  campaigns: string[];
  is_active: boolean;
  companies: number;
  jobs: number;
  followups: number;
  dialer: number;
};
type Item = { id: string; category: string; name: string; is_active: boolean };
type SampleSet = {
  id: string;
  name: string;
  campaign: string | null;
  trades: string[] | null;
  file_link: string | null;
  is_active: boolean;
};
type Page = {
  me: string;
  users: Person[];
  daily: { followups: number; calls: number; samples: number };
  month: string;
  month_targets: {
    team: number | null;
    estimating: number | null;
    design: number | null;
  };
  commission: {
    effective_from: string;
    threshold_usd: number;
    base_pkr: number;
    step_usd: number;
    step_pkr: number;
  } | null;
  stage_probability: { plans_received: number; price_sent: number };
  default_deal_value: { estimating: number; design: number };
  lists: Item[];
  sample_sets: SampleSet[];
  audit: {
    id: string;
    at: string;
    actor: string;
    action: string;
    entity: string;
    label: string | null;
  }[];
};
const sections = [
  ["People", [["users", "Users"]]],
  [
    "Sales playbook",
    [
      ["templates", "Templates and call scripts"],
      ["timings", "Follow-up timings"],
      ["samples", "Sample sets"],
      ["lists", "Lists"],
    ],
  ],
  [
    "Numbers",
    [
      ["targets", "Targets"],
      ["commission", "Commission"],
      ["stages", "Stage percentages"],
    ],
  ],
  [
    "Data",
    [
      ["export", "Export"],
      ["audit", "Audit log"],
      ["backups", "Backups"],
    ],
  ],
] as const;
const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const campaignOptions = [
  ["estimating", "Estimating"],
  ["design", "Design"],
] as const;
const portal = (r: string) => (r === "bde" ? "BDE" : "Admin");
const text = (v: number | null | undefined) =>
  v == null ? "" : String(Number(v));

type Admin = Pick<WorkspaceAPI, "invite" | "sendLink"> & {
  say: (text: string, bad?: boolean) => void;
  reload: () => Promise<unknown>;
};
function Users({
  page,
  save,
  admin,
}: {
  page: Page;
  save: Save;
  admin: Admin;
}) {
  const [id, setId] = useState("");
  const [inviting, setInviting] = useState(false);
  const [f, setF] = useState({
    full_name: "",
    calling_name: "",
    role: "bde",
    campaigns: [] as string[],
  });
  const [handing, setHanding] = useState(false);
  const [takers, setTakers] = useState<string[]>([]);
  const u = page.users.find((x) => x.id === id);
  const edit = (p: Person) => {
    setId(p.id);
    setHanding(false);
    setTakers([]);
    setF({
      full_name: p.full_name,
      calling_name: p.calling_name ?? "",
      role: p.role === "bde" ? "bde" : "admin",
      campaigns: p.campaigns,
    });
  };
  const others = page.users.filter((x) => x.is_active && x.id !== id);
  const owns = u ? u.companies + u.jobs + u.followups + u.dialer : 0;
  // The split, as the database deals it: one company at a time, in turn.
  const share = (n: number, i: number) =>
    takers.length
      ? Math.floor(n / takers.length) + (i < n % takers.length ? 1 : 0)
      : 0;
  return (
    <section aria-label="Users">
      <h2>
        Users{" "}
        <small>
          {page.users.filter((x) => x.is_active).length} active. Only company
          email addresses can sign in.
        </small>
        <button
          className="primaryBtn setInvite"
          onClick={() => {
            setInviting(!inviting);
            setId("");
          }}
        >
          Invite a person
        </button>
      </h2>
      {inviting && (
        <div className="setCards">
          <Invite
            invite={admin.invite}
            done={async (text) => {
              await admin.reload();
              admin.say(text);
            }}
          />
        </div>
      )}
      <table className="records ahTable">
        <thead>
          <tr>
            <th>Name</th>
            <th>Calling name</th>
            <th>Email</th>
            <th>Portal</th>
            <th>Campaigns</th>
            <th className="r">Companies</th>
            <th aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {page.users.map((p) => (
            <tr
              key={p.id}
              className={p.is_active ? "" : "off"}
              aria-current={p.id === id || undefined}
            >
              <td>
                <b>{p.full_name}</b>
                {!p.is_active && <small> Deactivated</small>}
              </td>
              <td>{p.calling_name ?? p.full_name}</td>
              <td>{p.email}</td>
              <td>
                <span
                  className={"setPortal" + (p.role === "bde" ? "" : " admin")}
                >
                  {portal(p.role)}
                </span>
              </td>
              <td>
                {p.role === "bde"
                  ? p.campaigns.map(words).join(", ") || "None"
                  : "All"}
              </td>
              <td className="r">{p.companies}</td>
              <td className="r">
                {p.is_active ? (
                  <button className="smallBtn ghostBtn" onClick={() => edit(p)}>
                    Edit
                  </button>
                ) : (
                  <button
                    className="smallBtn ghostBtn"
                    onClick={() =>
                      void save(
                        { kind: "reactivate", id: p.id },
                        p.full_name + " can sign in again.",
                      )
                    }
                  >
                    Reactivate
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {u && (
        <div className="setCards">
          <form
            className="setCard"
            aria-label={"Edit " + u.full_name}
            onSubmit={async (e) => {
              e.preventDefault();
              await save({ kind: "user", id, ...f }, u.full_name + " saved.");
            }}
          >
            <h3>
              {u.full_name} <small>{u.email}</small>
            </h3>
            <label>
              Full name
              <input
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
            <small>
              An admin sees every BDE, the numbers, commission and these
              settings.
            </small>
            <Toggles
              label="Campaigns"
              options={campaignOptions}
              value={f.campaigns}
              onChange={(v) => setF({ ...f, campaigns: v })}
            />
            <div className="coActions">
              <button className="primaryBtn">Save</button>
              {admin.sendLink && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const r = await admin.sendLink!(u.email);
                      admin.say(r.message, !r.ok);
                    } catch {
                      admin.say("Could not reach the CRM. Try again.", true);
                    }
                  }}
                >
                  Send a sign-in link
                </button>
              )}
              {u.id !== page.me && (
                <button
                  type="button"
                  className="dangerBtn"
                  onClick={() => setHanding(true)}
                >
                  Deactivate
                </button>
              )}
            </div>
          </form>
          {handing && (
            <div
              className="setCard flag"
              role="group"
              aria-label={"Deactivate " + u.full_name}
            >
              <h3>
                Deactivate {u.full_name} <small>Hand over the work</small>
              </h3>
              <p>
                They cannot use the CRM from now on. Their past calls and notes
                keep their name.
              </p>
              <dl className="setCounts">
                <div>
                  <dt>Companies</dt>
                  <dd>{u.companies}</dd>
                </div>
                <div>
                  <dt>Open jobs</dt>
                  <dd>{u.jobs}</dd>
                </div>
                <div>
                  <dt>Open follow-ups</dt>
                  <dd>{u.followups}</dd>
                </div>
                <div>
                  <dt>Open dialer leads</dt>
                  <dd>{u.dialer}</dd>
                </div>
              </dl>
              {owns > 0 && (
                <>
                  <Toggles
                    label="Who takes them"
                    options={others.map((o) => [o.id, o.full_name] as const)}
                    value={takers}
                    onChange={setTakers}
                  />
                  {takers.length > 0 && (
                    <ul className="setSplit">
                      {takers.map((t, i) => (
                        <li key={t}>
                          {others.find((o) => o.id === t)?.full_name} gets{" "}
                          {share(u.companies, i)}{" "}
                          {share(u.companies, i) === 1
                            ? "company"
                            : "companies"}
                        </li>
                      ))}
                      <li className="note">
                        Every follow-up moves with its company. Nothing is left
                        without a next step.
                      </li>
                    </ul>
                  )}
                </>
              )}
              <div className="coActions">
                <button
                  className="primaryBtn"
                  disabled={owns > 0 && !takers.length}
                  onClick={async () => {
                    if (
                      await save(
                        { kind: "deactivate", id, to: takers },
                        u.full_name +
                          " is deactivated and the work is handed over.",
                      )
                    )
                      setId("");
                  }}
                >
                  Deactivate and hand over
                </button>
                <button onClick={() => setHanding(false)}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Field({
  label,
  value,
  onChange,
  hint,
  prefix,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  prefix?: string;
}) {
  return (
    <label>
      {label}
      <input
        inputMode="decimal"
        value={value}
        placeholder={prefix}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint && <small>{hint}</small>}
    </label>
  );
}

type MonthTargets = {
  month: string;
  team: number | null;
  estimating: number | null;
  design: number | null;
  reps: Record<string, number>;
};
function Targets({
  page,
  save,
  call,
  picked,
  pick,
}: {
  page: Page;
  save: Save;
  call: CompanyCall;
  picked: string;
  pick: (month: string) => void;
}) {
  const [d, setD] = useState({
    followups: text(page.daily.followups),
    calls: text(page.daily.calls),
    samples: text(page.daily.samples),
  });
  // Money targets can be set for this month or next month (QA 11 Dec, item 7).
  const start = new Date(page.month + "T00:00:00Z");
  const next = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1),
  );
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  const label = (x: Date) => months[x.getUTCMonth()] + " " + x.getUTCFullYear();
  // The chosen month lives on the page, so it stays put when the forms remount after a save.
  const month = picked || page.month;
  const setMonth = pick;
  const [t, setT] = useState<MonthTargets | null>(null);
  const [loadError, setLoadError] = useState("");
  const [m, setM] = useState({ estimating: "", design: "", team: "" });
  // Reloads when the month changes or after a save.
  const [ver, setVer] = useState(0);
  const loadMonth = () => setVer((n) => n + 1);
  useEffect(() => {
    call("month-targets", { month, ver })
      .then((v) => {
        const x = v as MonthTargets;
        setT(x);
        setM({
          estimating: text(x.estimating),
          design: text(x.design),
          team: text(x.team),
        });
        setLoadError("");
      })
      .catch((e) => setLoadError(message(e)));
  }, [call, month, ver]);
  const day = new Date(month + "T00:00:00Z");
  return (
    <section aria-label="Targets">
      <h2>
        Targets{" "}
        <small>
          What &quot;on track&quot; means on the Command center and on each
          BDE&apos;s Today.
        </small>
      </h2>
      <div className="setMonth">
        <span className="label">Money targets for</span>
        <Select
          label="Target month"
          value={month}
          onChange={(v) => setMonth(v)}
          options={[
            [page.month, label(start)],
            [iso(next), label(next)],
          ]}
        />
      </div>
      {loadError && <p role="alert">{loadError}</p>}
      <div className="setCards">
        <form
          className="setCard"
          aria-label="Each day, per BDE"
          onSubmit={(e) => {
            e.preventDefault();
            void save({ kind: "daily_targets", ...d }, "Daily targets saved.");
          }}
        >
          <h3>Each day, per BDE</h3>
          <div className="setRow">
            <Field
              label="Follow-ups"
              value={d.followups}
              onChange={(v) => setD({ ...d, followups: v })}
            />
            <Field
              label="Calls"
              value={d.calls}
              onChange={(v) => setD({ ...d, calls: v })}
            />
            <Field
              label="Samples sent"
              value={d.samples}
              onChange={(v) => setD({ ...d, samples: v })}
            />
          </div>
          <div className="coActions">
            <button className="primaryBtn">Save</button>
          </div>
        </form>
        {/* The money boxes wait for the chosen month's numbers, so a late load never wipes typing. */}
        {t && t.month === month && (
          <form
            key={"money-" + month}
            className="setCard"
            aria-label="Money paid this month"
            onSubmit={(e) => {
              e.preventDefault();
              void save(
                { kind: "month_targets", month, ...m },
                "Target for " + label(day) + " saved.",
              ).then((ok) => ok && void loadMonth());
            }}
          >
            <h3>
              {months[day.getUTCMonth()]} {day.getUTCFullYear()}, money paid
            </h3>
            <div className="setRow">
              <Field
                label="Estimating, USD"
                value={m.estimating}
                prefix="Not set"
                onChange={(v) => setM({ ...m, estimating: v })}
              />
              <Field
                label="Design, USD"
                value={m.design}
                prefix="Not set"
                onChange={(v) => setM({ ...m, design: v })}
              />
              <Field
                label="Team total, USD"
                value={m.team}
                prefix="Not set"
                onChange={(v) => setM({ ...m, team: v })}
              />
            </div>
            <small>
              Leave a box empty for no target. The team total shows on the
              Command center.
            </small>
            <div className="coActions">
              <button className="primaryBtn">Save</button>
            </div>
          </form>
        )}
        {t && t.month === month && (
          <RepTargets
            key={"reps-" + month}
            reps={t.reps}
            save={save}
            month={month}
            label={label(day)}
            done={() => void loadMonth()}
            people={page.users.filter((x) => x.is_active && x.role === "bde")}
          />
        )}
      </div>
    </section>
  );
}

function Commission({ page, save }: { page: Page; save: Save }) {
  const c = page.commission;
  // Commission is counted by the month, so a rule starts with a month.
  const d = new Date(page.month + "T00:00:00Z");
  const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  const label = (x: Date) => months[x.getUTCMonth()] + " " + x.getUTCFullYear();
  const [f, setF] = useState({
    effective_from: page.month,
    threshold_usd: text(c?.threshold_usd),
    base_pkr: text(c?.base_pkr),
    step_usd: text(c?.step_usd),
    step_pkr: text(c?.step_pkr),
  });
  const n = (v: string) => Number(v || 0).toLocaleString("en-US");
  return (
    <section aria-label="Commission">
      <h2>
        Commission <small>An estimate. Only admins see it.</small>
      </h2>
      <form
        className="setCard"
        aria-label="Commission rule"
        onSubmit={(e) => {
          e.preventDefault();
          void save({ kind: "commission", ...f }, "Commission rule saved.");
        }}
      >
        <p>
          A BDE earns PKR {n(f.base_pkr)} once ${n(f.threshold_usd)} of their
          jobs is paid and checked in a month, then PKR {n(f.step_pkr)} more for
          each further ${n(f.step_usd)}.
        </p>
        <div className="setRow">
          <Field
            label="Line, USD paid in the month"
            value={f.threshold_usd}
            onChange={(v) => setF({ ...f, threshold_usd: v })}
          />
          <Field
            label="At the line, PKR"
            value={f.base_pkr}
            onChange={(v) => setF({ ...f, base_pkr: v })}
          />
          <Field
            label="Each further, USD"
            value={f.step_usd}
            onChange={(v) => setF({ ...f, step_usd: v })}
          />
          <Field
            label="Adds, PKR"
            value={f.step_pkr}
            onChange={(v) => setF({ ...f, step_pkr: v })}
          />
        </div>
        <span className="ahPick">
          Starts with
          <Select
            label="Starts with"
            value={f.effective_from}
            onChange={(v) => setF({ ...f, effective_from: v })}
            options={[
              [page.month, label(d)],
              [next.toISOString().slice(0, 10), label(next)],
            ]}
          />
        </span>
        <small>Earlier months keep the rule they had.</small>
        <div className="coActions">
          <button className="primaryBtn">Save</button>
        </div>
      </form>
    </section>
  );
}

function Stages({ page, save }: { page: Page; save: Save }) {
  const pct = (v: number) => text(Math.round(Number(v) * 100));
  const [f, setF] = useState({
    plans: pct(page.stage_probability.plans_received),
    price: pct(page.stage_probability.price_sent),
    estimating: text(page.default_deal_value.estimating),
    design: text(page.default_deal_value.design),
  });
  return (
    <section aria-label="Stage percentages">
      <h2>
        Stage percentages{" "}
        <small>
          How much of an open job counts toward the weighted pipeline.
        </small>
      </h2>
      <form
        className="setCard"
        aria-label="Stage percentages and default job value"
        onSubmit={(e) => {
          e.preventDefault();
          void save(
            {
              kind: "numbers",
              stage_probability: {
                plans_received: Number(f.plans) / 100,
                price_sent: Number(f.price) / 100,
              },
              default_deal_value: {
                estimating: Number(f.estimating),
                design: Number(f.design),
              },
            },
            "Stage percentages saved.",
          );
        }}
      >
        <div className="setRow">
          <Field
            label="Plans received, percent"
            value={f.plans}
            onChange={(v) => setF({ ...f, plans: v })}
          />
          <Field
            label="Price sent, percent"
            value={f.price}
            onChange={(v) => setF({ ...f, price: v })}
          />
          <Field
            label="Default Estimating job, USD"
            value={f.estimating}
            onChange={(v) => setF({ ...f, estimating: v })}
          />
          <Field
            label="Default Design job, USD"
            value={f.design}
            onChange={(v) => setF({ ...f, design: v })}
          />
        </div>
        <small>
          The default value is used for a job that has no price yet.
        </small>
        <div className="coActions">
          <button className="primaryBtn">Save</button>
        </div>
      </form>
    </section>
  );
}

function Rows<T extends { id: string; name: string; is_active: boolean }>({
  rows,
  save,
  kind,
  extra,
  detail,
}: {
  rows: T[];
  save: Save;
  kind: "list_item" | "sample_set";
  extra: (r: T) => Record<string, unknown>;
  detail?: (r: T) => string;
}) {
  const [editing, setEditing] = useState("");
  const [name, setName] = useState("");
  return (
    <ul className="setList">
      {rows.map((r) => (
        <li key={r.id} className={r.is_active ? "" : "off"}>
          {editing === r.id ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (
                  await save(
                    {
                      kind,
                      ...extra(r),
                      id: r.id,
                      name,
                      is_active: r.is_active,
                    },
                    "Saved.",
                  )
                )
                  setEditing("");
              }}
            >
              <input
                autoFocus
                aria-label="Name"
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
              />
              <button className="smallBtn primaryBtn">Save</button>
              <button
                type="button"
                className="smallBtn ghostBtn"
                onClick={() => setEditing("")}
              >
                Cancel
              </button>
            </form>
          ) : (
            <>
              <span>
                {r.name}
                {detail && <small> {detail(r)}</small>}
                {!r.is_active && <small> Off</small>}
              </span>
              <span>
                <button
                  className="smallBtn ghostBtn"
                  onClick={() => {
                    setEditing(r.id);
                    setName(r.name);
                  }}
                >
                  Rename
                </button>
                <button
                  className="smallBtn ghostBtn"
                  onClick={() =>
                    void save(
                      {
                        kind,
                        ...extra(r),
                        id: r.id,
                        name: r.name,
                        is_active: !r.is_active,
                      },
                      r.name +
                        (r.is_active ? " switched off." : " switched on."),
                    )
                  }
                >
                  {r.is_active ? "Switch off" : "Switch on"}
                </button>
              </span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

function Lists({ page, save }: { page: Page; save: Save }) {
  const cats = [...new Set(page.lists.map((i) => i.category))];
  const [cat, setCat] = useState(cats[0] ?? "");
  const [name, setName] = useState("");
  return (
    <section aria-label="Lists">
      <h2>
        Lists{" "}
        <small>
          The choices in the dropdowns. Switching one off hides it; old records
          keep it.
        </small>
      </h2>
      <div className="setCard">
        <span className="ahPick">
          List
          <Select
            label="List"
            value={cat}
            onChange={setCat}
            options={cats.map((c) => [c, words(c)] as const)}
          />
        </span>
        <Rows
          rows={page.lists.filter((i) => i.category === cat)}
          save={save}
          kind="list_item"
          extra={() => ({ category: cat })}
        />
        <form
          className="setAdd"
          aria-label="Add a choice"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await save(
                { kind: "list_item", category: cat, name },
                name + " added.",
              )
            )
              setName("");
          }}
        >
          <input
            aria-label="New choice"
            placeholder="New choice"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
          <button className="primaryBtn">Add</button>
        </form>
      </div>
    </section>
  );
}

function Samples({ page, save }: { page: Page; save: Save }) {
  const [name, setName] = useState("");
  const [campaign, setCampaign] = useState("estimating");
  return (
    <section aria-label="Sample sets">
      <h2>
        Sample sets{" "}
        <small>What a BDE can pick when logging samples sent.</small>
      </h2>
      <div className="setCard">
        <Rows
          rows={page.sample_sets}
          save={save}
          kind="sample_set"
          extra={(r) => ({
            campaign: r.campaign ?? "",
            trades: r.trades ?? [],
            file_link: r.file_link ?? "",
          })}
          detail={(r) => (r.campaign ? words(r.campaign) : "Both campaigns")}
        />
        <form
          className="setAdd"
          aria-label="Add a sample set"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await save(
                { kind: "sample_set", name, campaign, trades: [] },
                name + " added.",
              )
            )
              setName("");
          }}
        >
          <input
            aria-label="New sample set"
            placeholder="New sample set"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
          <Select
            label="Campaign"
            value={campaign}
            onChange={setCampaign}
            options={campaignOptions}
          />
          <button className="primaryBtn">Add</button>
        </form>
      </div>
    </section>
  );
}

function Audit({ page }: { page: Page }) {
  const what: Record<string, string> = {
    templates: "Template",
    cadences: "Follow-up timing",
    users: "Person",
    settings: "Settings",
    commission_rules: "Commission rule",
    picklist_items: "List choice",
    payments: "Payment",
    companies: "Company",
    deals: "Job",
  };
  const lists: Record<string, string> = {
    companies: "Companies",
    contacts: "Contacts",
    jobs: "Jobs",
    payments: "Payments",
    followups: "Open follow-ups",
    report_funnel: "Funnel report",
    report_activity: "Activity report",
    report_discipline: "Follow-up discipline report",
    report_money: "Money report",
    report_time_in_stage: "Time in stage report",
    report_loss: "Loss reasons report",
  };
  const did: Record<string, string> = {
    insert: "added",
    invite: "invited",
    update: "changed",
    delete: "removed",
  };
  return (
    <section aria-label="Audit log">
      <h2>
        Audit log <small>The last 100 sensitive changes.</small>
      </h2>
      {page.audit.length ? (
        <table className="records ahTable">
          <thead>
            <tr>
              <th>When, PKT</th>
              <th>Who</th>
              <th>What</th>
            </tr>
          </thead>
          <tbody>
            {page.audit.map((a) => (
              <tr key={a.id}>
                <td>
                  {new Date(a.at)
                    .toLocaleString("en-GB", {
                      timeZone: "Asia/Karachi",
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      hour: "numeric",
                      minute: "2-digit",
                      hour12: true,
                    })
                    .replace(/\b(am|pm)\b/, (m) => m.toUpperCase())}
                </td>
                <td>{a.actor}</td>
                <td>
                  {a.action === "export"
                    ? (lists[a.entity] ?? words(a.entity)) + " exported"
                    : (what[a.entity] ?? words(a.entity)) +
                      " " +
                      (did[a.action] ?? a.action) +
                      (a.label ? ": " + a.label : "")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>No changes yet.</p>
      )}
    </section>
  );
}

export function AdminSettings({
  call,
  invite,
  sendLink,
}: { call: CompanyCall } & Pick<WorkspaceAPI, "invite" | "sendLink">) {
  const [page, setPage] = useState<Page | null>(null);
  const [more, setMore] = useState<More | null>(null);
  const [tab, setTab] = useState("users");
  const [targetMonth, setTargetMonth] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rev, setRev] = useState(0);
  const load = useCallback(
    () =>
      Promise.all([call("settings-page", {}), call("settings-more", {})])
        .then(([r, m]) => {
          setPage(r as Page);
          setMore(m as More);
        })
        .catch((e) => setError(message(e))),
    [call],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const save: Save = async (p, done, route = "settings-admin") => {
    setError("");
    setNotice("");
    try {
      await call(route, p);
      await load();
      setRev((n) => n + 1);
      setNotice(done);
      window.dispatchEvent(new Event("crm-live"));
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    }
  };
  if (!page)
    return error ? (
      <p role="alert">{error}</p>
    ) : (
      <p role="status" className="loadingLine">
        Loading settings...
      </p>
    );
  return (
    <div className="adminSettings">
      <nav aria-label="Settings sections">
        {sections.map(([group, items]) => (
          <div key={group}>
            <small>{group}</small>
            {items.map(([k, label]) => (
              <button
                key={k}
                aria-current={tab === k || undefined}
                onClick={() => {
                  setTab(k);
                  setNotice("");
                  setError("");
                }}
              >
                {label}
              </button>
            ))}
          </div>
        ))}
      </nav>
      {/* The forms take their starting values from the page, so they remount after each save. */}
      <div key={rev} className="setBody">
        {error && <p role="alert">{error}</p>}
        {notice && (
          <p className="workNotice" role="status">
            {notice}
          </p>
        )}
        {tab === "users" && (
          <Users
            page={page}
            save={save}
            admin={{
              invite,
              sendLink,
              reload: load,
              say: (text, bad) => {
                setRev((n) => n + 1);
                setNotice(bad ? "" : text);
                setError(bad ? text : "");
              },
            }}
          />
        )}
        {tab === "targets" && (
          <Targets
            page={page}
            save={save}
            call={call}
            picked={targetMonth}
            pick={setTargetMonth}
          />
        )}
        {tab === "templates" && more && (
          <TemplateEditor more={more} save={save} />
        )}
        {tab === "timings" && more && <Timings more={more} save={save} />}
        {tab === "export" && <Export call={call} reload={() => void load()} />}
        {tab === "backups" && more && <Backups more={more} />}
        {tab === "commission" && <Commission page={page} save={save} />}
        {tab === "stages" && <Stages page={page} save={save} />}
        {tab === "lists" && <Lists page={page} save={save} />}
        {tab === "samples" && <Samples page={page} save={save} />}
        {tab === "audit" && <Audit page={page} />}
      </div>
    </div>
  );
}
