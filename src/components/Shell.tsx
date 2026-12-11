"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  CalendarCheck,
  Crosshair,
  Headset,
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
  Keyboard,
  SignOut,
  Phone,
  ChatText,
} from "@phosphor-icons/react";
import { shiftDay } from "../lib/time";
import { Today } from "./Today";
import { DialerMode } from "./DialerMode";
import { ShiftReminders } from "./ShiftReminders";
import { Templates } from "./Templates";
import { Companies } from "./Companies";
import type { CompanyCall } from "../lib/companies";
import { Pipeline } from "./Pipeline";
import { Brand } from "./Brand";
import { Command, Modal } from "./Command";
import { AdminHome } from "./AdminHome";
import { AdminSettings } from "./AdminSettings";
import { AdminReports } from "./AdminReports";
import {
  pagesFor,
  slug,
  initials,
  type Workspace,
  type WorkspaceAPI,
  type Preferences,
} from "../lib/workspace";
const icons = {
  Today: CalendarCheck,
  "Dialer mode": Headset,
  "Follow-up mode": Crosshair,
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
  Pipeline: 6,
  Deals: 6,
  Templates: 4,
  "Live floor": 7,
  Reports: 7,
};
type KeyList = [string, string][];
/** The shortcut overlay: the keys for the screen you are on first, then the ones that work everywhere. */
function keyGroups(
  page: string,
  route: string,
  pages: string[],
): [string, KeyList][] {
  const everywhere: KeyList = [
    ["Search or jump to", "Ctrl K"],
    ["Search", "/"],
    ["New prospect", "N"],
    ...pages
      .filter((p) =>
        ["Today", "Pipeline", "Companies", "Deals", "Inbox"].includes(p),
      )
      .map((p): [string, string] => [p, "G " + p[0]]),
    ...(pages.includes("Dialer mode")
      ? [["Dialer mode", "F"] as [string, string]]
      : []),
    ...(pages.includes("Follow-up mode")
      ? [["Follow-up mode", "U"] as [string, string]]
      : []),
    ["Close a dialog or menu", "Esc"],
    ["This list", "?"],
  ];
  const record: KeyList = [
    ["Log a call", "L"],
    ["Email", "E"],
    ["Text", "X"],
    ["Set the next step", "S"],
    ["Snooze", "Shift S"],
    ["Record plans", "D"],
    ["Move to the next stage", "M"],
    ["Hide or show the left column", "["],
  ];
  const composer: KeyList = [
    ["Call outcome", "1 to 7"],
    ["Log and schedule", "Ctrl Enter"],
    ["Clear the log", "Esc"],
  ];
  const list: KeyList = [
    ["Next or previous row", "J / K"],
    ["Open", "Enter"],
    ["Log the follow-up", "L"],
    ["Snooze", "Shift S"],
    ["Select", "X"],
  ];
  const dialer: KeyList = [
    ["Save the capture", "Enter"],
    ["Clear the capture bar", "Esc"],
    ["Next or previous capture", "J / K"],
    ["Create prospect", "Enter"],
    ["Edit", "E"],
    ["Drop", "Shift D"],
    ["Back to the capture bar", "/"],
  ];
  const onRecord =
    (page === "Companies" && route && route !== "new") ||
    (page === "Today" && !!route);
  const session: KeyList = [
    ["Call outcome", "1 to 7"],
    ["Save and load the next one", "Ctrl Enter"],
    ["Snooze", "Shift S"],
    ["Back to Today", "Esc"],
  ];
  const here: [string, KeyList][] =
    page === "Follow-up mode"
      ? [["In Follow-up mode", session]]
      : onRecord
        ? [
            ["On this record", record],
            ["In the call log", composer],
          ]
        : page === "Today"
          ? [
              ["In your queue", list],
              ["In the call log", composer],
            ]
          : page === "Dialer mode"
            ? [["In Dialer mode", dialer]]
            : page === "Pipeline"
              ? [
                  [
                    "On the board",
                    [
                      ["Next or previous card", "J / K"],
                      ["Open", "Enter"],
                      ["Move the stage", "M"],
                    ],
                  ],
                ]
              : [];
  return [...here, ["Everywhere", everywhere]];
}
export function Shell({
  data: initial,
  save,
  search,
  logout,
  invite,
  sendLink,
  companyAction,
}: { data: Workspace; companyAction: CompanyCall } & WorkspaceAPI) {
  const [totals, setTotals] = useState<Partial<Workspace>>({});
  const data = { ...initial, ...totals };
  const [profile, setProfile] = useState(data.profile),
    [page, setPage] = useState(
      data.profile.role === "bde" ? "Today" : "Command center",
    ),
    [modal, setModal] = useState(""),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  const [companyRoute, setCompanyRoute] = useState("");
  // The admin screens stop on a refused action: a failed call raises its message.
  const adminCall = useCallback(
    async (
      action: string,
      p: Record<string, unknown>,
      signal?: AbortSignal,
    ) => {
      const r = await companyAction(action, p, signal);
      if (r && typeof r === "object" && "failure" in r)
        throw Error(String(r.failure));
      return r;
    },
    [companyAction],
  );
  const countDue = useCallback(
    (n: number) => setTotals((t) => (t.due === n ? t : { ...t, due: n })),
    [],
  );
  const countInbox = useCallback(
    (n: number) => setTotals((t) => (t.inbox === n ? t : { ...t, inbox: n })),
    [],
  );
  const lock = useRef(false);
  const [calling, setCalling] = useState(profile.calling_name ?? "");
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
    if (
      ["Today", "Dialer mode", "Command center", "Inbox"].includes(page) ||
      modal === "bell"
    )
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
    // One light theme (decision 41); the saved preference is no longer used.
    delete document.documentElement.dataset.theme;
  }, []);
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
    if (p === "New capture") p = "Dialer mode";
    location.hash = slug(p);
    setPage(p);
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
        if (validPages.split("|").includes(target[k])) {
          e.preventDefault();
          navigate(target[k]);
        }
      } else if (k === "f" && validPages.split("|").includes("Dialer mode")) {
        e.preventDefault();
        navigate("Dialer mode");
      } else if (
        k === "u" &&
        validPages.split("|").includes("Follow-up mode")
      ) {
        e.preventDefault();
        navigate("Follow-up mode");
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [modal, validPages]);
  function nav(label: string) {
    const Icon = icons[label as keyof typeof icons];
    const count =
      label === "Today"
        ? data.due
        : label === "Inbox"
          ? data.inbox
          : label === "Dialer mode"
            ? (data.dialer?.open ?? 0)
            : 0;
    // Amber once any capture is past the reminder age (decision 54).
    const hot = label === "Dialer mode" && (data.dialer?.old ?? 0) > 0;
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
        {count > 0 && (
          <small
            className={hot ? "hot" : undefined}
            title={
              hot ? data.dialer?.old + " waiting 2 days or more" : undefined
            }
          >
            {count}
          </small>
        )}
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
          {page === "Dialer mode" && (
            <small className="shiftHeaderDate">
              Quick notes from dialer calls. Turn them into prospects later.
            </small>
          )}
          <button className="jump" onClick={() => setModal("search")}>
            <MagnifyingGlass weight="light" /> Search or jump to{" "}
            <kbd>Ctrl K</kbd>
          </button>
          {(page === "Today" || page === "Dialer mode") && (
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
          {page === "Today" || page === "Follow-up mode" ? (
            <Today
              focus={page === "Follow-up mode"}
              profile={profile}
              route={companyRoute}
              call={companyAction}
              count={countDue}
            />
          ) : page === "Dialer mode" ? (
            <DialerMode
              profile={profile}
              call={companyAction}
              route={companyRoute}
            />
          ) : page === "Command center" ? (
            <AdminHome call={adminCall} />
          ) : page === "Reports" && profile.role !== "bde" ? (
            <AdminReports call={adminCall} />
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
          ) : page === "Pipeline" || page === "Deals" ? (
            <Pipeline
              key={page}
              view={page === "Pipeline" ? "board" : "table"}
              profile={profile}
              call={companyAction}
            />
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
              {profile.role !== "bde" && (
                <AdminSettings
                  call={adminCall}
                  invite={invite}
                  sendLink={sendLink}
                />
              )}
              <h2>
                {profile.role !== "bde" ? "My account" : "Personal settings"}
              </h2>
              <form
                className="personalForm"
                onSubmit={(e) => {
                  e.preventDefault();
                  void persist({ calling });
                }}
              >
                <dl className="readFacts">
                  <div>
                    <dt>Company email</dt>
                    <dd>{profile.email}</dd>
                  </div>
                  {profile.role !== "admin" && (
                    <div>
                      <dt>Calling name</dt>
                      <dd>
                        {profile.calling_name || profile.full_name}
                        <small>
                          The name clients see. Your admin can change it.
                        </small>
                      </dd>
                    </div>
                  )}
                </dl>
                {profile.role === "admin" && (
                  <>
                    <label>
                      Calling name
                      <input
                        value={calling}
                        onChange={(e) => setCalling(e.target.value)}
                        required
                        maxLength={80}
                      />
                    </label>
                    <button className="primaryBtn" disabled={busy}>
                      Save settings
                    </button>
                  </>
                )}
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
              {page === "Live floor" ? (
                <>
                  <p>
                    The real-time Live floor is planned for a later release
                    (decisions 37 and 95). For now, the Command center shows
                    each BDE&apos;s shift: follow-ups done, calls, samples and
                    overdue.
                  </p>
                  <a className="linkButton" href="#command-center">
                    Open the Command center
                  </a>
                </>
              ) : (
                <>
                  <p>
                    This screen is scheduled for Stage {stageFor[page]}. You can
                    find existing records with search.
                  </p>
                  <button onClick={() => setModal("search")}>
                    Find a record
                  </button>
                </>
              )}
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
          pages={[
            ...pages,
            "New prospect",
            ...(pages.includes("Dialer mode") ? ["New capture"] : []),
          ]}
          search={search}
          openPage={navigate}
          openRecord={(r) => {
            // Companies, contacts and jobs all open their company record (QA item 31); a
            // capture opens in Dialer mode, or its company once converted.
            location.hash =
              r.kind === "Dialer lead" && !r.company_id
                ? "dialer-mode/" + r.id
                : "companies/" + r.company_id;
            setModal("");
          }}
          close={() => setModal("")}
        />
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
          <div className="keyGroups">
            {keyGroups(page, companyRoute, pages).map(([title, keys]) => (
              <section key={title}>
                <h3>{title}</h3>
                <dl className="recordDetails">
                  {keys.map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>
                        <kbd>{v}</kbd>
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
