"use client";
import { ToggleField } from "./Controls";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CaretDoubleLeft,
  CaretDoubleRight,
  CopySimple,
  EnvelopeSimple,
  LockSimple,
  Phone,
} from "@phosphor-icons/react";
import { Cadence, Timeline, WorkLog } from "./WorkLog";
import type { Pending } from "../lib/logging";
import { StageDialog, StageLadder } from "./StageLadder";
import {
  AdminDialog,
  JobPayments,
  RedlineBox,
  type AdminMove,
} from "./AdminActions";
import {
  activeJob,
  dayLabel,
  moveLabels,
  nextMove,
  openJobs,
  type Job,
  type Move,
} from "../lib/stages";
import { Modal } from "./Command";
import { Campaigns, Field, formValues } from "./CompanyForms";
import { callableNow } from "../lib/time";
import {
  dateLabel,
  dueLabel,
  localTime,
  phoneLabel,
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
/** A small menu that closes on Escape, a click outside, or once something is picked (QA item 20). */
function MoreMenu({
  items,
}: {
  items: readonly (readonly [string, () => void])[];
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        box.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  if (!items.length) return null;
  return (
    <div className="moreMenu" ref={box}>
      <button
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        More
      </button>
      {open && (
        <div role="menu">
          {items.map(([label, run]) => (
            <button
              role="menuitem"
              key={label}
              onClick={() => {
                setOpen(false);
                run();
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
/** "This matches Hale Roofing (EP-0042)": a button that opens EP-0042. */
function MatchLink({ text, call }: { text: string; call: CompanyCall }) {
  const ref = text.match(/\((EP-\d+)\)/)?.[1];
  if (!ref) return null;
  return (
    <button
      type="button"
      className="linkButton"
      onClick={async () => {
        const hits = (await call("search", { term: ref })) as {
          kind: string;
          ref: string;
          company_id: string;
        }[];
        const hit = Array.isArray(hits)
          ? hits.find((h) => h.kind === "Company" && h.ref === ref)
          : null;
        if (hit) location.hash = "companies/" + hit.company_id;
      }}
    >
      Open {ref}
    </button>
  );
}
function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="coFacts">
      {rows
        .filter(([, v]) => !!v)
        .map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}
type Page = { row: Company | null; detail: Detail };
export function CompanyRecord({
  id,
  initial,
  dir,
  profile,
  call,
}: {
  id: string;
  initial: Company | null;
  dir: Directory;
  profile: Profile;
  call: CompanyCall;
}) {
  const [c, setC] = useState<Company | null>(initial),
    [missing, setMissing] = useState(false),
    [pending, setPending] = useState<Pending>(null);
  const [detail, setDetail] = useState<Detail | null>(null),
    [edit, setEdit] = useState(""),
    [person, setPerson] = useState<Person | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [formError, setFormError] = useState(""),
    [busy, setBusy] = useState(false),
    [rev, setRev] = useState(0),
    [stageMove, setStageMove] = useState<{
      move: Move;
      job: Job | null;
    } | null>(null);
  const [adminMove, setAdminMove] = useState<AdminMove | null>(null);
  const [redline, setRedline] = useState(false);
  const [workingDeal, setWorkingDeal] = useState<string | null | undefined>(
    undefined,
  );
  // PLAN-V2 D9: the left column (people, discovery, facts) can fold away so the
  // composer and timeline get the width. Remembered on this computer; "[" toggles it.
  const [sideHidden, setSideHidden] = useState(() => {
    try {
      return localStorage.getItem("record-side") === "hidden";
    } catch {
      return false;
    }
  });
  function toggleSide() {
    setSideHidden((h) => {
      try {
        localStorage.setItem("record-side", h ? "shown" : "hidden");
      } catch {}
      return !h;
    });
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (
        e.key !== "[" ||
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      if (t.closest("input,textarea,select,[contenteditable],dialog")) return;
      e.preventDefault();
      toggleSide();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  // A paused payment chase is not the first follow-up offered (QA item 10).
  const task =
    detail?.tasks?.find((f) => f.deal_id === workingDeal) ??
    detail?.tasks?.find((f) => !f.pending_payment) ??
    detail?.tasks?.[0];
  const canEdit = !!c && (profile.role !== "bde" || profile.id === c.owner_id);
  // The header row and the whole record arrive in one call.
  useEffect(() => {
    let active = true;
    call("company-page", { company: id })
      .then((x) => {
        if (!active) return;
        const page = x as Page | null;
        if (!page?.row) {
          setMissing(true);
          return;
        }
        setC(page.row);
        setDetail(page.detail);
        setError("");
      })
      .catch((e) => {
        if (active) setError(message(e));
      });
    return () => {
      active = false;
    };
  }, [id, call, rev]);
  async function reloadPage() {
    const page = (await call("company-page", { company: id })) as Page | null;
    if (page?.row) {
      setC(page.row);
      setDetail(page.detail);
    }
  }
  const info = detail?.stage;
  const job = info ? activeJob(info.jobs) : null;
  function openMove(move: Move, j: Job | null) {
    if (move === "samples") {
      // Samples are logged in the composer, which moves the stage on its own.
      const tab = [
        ...document.querySelectorAll<HTMLButtonElement>(".workTabs button"),
      ].find((b) => b.textContent?.trim() === "Samples");
      tab?.click();
      tab?.focus();
      return;
    }
    // A new dialog clears the last "saved" line, so it never sits beside a new error (R4).
    setNotice("");
    setStageMove({ move, job: j });
  }
  // D records a new set of plans from anywhere on the record.
  useEffect(() => {
    if (!canEdit || !info) return;
    function key(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (e.key.toLowerCase() !== "d" || e.ctrlKey || e.metaKey || e.altKey)
        return;
      if (t.closest("input,textarea,select,[contenteditable],dialog")) return;
      e.preventDefault();
      setNotice("");
      setStageMove({ move: "plans", job: null });
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [canEdit, info]);
  // R opens the redline box for an admin.
  const adminRole = profile.role !== "bde";
  useEffect(() => {
    if (!adminRole) return;
    function key(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (e.key.toLowerCase() !== "r" || e.ctrlKey || e.metaKey || e.altKey)
        return;
      if (t.closest("input,textarea,select,[contenteditable],dialog")) return;
      e.preventDefault();
      setNotice("");
      setRedline(true);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [adminRole]);
  function start(action: string, p: Person | null = null) {
    setPerson(p);
    setFormError("");
    setEdit(action);
  }
  async function change(action: string, p: Record<string, unknown>) {
    if (busy || !c) return;
    setBusy(true);
    setFormError("");
    try {
      await call(action, { company: c.id, ...p });
      setEdit("");
      setNotice(
        action === "ask" ? "Ownership request sent to management." : "Saved.",
      );
      setRev((n) => n + 1);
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
  if (missing)
    return (
      <div className="inlineState">
        This company record is not available. It may have been removed, or it
        belongs to another BDE. <a href="#companies">Back to companies</a>
      </div>
    );
  if (!c)
    return error ? (
      <p role="alert">
        {error} <button onClick={() => setRev((n) => n + 1)}>Try again</button>
      </p>
    ) : (
      <p role="status" className="loadingLine">
        Loading company record...
      </p>
    );
  const isAdmin = profile.role !== "bde";
  const adminDone = (n: string) => {
    setAdminMove(null);
    setNotice(n);
    setRev((x) => x + 1);
    window.dispatchEvent(new Event("crm-live"));
  };
  const due = pending?.due ?? c.due,
    nextText = pending?.next ?? c.next_step,
    closed = c.lifecycle === "not_a_fit" || c.lifecycle === "do_not_contact",
    wonJobs = info?.jobs.filter((j) => j.stage === "won").length ?? 0;
  // The company's next step is its earliest open follow-up. When that one is a payment chase
  // waiting for a manager's check, the box says the chase is paused (R5).
  const earliest = [...(detail?.tasks ?? [])].sort(
    (a, b) =>
      a.due.localeCompare(b.due) ||
      (a.due_at ?? "￿").localeCompare(b.due_at ?? "￿"),
  )[0];
  const chasePaused = !pending && !!earliest?.pending_payment;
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
            <span>
              {[words(c.company_type), ...c.trades].filter(Boolean).join(" / ")}
            </span>
            <span>{[c.city, c.state].filter(Boolean).join(", ")}</span>
            {c.website && <span>{c.website}</span>}
          </div>
        </div>
        {canEdit ? (
          <div className="workButtons">
            {isAdmin && (
              <button className="redlineBtn" onClick={() => setRedline(true)}>
                Add redline <kbd>R</kbd>
              </button>
            )}
            <button onClick={() => start("facts")}>Edit company</button>
            {isAdmin && closed && (
              <button
                onClick={() =>
                  setAdminMove({
                    kind: "reopen_company",
                    company: c.id,
                    name: c.name,
                  })
                }
              >
                Reopen company
              </button>
            )}
            {info && !closed && (
              <button onClick={() => openMove("plans", null)}>
                Record plans <kbd>D</kbd>
              </button>
            )}
            {info && (
              <MoreMenu
                items={[
                  ...(job &&
                  (job.stage === "plans_received" || job.stage === "price_sent")
                    ? [
                        [
                          "Mark " + job.name + " lost",
                          () => openMove("lost", job),
                        ] as const,
                      ]
                    : []),
                  ...(["nurture", "not_a_fit", "do_not_contact"] as const)
                    .filter(
                      (m) => m !== c.lifecycle && !(m === "nurture" && closed),
                    )
                    .map(
                      (m) => [moveLabels[m], () => openMove(m, null)] as const,
                    ),
                ]}
              />
            )}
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
      <div className="coLedger" data-stage={c.display_stage}>
        {[
          ["Owner", c.owner],
          [
            "Stage",
            words(c.display_stage).replace(/^\w/, (x) => x.toUpperCase()),
          ],
          ["Temperature", words(c.temperature)],
          ["Source", c.source ?? ""],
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
            due
              ? dueLabel(due, pending || !canEdit ? null : c.due_at)
              : "None scheduled",
          ],
          // QA item 29: count won jobs only; a lost job is not a paid-for job.
          ...(c.paid === null
            ? []
            : [
                [
                  "Paid to date",
                  money(c.paid) +
                    (wonJobs
                      ? ", " +
                        wonJobs +
                        (wonJobs === 1 ? " won job" : " won jobs")
                      : ""),
                ],
              ]),
        ].map(([k, v]) => (
          <div
            key={k}
            className={
              k === "Next step" && due
                ? c.late && !pending
                  ? "dueCell lateCell"
                  : "dueCell"
                : ""
            }
          >
            <small>{k}</small>
            {v ? (
              <strong title={k === "Next step" ? (nextText ?? "") : v}>
                {v}
              </strong>
            ) : canEdit ? (
              <button className="addFact" onClick={() => start("facts")}>
                Add
              </button>
            ) : (
              <strong className="quiet">Not set</strong>
            )}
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
          {info && (
            <StageLadder info={info} canEdit={canEdit} open={openMove} />
          )}
          <div className={"recordGrid" + (sideHidden ? " sideHidden" : "")}>
            {sideHidden ? (
              <button
                className="sideRail"
                aria-expanded={false}
                aria-controls="record-side"
                aria-label="Show people, discovery and facts"
                title="Show people, discovery and facts ( [ )"
                onClick={toggleSide}
              >
                <CaretDoubleRight size={14} weight="bold" aria-hidden />
                <span>
                  People <b>{detail.people.length}</b>, discovery, facts
                </span>
              </button>
            ) : (
              <div id="record-side">
                <section>
                  <div className="sectionHead">
                    <h3>
                      People <small>{detail.people.length}</small>
                    </h3>
                    <span className="headActions">
                      {canEdit && (
                        <button onClick={() => start("contact")}>Add</button>
                      )}
                      <button
                        className="sideHide"
                        aria-expanded={true}
                        aria-controls="record-side"
                        aria-label="Hide people, discovery and facts"
                        title="Hide this column ( [ )"
                        onClick={toggleSide}
                      >
                        <CaretDoubleLeft size={13} weight="bold" aria-hidden />
                      </button>
                    </span>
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
                              <a href={prefix + v}>
                                {prefix === "tel:" ? phoneLabel(v) : v}
                              </a>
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
                      <ToggleField
                        label="Objections"
                        name="objections"
                        initial={c.objections}
                        options={(dir.choices.objection ?? []).map(
                          (x) => [x, x] as const,
                        )}
                      />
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
                          .map(([k, v]): [string, string] => [
                            v,
                            c.discovery[k],
                          ]),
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
            )}
            <div>
              {canEdit && task && (
                // The last "saved" line clears as soon as the next edit starts (QA item 19).
                <div
                  className="composerWrap"
                  onKeyDownCapture={() => notice && setNotice("")}
                  onPointerDownCapture={() => notice && setNotice("")}
                >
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
                    pending={setPending}
                    saved={async (s) => {
                      setWorkingDeal(task.deal_id);
                      setNotice(s);
                      try {
                        await reloadPage();
                      } finally {
                        setPending(null);
                        // Today, the sidebar count and the callback banner update now (QA item 50).
                        window.dispatchEvent(new Event("crm-live"));
                      }
                    }}
                  />
                </div>
              )}
              {notice && (
                <p className="workNotice" role="status">
                  {notice}
                </p>
              )}
              {redline && isAdmin && (
                <RedlineBox
                  company={c.id}
                  owner={c.owner_id === profile.id ? null : (c.owner ?? null)}
                  jobs={info?.jobs.filter((j) => j.stage !== "lost") ?? []}
                  call={call}
                  close={() => setRedline(false)}
                  done={(n) => {
                    setRedline(false);
                    adminDone(n);
                  }}
                />
              )}
              <Timeline
                entries={
                  pending?.entry
                    ? [pending.entry, ...detail.history]
                    : detail.history
                }
                resolve={
                  canEdit
                    ? async (id) => {
                        try {
                          await call("redline", { kind: "resolve", id });
                          adminDone("Redline resolved.");
                        } catch (err) {
                          setNotice(message(err));
                        }
                      }
                    : undefined
                }
              />
            </div>
            <div>
              <section>
                <div className="sectionHead">
                  <h3>
                    Jobs <small>{c.jobs}</small>
                  </h3>
                </div>
                {info?.jobs.map((d) => {
                  const open = openJobs([d]).length > 0;
                  const m = open ? nextMove(info, d) : null;
                  return (
                    <div className="dealSlab" data-stage={d.stage} key={d.id}>
                      <small>{d.ref}</small>
                      <strong>{d.name}</strong>
                      <Facts
                        rows={[
                          [
                            "Stage",
                            d.stage === "won"
                              ? d.payment_status === "paid"
                                ? "Paid"
                                : d.delivered_at
                                  ? "Delivered"
                                  : "Won"
                              : words(d.stage).replace(/^\w/, (x) =>
                                  x.toUpperCase(),
                                ),
                          ],
                          [
                            "Price",
                            d.price_amount ? money(d.price_amount) : "",
                          ],
                          [
                            "Bid due",
                            d.bid_due_date ? dayLabel(d.bid_due_date) : "",
                          ],
                          [
                            "Delivery",
                            d.delivery_date ? dayLabel(d.delivery_date) : "",
                          ],
                          ["Lost because", d.lost_reason ?? ""],
                        ]}
                      />
                      <JobPayments
                        job={d}
                        admin={isAdmin}
                        call={call}
                        remove={(p) =>
                          setAdminMove({
                            kind: "reject_payment",
                            payment: p,
                            job: d.name,
                          })
                        }
                        done={adminDone}
                      />
                      {isAdmin &&
                        !closed &&
                        (d.stage === "price_sent" ||
                          d.stage === "lost" ||
                          (d.stage === "won" && !d.payments?.length)) && (
                          <div className="dealActions adminActions">
                            <button
                              className="smallBtn ghostBtn"
                              onClick={() =>
                                setAdminMove({
                                  kind:
                                    d.stage === "price_sent"
                                      ? "move_back"
                                      : "reopen_job",
                                  job: d,
                                })
                              }
                            >
                              {d.stage === "price_sent"
                                ? "Move back to Plans received"
                                : "Reopen job"}
                            </button>
                          </div>
                        )}
                      {canEdit && (m || open) && (
                        <div className="dealActions">
                          {m && (
                            <button
                              className="smallBtn"
                              onClick={() => openMove(m, d)}
                            >
                              {moveLabels[m]}
                            </button>
                          )}
                          {(d.stage === "plans_received" ||
                            d.stage === "price_sent") && (
                            <button
                              className="smallBtn ghostBtn"
                              onClick={() => openMove("lost", d)}
                            >
                              Mark lost
                            </button>
                          )}
                          <button
                            className="smallBtn ghostBtn"
                            onClick={() => openMove("rename", d)}
                          >
                            Rename
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
                {!info?.jobs.length && (
                  <p>No job yet. When drawings arrive, record the plans.</p>
                )}
              </section>
              <section className="nextFollow">
                <div className="sectionHead">
                  <h3>Next follow-up</h3>
                  {info?.jobs.some((j) => j.stage === "plans_received") && (
                    <span className="priceTag">Price due</span>
                  )}
                </div>
                <p>
                  {chasePaused
                    ? "Payment chase paused. A manager is checking the payment."
                    : nextText ||
                      (canEdit ? "None scheduled" : "Visible to the owner")}
                </p>
                {due && !chasePaused && (
                  <small>{dueLabel(due, pending ? null : c.due_at)}</small>
                )}
                {chasePaused && <small>You can still log calls.</small>}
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
      {adminMove && (
        <AdminDialog
          move={adminMove}
          call={call}
          close={() => setAdminMove(null)}
          done={adminDone}
        />
      )}
      {stageMove && info && stageMove.move !== "samples" && (
        <StageDialog
          manager={profile.role !== "bde"}
          move={stageMove.move}
          job={stageMove.job}
          info={info}
          company={c.id}
          call={call}
          close={() => setStageMove(null)}
          done={(n) => {
            setStageMove(null);
            setNotice(n);
            setRev((x) => x + 1);
          }}
        />
      )}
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
            {formError && (
              <p role="alert">
                {formError} <MatchLink text={formError} call={call} />
              </p>
            )}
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
