"use client";
import { Select, PickField } from "./Controls";
import { useCallback, useEffect, useState } from "react";
import {
  Columns,
  LockSimple,
  MagnifyingGlass,
  Plus,
  SlidersHorizontal,
} from "@phosphor-icons/react";
import { CompanyRecord } from "./CompanyRecord";
import { Field, Prospect } from "./CompanyForms";
import { Modal } from "./Command";
import type { Profile } from "../lib/workspace";
import {
  dateLabel,
  dueLabel,
  localTime,
  message,
  words,
  type Company,
  type CompanyCall,
  type Directory,
  type Payload,
} from "../lib/companies";
const views = [
  "My companies",
  "All companies",
  "Pool",
  "Clients",
  "Nurture",
  "Not a fit",
  "Recently added",
  "No next step",
];
const headers: Record<string, string> = {
  ref: "Ref",
  name: "Company",
  owner: "Owner",
  display_stage: "Stage",
  temperature: "Temperature",
  trades: "Trades",
  state: "State",
  timezone: "Their time",
  next_step: "Next step",
  last_touch_at: "Last touch",
  samples_sent_at: "Samples sent",
  open_deals: "Open deals",
  paid: "Paid to date",
  source: "Source",
};
const defaults = [
  "ref",
  "name",
  "owner",
  "display_stage",
  "temperature",
  "state",
  "next_step",
];
const usd = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    n,
  );
function value(c: Company, k: string) {
  switch (k) {
    case "trades":
      return c.trades.join(", ");
    case "timezone":
      return localTime(c.timezone);
    case "paid":
      return c.paid === null ? "" : usd(c.paid);
    case "samples_sent_at":
    case "last_touch_at":
      return c[k] ? dateLabel(c[k]) : "";
    case "temperature":
    case "display_stage":
      return words(c[k]);
    case "next_step":
      return c.next_step ?? "";
    default:
      return String(c[k as keyof Company] ?? "");
  }
}
function filterRows(c: Company, f: Record<string, string>, profile: Profile) {
  const own = c.owner_id === profile.id;
  const day = 86400000;
  if (
    (f.base === "My companies" && !own) ||
    (f.base === "Pool" && c.owner_id) ||
    (f.base === "Clients" && c.lifecycle !== "client") ||
    (f.base === "Nurture" && c.lifecycle !== "nurture") ||
    (f.base === "Not a fit" && c.lifecycle !== "not_a_fit") ||
    (f.base === "Recently added" &&
      Date.now() - Date.parse(c.created_at) > 7 * day) ||
    (f.base === "No next step" &&
      (c.due || ["do_not_contact", "not_a_fit"].includes(c.lifecycle)))
  )
    return false;
  if (
    f.q &&
    ![c.name, c.ref, c.city, c.owner, ...c.trades].some((x) =>
      x?.toLowerCase().includes(f.q.toLowerCase()),
    )
  )
    return false;
  for (const k of [
    "owner",
    "display_stage",
    "temperature",
    "lifecycle",
    "state",
    "source",
  ] as const)
    if (f[k] && c[k] !== f[k]) return false;
  return (
    (!f.trade || c.trades.includes(f.trade)) &&
    (!f.campaign || c.campaigns.includes(f.campaign)) &&
    (!f.deal || c.open_deals > 0 === (f.deal === "Yes")) &&
    (!f.overdue || !!c.late === (f.overdue === "Yes")) &&
    (!f.days ||
      !c.last_touch_at ||
      Date.now() - Date.parse(c.last_touch_at) > Number(f.days) * day)
  );
}
export function Companies({
  profile,
  execute,
  route,
}: {
  profile: Profile;
  execute: CompanyCall;
  route: string;
}) {
  const call = useCallback(
    async (action: string, p: Payload) => {
      const r = await execute(action, p);
      if (r && typeof r === "object" && "failure" in r)
        throw Error(String(r.failure));
      return r;
    },
    [execute],
  );
  const [dir, setDir] = useState<Directory | null>(null),
    [error, setError] = useState(""),
    [rev, setRev] = useState(0),
    [f, setF] = useState<Record<string, string>>({
      base: profile.role === "bde" ? "My companies" : "All companies",
    }),
    [view, setView] = useState(""),
    // A BDE's companies are all their own (decision 109), so Owner starts hidden; Columns adds it back.
    [cols, setCols] = useState(
      profile.role === "bde" ? defaults.filter((k) => k !== "owner") : defaults,
    ),
    [widths, setWidths] = useState<Record<string, number>>({}),
    [open, setOpen] = useState(""),
    [sort, setSort] = useState({ key: "name", asc: true }),
    [selected, setSelected] = useState<string[]>([]),
    [action, setAction] = useState("temperature"),
    [fault, setFault] = useState(""),
    [busy, setBusy] = useState(false);
  const [meta, setMeta] = useState<Directory | null>(null);
  const refresh = () => setRev((n) => n + 1);
  // A record opens by fetching that one company (QA items 1 and 22); the list loads only when
  // it is shown. The list's choices (samples, sources, views) are kept for the whole visit.
  const isRecord = !!route && route !== "new";
  useEffect(() => {
    if (isRecord) return;
    let alive = true;
    call("directory", {})
      .then((d) => {
        if (alive) {
          setDir(d as Directory);
          setMeta(d as Directory);
          setError("");
        }
      })
      .catch((e) => {
        if (alive) setError(message(e));
      });
    return () => {
      alive = false;
    };
  }, [call, rev, isRecord]);
  useEffect(() => {
    if (!isRecord || meta) return;
    let alive = true;
    call("directory-meta", {})
      .then((d) => {
        if (alive) setMeta(d as Directory);
      })
      .catch((e) => {
        if (alive) setError(message(e));
      });
    return () => {
      alive = false;
    };
  }, [call, isRecord, meta]);
  if (error)
    return (
      <p role="alert">
        {error}{" "}
        <button
          onClick={() => {
            setError("");
            setMeta(null);
            refresh();
          }}
        >
          Try again
        </button>
      </p>
    );
  if (isRecord)
    return meta ? (
      <CompanyRecord
        key={route}
        id={route}
        initial={dir?.rows.find((c) => c.id === route) ?? null}
        dir={meta}
        call={call}
        profile={profile}
      />
    ) : (
      <p role="status" className="loadingLine">
        Loading company record...
      </p>
    );
  if (!dir)
    return (
      <p role="status" className="loadingLine">
        Loading companies...
      </p>
    );
  const newest =
    f.base === "Recently added" && !view && sort.key === "name" && sort.asc;
  const rows = dir.rows
    .filter((c) => filterRows(c, f, profile))
    .sort((a, b) =>
      newest
        ? b.created_at.localeCompare(a.created_at)
        : value(a, sort.key).localeCompare(value(b, sort.key), undefined, {
            numeric: true,
          }) * (sort.asc ? 1 : -1),
    );
  function setFilter(k: string, v: string) {
    setF((p) => ({ ...p, [k]: v }));
    setSelected([]);
    setView("");
  }
  const facet = (k: keyof Company) =>
    [
      ...new Set(dir.rows.map((c) => String(c[k] ?? "")).filter(Boolean)),
    ].sort();
  const filters: Record<string, [string, string[]]> = {
    owner: ["Owner", facet("owner")],
    display_stage: ["Stage", facet("display_stage")],
    lifecycle: ["Lifecycle", facet("lifecycle")],
    temperature: ["Temperature", ["hot", "warm", "cold"]],
    campaign: ["Campaign", ["estimating", "design"]],
    trade: ["Trade", dir.choices.trade ?? []],
    state: ["State", facet("state")],
    source: ["Source", dir.choices.source ?? []],
    deal: ["Has open deal", ["Yes", "No"]],
    overdue: ["Overdue", ["Yes", "No"]],
  };
  const chosen = rows.filter((c) => selected.includes(c.id));
  const mineView = dir.views.find(
    (v) => v.id === view && v.user_id === profile.id,
  );
  const visibleCols = cols.filter((k) => k in headers);
  function openPanel(k: string) {
    setFault("");
    setOpen(open === k ? "" : k);
  }
  return (
    <div className="coDirectory">
      <div className="coHeading">
        <div>
          <h2>Company directory</h2>
          <p>{dir.rows.length} companies in the workspace</p>
        </div>
        <button
          className="primaryBtn"
          onClick={() => (location.hash = "companies/new")}
        >
          <Plus size={15} /> New prospect <kbd>N</kbd>
        </button>
      </div>
      <div className="directoryToolbar">
        <label className="viewSelect">
          <span className="label">View</span>
          <Select
            label="Company view"
            value={view || f.base}
            options={[
              // A BDE sees only their own companies and the pool (decision 109), so "All" is not offered.
              ...views
                .filter((v) => profile.role !== "bde" || v !== "All companies")
                .map((v) => [v, v] as const),
              ...dir.views.map((v) => [v.id, v.name] as const),
            ]}
            onChange={(id) => {
              const v = dir.views.find((x) => x.id === id);
              setView(v?.id ?? "");
              setF(v?.filters ?? { base: id });
              if (v) {
                setCols(v.columns);
                setWidths(v.sort?.widths ?? {});
                setSort(v.sort?.order ?? { key: "name", asc: true });
              }
              setSelected([]);
            }}
          />
        </label>
        <label className="coSearch">
          <MagnifyingGlass size={15} />
          <input
            aria-label="Search companies"
            placeholder="Search companies"
            value={f.q ?? ""}
            onChange={(e) => setFilter("q", e.target.value)}
          />
        </label>
        <button onClick={() => openPanel("Filters")}>
          <SlidersHorizontal size={15} />
          Filters
        </button>
        <button onClick={() => openPanel("Columns")}>
          <Columns size={15} />
          Columns
        </button>
        <button onClick={() => openPanel("Save view")}>Save view</button>
        {mineView && (
          <>
            <button onClick={() => openPanel("Rename view")}>
              Rename view
            </button>
            <button onClick={() => openPanel("Delete view")}>
              Delete view
            </button>
          </>
        )}
      </div>
      {open === "Filters" && (
        <div className="coFilters coForm">
          {Object.entries(filters).map(([k, [label, opts]]) => (
            <label key={k}>
              {label}
              <Select
                label={label}
                value={f[k] ?? ""}
                onChange={(v) => setFilter(k, v)}
                options={[
                  ["", "Any"] as const,
                  ...opts.map((x) => [x, words(x)] as const),
                ]}
              />
            </label>
          ))}
          <label>
            Last touch older than (days)
            <input
              type="number"
              min={0}
              value={f.days ?? ""}
              onChange={(e) => setFilter("days", e.target.value)}
            />
          </label>
          <button
            onClick={() => {
              setF({ base: f.base });
              setView("");
              setSelected([]);
            }}
          >
            Clear filters
          </button>
        </div>
      )}
      {open === "Columns" && (
        <div className="coFilters colsPicker">
          {Object.entries(headers).map(([k, v]) => (
            <div key={k}>
              <label>
                <input
                  type="checkbox"
                  aria-label={"Show " + v + " column"}
                  disabled={k === "name"}
                  checked={cols.includes(k)}
                  onChange={(e) =>
                    setCols(
                      e.target.checked
                        ? [...cols, k]
                        : cols.filter((c) => c !== k),
                    )
                  }
                />
                {v}
              </label>
              <input
                type="number"
                min={70}
                max={700}
                step={10}
                aria-label={v + " column width"}
                value={widths[k] ?? (k === "name" ? 240 : 135)}
                onChange={(e) =>
                  setWidths({
                    ...widths,
                    [k]: Math.max(70, Math.min(700, Number(e.target.value))),
                  })
                }
              />
            </div>
          ))}
        </div>
      )}
      {chosen.length > 0 && (
        <div className="selectionStrip">
          <b>{chosen.length} selected</b>
          <button onClick={() => openPanel("Update selected")}>
            Update selected
          </button>
          <button onClick={() => setSelected([])}>Clear selection</button>
        </div>
      )}
      <div className="tableFrame">
        <table className="companyTable">
          <thead>
            <tr>
              <th scope="col">
                <input
                  type="checkbox"
                  aria-label="Select editable companies"
                  checked={
                    !!chosen.length &&
                    rows.filter(
                      (c) =>
                        profile.role !== "bde" || c.owner_id === profile.id,
                    ).length === chosen.length
                  }
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? rows
                            .filter(
                              (c) =>
                                profile.role !== "bde" ||
                                c.owner_id === profile.id,
                            )
                            .map((c) => c.id)
                        : [],
                    )
                  }
                />
              </th>
              {visibleCols.map((k) => (
                <th
                  key={k}
                  scope="col"
                  aria-sort={
                    sort.key === k
                      ? sort.asc
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                  style={{
                    minWidth:
                      widths[k] ??
                      (k === "name"
                        ? 194
                        : k === "next_step"
                          ? 180
                          : undefined),
                  }}
                >
                  <button
                    onClick={() =>
                      setSort({ key: k, asc: k !== sort.key || !sort.asc })
                    }
                  >
                    {headers[k]}
                    {sort.key === k ? (sort.asc ? " ↑" : " ↓") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const owned = profile.role !== "bde" || c.owner_id === profile.id;
              return (
                <tr key={c.id}>
                  <td>
                    {owned ? (
                      <input
                        type="checkbox"
                        aria-label={"Select " + c.name}
                        checked={selected.includes(c.id)}
                        onChange={(e) =>
                          setSelected(
                            e.target.checked
                              ? [...selected, c.id]
                              : selected.filter((i) => i !== c.id),
                          )
                        }
                      />
                    ) : (
                      <LockSimple size={14} aria-label="Read-only" />
                    )}
                  </td>
                  {visibleCols.map((k) => (
                    <td
                      key={k}
                      className={
                        ["ref", "timezone", "paid", "state"].includes(k)
                          ? "mono"
                          : ""
                      }
                    >
                      {k === "name" ? (
                        <a href={"#companies/" + c.id}>{c.name}</a>
                      ) : k === "display_stage" || k === "temperature" ? (
                        <span className="cellTag" data-tag={c[k]}>
                          {value(c, k)}
                        </span>
                      ) : k === "next_step" ? (
                        <>
                          <span>
                            {c.next_step ||
                              (c.due ? (
                                <span className="quiet">
                                  <LockSimple
                                    size={12}
                                    aria-label="Owner only"
                                  />{" "}
                                  Owner only
                                </span>
                              ) : (
                                "None scheduled"
                              ))}
                          </span>
                          {c.due && (
                            <small className={c.late ? "lateText" : ""}>
                              {dueLabel(c.due, owned ? c.due_at : null)}
                            </small>
                          )}
                        </>
                      ) : (
                        value(c, k)
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <div className="coEmpty">
          <h3>No matching companies</h3>
          <p>Choose another view or adjust your filters.</p>
        </div>
      )}
      <div className="tableFoot">
        {rows.length} {rows.length === 1 ? "company" : "companies"} shown
      </div>
      {route === "new" && (
        <Prospect
          dir={dir}
          profile={profile}
          call={call}
          refresh={refresh}
          close={() => (location.hash = "companies")}
        />
      )}
      {(open === "Rename view" || open === "Delete view") && mineView && (
        <Modal title={open} close={() => setOpen("")}>
          <form
            className="coForm editForm"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const name = String(
                new FormData(e.currentTarget).get("name") ?? "",
              );
              setBusy(true);
              try {
                await call(
                  open === "Rename view" ? "view-rename" : "view-delete",
                  { id: mineView.id, name },
                );
                if (open === "Delete view") {
                  setView("");
                  setF({
                    base:
                      profile.role === "bde" ? "My companies" : "All companies",
                  });
                }
                setOpen("");
                refresh();
              } catch (e) {
                setFault(message(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {open === "Rename view" ? (
              <Field
                label="View name"
                name="name"
                required
                initial={mineView.name}
              />
            ) : (
              <p>
                Delete the view <b>{mineView.name}</b>? The companies in it stay
                as they are.
              </p>
            )}
            {fault && <p role="alert">{fault}</p>}
            <button className="primaryBtn" disabled={busy}>
              {open === "Rename view" ? "Rename" : "Delete view"}
            </button>
          </form>
        </Modal>
      )}
      {(open === "Save view" || open === "Update selected") && (
        <Modal title={open} close={() => setOpen("")}>
          <form
            className="coForm editForm"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const fd = new FormData(e.currentTarget);
              setBusy(true);
              try {
                if (open === "Save view") {
                  const id = await call("view", {
                    name: fd.get("name"),
                    columns: cols,
                    filters: f,
                    sort: { widths, order: sort },
                  });
                  setView(String(id));
                } else {
                  await call(action, {
                    ids: chosen.map((c) => c.id),
                    value: fd.get("value"),
                  });
                  setSelected([]);
                }
                setOpen("");
                refresh();
              } catch (e) {
                setFault(message(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {open === "Save view" ? (
              <Field label="View name" name="name" required />
            ) : (
              <>
                <label>
                  Action
                  <Select
                    label="Action"
                    value={action}
                    onChange={setAction}
                    options={[
                      ["temperature", "Change temperature"] as const,
                      ...(profile.role !== "bde"
                        ? [["cadence", "Start cadence"] as const]
                        : []),
                      ["snooze", "Snooze next step"] as const,
                      ["nurture", "Move to nurture"] as const,
                      ...(profile.role !== "bde"
                        ? [["reassign", "Reassign or return to pool"] as const]
                        : []),
                    ]}
                  />
                </label>
                {action === "cadence" ? (
                  <label>
                    Cadence
                    <PickField
                      label="Cadence"
                      name="value"
                      required
                      initial={dir.cadences[0]?.key}
                      options={dir.cadences.map(
                        (x) => [x.key, x.name] as const,
                      )}
                    />
                  </label>
                ) : action === "reassign" ? (
                  <label>
                    New owner
                    <PickField
                      label="New owner"
                      name="value"
                      options={[
                        ["", "Return to pool"] as const,
                        ...dir.staff.map((p) => [p.id, p.name] as const),
                      ]}
                    />
                  </label>
                ) : action === "temperature" ? (
                  <Field
                    key={action}
                    name="value"
                    label="Temperature"
                    items={["hot", "warm", "cold"]}
                    required
                  />
                ) : (
                  <Field
                    key={action}
                    name="value"
                    label={action === "snooze" ? "Due date" : "Nurture reason"}
                    type={action === "snooze" ? "date" : "text"}
                    required
                  />
                )}
              </>
            )}
            {fault && <p role="alert">{fault}</p>}
            <button className="primaryBtn" disabled={busy}>
              {open === "Save view" ? "Save view" : "Apply changes"}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
