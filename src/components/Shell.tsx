"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  CalendarCheck,
  Crosshair,
  Kanban,
  Buildings,
  FileText,
  Envelope,
  BookOpen,
  Gear,
  ChartBar,
  Monitor,
  Table,
  Bell,
  MagnifyingGlass,
  Sun,
  Moon,
  Keyboard,
  SignOut,
  Phone,
  ChatText,
} from "@phosphor-icons/react";
import { shiftDay } from "../lib/time";
import { Today } from "./Today";
import { ShiftReminders } from "./ShiftReminders";
import { Templates } from "./Templates";
import { Companies } from "./Companies";
import type { CompanyCall } from "../lib/companies";
import { Brand } from "./Brand";
import { Command, Modal } from "./Command";
import {
  pagesFor,
  slug,
  initials,
  type Workspace,
  type WorkspaceAPI,
  type Hit,
  type Preferences,
} from "../lib/workspace";
const icons = {
  Today: CalendarCheck,
  "Focus mode": Crosshair,
  Pipeline: Kanban,
  Companies: Buildings,
  Deals: FileText,
  Inbox: Envelope,
  Templates: BookOpen,
  Settings: Gear,
  "Command center": ChartBar,
  "Live floor": Monitor,
  Reports: Table,
};
const stageFor: Record<string, number> = {
  "Focus mode": 5,
  Pipeline: 6,
  Deals: 6,
  Templates: 4,
  "Live floor": 7,
  Reports: 7,
};
export function Shell({
  data: initial,
  save,
  search,
  logout,
  companyAction,
}: { data: Workspace; companyAction: CompanyCall } & WorkspaceAPI) {
  const [totals, setTotals] = useState<Partial<Workspace>>({});
  const data = { ...initial, ...totals };
  const [profile, setProfile] = useState(data.profile),
    [page, setPage] = useState(
      data.profile.role === "bde" ? "Today" : "Command center",
    ),
    [modal, setModal] = useState(""),
    [record, setRecord] = useState<Hit | null>(null),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  const [companyRoute, setCompanyRoute] = useState("");
  const countDue = useCallback(
    (n: number) => setTotals((t) => (t.due === n ? t : { ...t, due: n })),
    [],
  );
  const countInbox = useCallback(
    (n: number) => setTotals((t) => (t.inbox === n ? t : { ...t, inbox: n })),
    [],
  );
  const lock = useRef(false);
  const [calling, setCalling] = useState(profile.calling_name ?? ""),
    [spacing, setSpacing] = useState(profile.density);
  const pages = pagesFor(profile.role, data.owned > 0);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      companyAction("overview", {})
        .then((reply) => {
          if (active && reply && typeof reply === "object" && "owned" in reply)
            setTotals(reply as Partial<Workspace>);
        })
        .catch(() => {});
    };
    if (["Today", "Command center", "Inbox"].includes(page) || modal === "bell")
      refresh();
    window.addEventListener("crm-live", refresh);
    return () => {
      window.removeEventListener("crm-live", refresh);
      active = false;
    };
  }, [page, modal, companyAction]);
  const defaultPage = pages[0],
    validPages = pages.join("|");
  useEffect(() => {
    document.documentElement.dataset.theme = profile.theme;
  }, [profile.theme]);
  useEffect(() => {
    const sync = () => {
      setCompanyRoute(location.hash.slice(1).split("/")[1] ?? "");
      setPage(
        validPages
          .split("|")
          .find((p) => slug(p) === location.hash.slice(1).split("/")[0]) ??
          defaultPage,
      );
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [defaultPage, validPages]);
  function navigate(p: string) {
    if (p === "New prospect") {
      location.hash = "companies/new";
      setModal("");
      return;
    }
    location.hash = slug(p);
    setPage(p);
    setRecord(null);
    setModal("");
    setStatus("");
  }
  async function persist(v: Preferences) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await save(v);
      setProfile((p) => ({
        ...p,
        ...(v.calling ? { calling_name: v.calling } : {}),
        ...(v.theme ? { theme: v.theme } : {}),
        ...(v.density ? { density: v.density } : {}),
      }));
      setStatus(v.theme ? "" : "Settings saved.");
    } catch {
      setStatus("Settings could not be saved. Try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function theme() {
    void persist({ theme: profile.theme === "night" ? "paper" : "night" });
  }
  useEffect(() => {
    let g = 0;
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing) return;
      const k = e.key.toLowerCase(),
        el = e.target as HTMLElement;
      if ((e.ctrlKey || e.metaKey) && k === "k") {
        e.preventDefault();
        setModal((m) => (m === "search" ? "" : "search"));
        return;
      }
      if (
        modal ||
        document.querySelector("dialog[open]") ||
        el.closest('input,textarea,select,[contenteditable="true"]') ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey
      )
        return;
      if (k === "/") {
        e.preventDefault();
        setModal("search");
      } else if (k === "n") {
        e.preventDefault();
        navigate("New prospect");
      } else if (k === "?") {
        setModal("keys");
      } else if (k === "g") {
        g = Date.now();
      } else if (g && Date.now() - g < 1200) {
        g = 0;
        const target: Record<string, string> = {
          t: "Today",
          c: "Companies",
          d: "Deals",
          p: "Pipeline",
          i: "Inbox",
        };
        if (validPages.split("|").includes(target[k])) navigate(target[k]);
      } else if (k === "f" && validPages.split("|").includes("Focus mode"))
        navigate("Focus mode");
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [modal, validPages]);
  function nav(label: string) {
    const Icon = icons[label as keyof typeof icons];
    const count =
      label === "Today" ? data.due : label === "Inbox" ? data.inbox : 0;
    return (
      <a
        key={label}
        href={"#" + slug(label)}
        onClick={() => navigate(label)}
        title={label}
        aria-label={label}
        aria-current={page === label ? "page" : undefined}
      >
        <Icon size={16} weight="light" />
        <span>{label}</span>
        {count > 0 && <small>{count}</small>}
      </a>
    );
  }
  const home = page === "Today" || page === "Command center";
  return (
    <div className={"layout crmShell " + profile.density}>
      <a href="#main-content" className="skip">
        Skip to workspace
      </a>
      <aside>
        <Brand />
        <nav aria-label="Workspace navigation">
          {pages
            .filter(
              (p) =>
                !["Settings", "Templates"].includes(p) &&
                !(p === "Today" && profile.role !== "bde"),
            )
            .map(nav)}
          {profile.role !== "bde" && pages.includes("Today") && (
            <>
              <div className="navLabel">My work</div>
              {nav("Today")}
            </>
          )}
          <div className="navLabel">Workspace</div>
          {nav("Templates")}
          {nav("Settings")}
        </nav>
        <div className="sideFoot">
          <div className="shift">
            <span className="label">Shift</span>
            <span>5 PM to 2 AM PKT</span>
          </div>
          <div className="userStrip">
            <b className="initials">{initials(profile.full_name)}</b>
            <div>
              <strong>{profile.full_name}</strong>
              <small>
                {profile.role === "bde"
                  ? "BDE"
                  : profile.role === "admin"
                    ? "Admin"
                    : "Manager"}
              </small>
            </div>
            <button aria-label="Switch theme" disabled={busy} onClick={theme}>
              {profile.theme === "night" ? (
                <Moon weight="light" />
              ) : (
                <Sun weight="light" />
              )}
            </button>
          </div>
        </div>
      </aside>
      <main id="main-content" tabIndex={-1}>
        <header>
          <h1>{page}</h1>
          {page === "Today" && (
            <small className="shiftHeaderDate">
              {new Intl.DateTimeFormat("en-GB", {
                weekday: "long",
                day: "numeric",
                month: "short",
                timeZone: "UTC",
              }).format(new Date(shiftDay(new Date()) + "T12:00:00Z"))}
              , shift day
            </small>
          )}
          <button className="jump" onClick={() => setModal("search")}>
            <MagnifyingGlass weight="light" /> Search or jump to{" "}
            <kbd>Ctrl K</kbd>
          </button>
          {page === "Today" && (
            <button onClick={() => navigate("New prospect")}>
              New prospect <kbd>N</kbd>
            </button>
          )}
          <button aria-label="Notifications" onClick={() => setModal("bell")}>
            <Bell weight="light" />
          </button>
        </header>
        <ShiftReminders
          call={companyAction}
          user={profile.id}
          onCount={countInbox}
        />
        <article>
          {page === "Today" || page === "Focus mode" ? (
            <Today
              focus={page === "Focus mode"}
              profile={profile}
              route={companyRoute}
              call={companyAction}
              count={countDue}
            />
          ) : home && data.dataError ? (
            <div className="inlineState">
              Workspace could not load.{" "}
              <button onClick={() => location.reload()}>Try again</button>
            </div>
          ) : home ? (
            <>
              <div className="titleBlock workspaceStats">
                {(page === "Today"
                  ? [
                      ["Due this shift", data.due],
                      ["Overdue", data.overdue],
                      ["Your companies", data.owned],
                    ]
                  : [
                      ["Companies", data.companies],
                      ["Open deals", data.deals],
                      ["Your follow-ups", data.due],
                    ]
                ).map(([label, v]) => (
                  <div
                    key={label}
                    className={
                      label === "Overdue" && data.overdue ? "attention" : ""
                    }
                  >
                    <span className="label">{label}</span>
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
              {page === "Command center" && (
                <>
                  <h2>Recent open jobs</h2>
                  {data.jobs.length ? (
                    <table className="records workTable">
                      <thead>
                        <tr>
                          <th>Job</th>
                          <th>Company</th>
                          <th>Stage</th>
                          <th>Record</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.jobs.map((j) => (
                          <tr key={j.id}>
                            <td>{j.name}</td>
                            <td>{j.company}</td>
                            <td>
                              <i
                                className={
                                  "square " +
                                  (j.stage === "price_sent"
                                    ? "stage2"
                                    : "stage1")
                                }
                              />{" "}
                              {j.stage === "price_sent"
                                ? "Price sent"
                                : "Plans received"}
                            </td>
                            <td>{j.ref}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p>No open jobs.</p>
                  )}
                </>
              )}
              <h2>
                {page === "Today"
                  ? "Your next follow-ups"
                  : "Your work this shift"}
              </h2>
              {data.rows.length ? (
                <table className="records workTable">
                  <thead>
                    <tr>
                      <th>Company</th>
                      <th>Next step</th>
                      <th>Channel</th>
                      <th>Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r) => (
                      <tr key={r.id}>
                        <td>{r.name}</td>
                        <td>{r.purpose}</td>
                        <td>
                          {r.channel === "call" ? (
                            <Phone />
                          ) : r.channel === "email" ? (
                            <Envelope />
                          ) : (
                            <ChatText />
                          )}{" "}
                          {r.channel}
                        </td>
                        <td className={r.is_overdue ? "pastDue" : ""}>
                          {r.is_overdue ? "Overdue" : "This shift"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="inlineState">
                  You have no follow-ups due this shift.{" "}
                  <button onClick={() => setModal("search")}>
                    Find a record
                  </button>
                </div>
              )}
            </>
          ) : page === "Templates" ? (
            <Templates
              call={companyAction}
              calling={profile.calling_name || profile.full_name}
            />
          ) : page === "Companies" ? (
            <Companies
              profile={profile}
              route={companyRoute}
              execute={companyAction}
            />
          ) : page === "Settings" ? (
            <>
              <h2>Personal settings</h2>
              <form
                className="personalForm"
                onSubmit={(e) => {
                  e.preventDefault();
                  void persist({ calling, density: spacing });
                }}
              >
                <label>
                  Company email
                  <input readOnly value={profile.email} />
                </label>
                <label>
                  Calling name
                  <input
                    value={calling}
                    onChange={(e) => setCalling(e.target.value)}
                    required
                    maxLength={80}
                  />
                </label>
                <label>
                  Row spacing
                  <select
                    value={spacing}
                    onChange={(e) =>
                      setSpacing(e.target.value as typeof spacing)
                    }
                  >
                    <option value="compact">Compact</option>
                    <option value="comfortable">Comfortable</option>
                  </select>
                </label>
                <button className="primaryBtn" disabled={busy}>
                  Save settings
                </button>
              </form>
              <h2>Mailbox</h2>
              <p>Mailbox connection is scheduled for the email stage.</p>
              <h2>Account</h2>
              <button
                onClick={async () => {
                  try {
                    await logout();
                  } catch {
                    setStatus("Could not sign out. Try again.");
                  }
                }}
              >
                <SignOut size={14} /> Sign out
              </button>
            </>
          ) : page === "Inbox" ? (
            <>
              <h2>Your inbox</h2>
              <p>
                {data.inbox
                  ? data.inbox + " unread notifications."
                  : "Your inbox is clear."}
              </p>
              {data.notices?.map((n) => (
                <div key={n.id} className="historyRow">
                  <strong>{n.title}</strong>
                  <p>{n.body}</p>
                  {n.link?.startsWith("/crm#companies/") && (
                    <a href={n.link.slice(4)}>Open company record</a>
                  )}
                </div>
              ))}
            </>
          ) : (
            <>
              <h2>{page} workspace</h2>
              <p>
                This screen is scheduled for Stage {stageFor[page]}. You can
                find existing records with search.
              </p>
              <button onClick={() => setModal("search")}>Find a record</button>
            </>
          )}
          <div role="status" className="shellStatus">
            {status}
          </div>
        </article>
        <footer>
          <button onClick={() => setModal("keys")}>
            <Keyboard size={16} weight="light" /> Keyboard shortcuts{" "}
            <kbd>?</kbd>
          </button>
        </footer>
      </main>
      <nav className="mobileNav" aria-label="Mobile navigation">
        {[defaultPage, "Pipeline", "Search", "Inbox"].map((p) => (
          <button
            key={p}
            onClick={() => (p === "Search" ? setModal("search") : navigate(p))}
          >
            {p}
          </button>
        ))}
      </nav>
      {modal === "search" && (
        <Command
          pages={[...pages, "New prospect"]}
          search={search}
          openPage={navigate}
          openRecord={(r) => {
            if (r.kind === "Company") {
              location.hash = "companies/" + r.company_id;
              setModal("");
              return;
            }
            setRecord(r);
            setModal("record");
          }}
          toggle={theme}
          close={() => setModal("")}
        />
      )}
      {modal === "record" && record && (
        <Modal title={record.label} close={() => setModal("")}>
          <dl className="recordDetails">
            {[
              ["Record", record.ref],
              ["Type", record.kind],
              ["Owner", record.owner],
              ["Stage", record.stage],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="modalBody">
            <button
              onClick={() => {
                location.hash = "companies/" + record.company_id;
                setModal("");
              }}
            >
              Open company record
            </button>
          </div>
        </Modal>
      )}
      {modal === "bell" && (
        <Modal title="Notifications" close={() => setModal("")}>
          <div className="modalBody">
            {data.inbox
              ? data.inbox + " unread notifications."
              : "No new notifications."}{" "}
            <button onClick={() => navigate("Inbox")}>Open inbox</button>
          </div>
        </Modal>
      )}
      {modal === "keys" && (
        <Modal title="Keyboard shortcuts" close={() => setModal("")}>
          <dl className="recordDetails">
            {[
              ["Search or jump to", "Ctrl K / Cmd K"],
              ["Search", "/"],
              ["New prospect", "N"],
              ...pages
                .filter((p) =>
                  ["Today", "Pipeline", "Companies", "Deals", "Inbox"].includes(
                    p,
                  ),
                )
                .map((p) => [p, "G " + p[0]]),
              ...(pages.includes("Focus mode") ? [["Focus mode", "F"]] : []),
              ["Close dialog", "Esc"],
              ["Keyboard shortcuts", "?"],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>
                  <kbd>{v}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
    </div>
  );
}
