"use client";
import { useEffect, useState, useSyncExternalStore, useRef } from "react";
import Image from "next/image";
import {
  BookOpen,
  Rows,
  TextT,
  SquaresFour,
  Sun,
  Moon,
  Phone,
  ArrowUp,
  Check,
} from "@phosphor-icons/react";
const sections = [
  { id: "overview", label: "Overview", icon: BookOpen },
  { id: "controls", label: "Controls", icon: Rows },
  { id: "typography", label: "Typography", icon: TextT },
  { id: "palette", label: "Color tokens", icon: SquaresFour },
];
const colors = [
  "paper",
  "paper-2",
  "sheet",
  "wash",
  "rule",
  "rule-strong",
  "ink",
  "ink-2",
  "ink-3",
  "ink-4",
  "redline",
  "redline-ink",
  "redline-tint",
  "overdue",
  "overdue-tint",
  "ledger",
  "ledger-tint",
  "btn-bg",
  "btn-ink",
  "btn-hover",
  "track",
  "open-hours",
];
const channels = ["Call", "Email", "Text"];
const stages = ["Samples sent", "Plans received", "Price sent", "Won", "Lost"];
type DisplayState = "Ready" | "Empty" | "Loading" | "Error";
function subscribeTheme(refresh: () => void) {
  window.addEventListener("storage", refresh);
  return () => window.removeEventListener("storage", refresh);
}
export default function StyleGuide() {
  const night = useSyncExternalStore(
    subscribeTheme,
    () => localStorage.getItem("guide-theme") === "night",
    () => false,
  );
  const [section, setSection] = useState("overview");
  const [channel, setChannel] = useState("Call");
  const [purpose, setPurpose] = useState("Confirm the drawings are complete");
  const [saved, setSaved] = useState("");
  const [view, setView] = useState<DisplayState>("Ready");
  const swatches = useRef<(HTMLElement | null)[]>([]);
  useEffect(() => {
    document.documentElement.dataset.theme = night ? "night" : "paper";
    const css = getComputedStyle(document.documentElement);
    colors.forEach((name, i) => {
      const el = swatches.current[i];
      if (el) el.textContent = css.getPropertyValue("--" + name).trim();
    });
  }, [night]);
  useEffect(() => {
    function sync() {
      const current = sections
        .filter(
          (s) =>
            (document.getElementById(s.id)?.getBoundingClientRect().top ??
              Infinity) < 170,
        )
        .at(-1);
      setSection(current?.id ?? "overview");
    }
    window.addEventListener("scroll", sync, { passive: true });
    sync();
    return () => window.removeEventListener("scroll", sync);
  }, []);
  function toggle() {
    localStorage.setItem("guide-theme", night ? "paper" : "night");
    window.dispatchEvent(new Event("storage"));
  }
  return (
    <div className="layout">
      <a className="skip" href="#overview">
        Skip to style guide
      </a>
      <aside>
        <div className="brand">
          {["primary", "reverse"].map((type) => (
            <Image
              key={type}
              className={type}
              src={"/brand/estipro-logo-" + type + ".svg"}
              width={76}
              height={24}
              alt="Estipro Global"
              priority
            />
          ))}
          <b>CRM</b>
        </div>
        <nav aria-label="Style guide sections">
          {sections.map((s) => (
            <a
              href={"#" + s.id}
              key={s.id}
              aria-current={section === s.id ? "location" : undefined}
            >
              <s.icon size={16} weight="light" />
              {s.label}
            </a>
          ))}
        </nav>
        <div className="sideFoot">
          <span className="label">Appearance</span>
          <button className="theme" onClick={toggle}>
            {night ? <Moon /> : <Sun />}
            {night ? "Night Shift" : "Paper"}
            <span>Switch theme</span>
          </button>
        </div>
      </aside>
      <main>
        <header>
          <span>Development</span>
          <span aria-hidden="true">/</span>
          <b>Style guide</b>
          <div className="headerTheme">
            <button onClick={toggle} aria-label="Switch theme">
              {night ? <Moon /> : <Sun />}
              {night ? "Night Shift" : "Paper"}
            </button>
          </div>
        </header>
        <article>
          <section id="overview">
            <div className="intro">
              <h1>Drawing Set</h1>
              <span>Estipro CRM style guide</span>
            </div>
            <div className="titleBlock">
              {[
                ["Company", "Ridgeline Drywall & Acoustics"],
                ["Company ref", "EP-0142"],
                ["Stage", "Price sent"],
                ["Next step", "Call today"],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className={label === "Next step" ? "attention" : ""}
                >
                  <span className="label">{label}</span>
                  <strong className={label === "Company ref" ? "mono" : ""}>
                    {label === "Next step" && <Phone size={14} />} {value}
                  </strong>
                </div>
              ))}
            </div>
            <div className="cols">
              <div>
                <h2>Deal milestones</h2>
                <div className="dimension">
                  {[
                    "Samples sent",
                    "Plans received",
                    "Price sent",
                    "Decision",
                  ].map((stage, i) => (
                    <div key={stage} className={"milestone step" + i}>
                      <b>{stage}</b>
                      <small>
                        {
                          ["Mon 2 Nov", "Tue 10 Nov", "Sat 14 Nov", "Pending"][
                            i
                          ]
                        }
                      </small>
                    </div>
                  ))}
                </div>
                <h2>Stage legend</h2>
                <div className="legend">
                  {stages.map((s, i) => (
                    <span key={s}>
                      <i className={"square stage" + i} />
                      {s}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <h2>Payment ledger</h2>
                <table className="ledger">
                  <caption className="sr">Example payment summary</caption>
                  <tbody>
                    <tr>
                      <th>Paid and checked</th>
                      <td>$1,140.00</td>
                    </tr>
                    <tr>
                      <th>Pending verification</th>
                      <td>$300.00</td>
                    </tr>
                    <tr className="total">
                      <th>Counts toward commission</th>
                      <td>$1,140.00</td>
                    </tr>
                  </tbody>
                </table>
                <div
                  className="meter"
                  role="meter"
                  aria-label="Progress to next commission threshold"
                  aria-valuemin={0}
                  aria-valuemax={1500}
                  aria-valuenow={1140}
                >
                  <i />
                </div>
                <div className="meterCaption">
                  $360.00 to the $1,500 threshold
                </div>
              </div>
            </div>
          </section>
          <section id="controls">
            <h2>Controls</h2>
            <div className="cols">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (purpose.trim())
                    setSaved(channel + " saved in this preview.");
                }}
              >
                <div className="formFields">
                  <label>
                    Channel
                    <select
                      value={channel}
                      onChange={(e) => setChannel(e.target.value)}
                    >
                      {channels.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Next step
                    <input
                      required
                      value={purpose}
                      onChange={(e) => setPurpose(e.target.value)}
                    />
                  </label>
                </div>
                <div className="actions">
                  <button className="primaryBtn" disabled={!purpose.trim()}>
                    Save example
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPurpose("");
                      setSaved("");
                      setChannel("Call");
                    }}
                  >
                    Clear
                  </button>
                  <button
                    className="ghostBtn"
                    type="button"
                    onClick={() => {
                      setPurpose("Confirm the drawings are complete");
                      setChannel("Call");
                      setSaved("");
                    }}
                  >
                    Reset example
                  </button>
                  <button type="button" disabled>
                    Disabled
                  </button>
                </div>
                <div role="status">
                  {saved && (
                    <span className="success">
                      <Check size={14} />
                      {saved}
                    </span>
                  )}
                </div>
              </form>
              <div>
                <h3>Status tags</h3>
                <div className="tags">
                  {["Overdue", "Due today", "Paid", "Pending"].map((t, i) => (
                    <span key={t} className={"tag tag" + i}>
                      {t}
                    </span>
                  ))}
                </div>
                <h3>Temperature</h3>
                <div className="legend temperatures">
                  {["Hot", "Warm", "Cold"].map((t, i) => (
                    <span key={t}>
                      <i className={"square temp" + i} />
                      {t}
                    </span>
                  ))}
                </div>
                <h3>Keyboard hints</h3>
                <div className="keys">
                  <kbd>L</kbd> Log call <kbd>Ctrl Enter</kbd> Log and schedule
                </div>
              </div>
            </div>
            <div className="tableHead">
              <h2>Follow-up table</h2>
              <label>
                Preview state
                <select
                  value={view}
                  onChange={(e) => setView(e.target.value as DisplayState)}
                >
                  {["Ready", "Empty", "Loading", "Error"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            </div>
            {view === "Ready" ? (
              <table className="records">
                <thead>
                  <tr>
                    {["Company", "Stage", "Next step", "Price"].map((v) => (
                      <th key={v}>{v}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[
                    [
                      "Ridgeline Drywall & Acoustics",
                      "Price sent",
                      "Call today",
                      "$450.00",
                    ],
                    [
                      "Northgate Glazing",
                      "Price sent",
                      "Email tomorrow",
                      "$380.00",
                    ],
                  ].map((row) => (
                    <tr key={row[0]}>
                      {row.map((v, i) => (
                        <td key={i}>{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : view === "Loading" ? (
              <div role="status" className="loading">
                <span className="sr">Loading follow-ups</span>
                <i />
                <i />
              </div>
            ) : (
              <div role="status" className="state">
                {view === "Empty"
                  ? "No follow-ups in this view."
                  : "Follow-ups could not load."}
                <button className="smallBtn" onClick={() => setView("Ready")}>
                  {view === "Empty" ? "Show sample records" : "Try again"}
                </button>
              </div>
            )}
          </section>
          <section id="typography">
            <h2>Typography</h2>
            <div className="specimens">
              {[
                ["Record title", "Ridgeline Drywall & Acoustics"],
                ["Page title", "Today"],
                ["Section heading", "Your queue"],
                ["Key figure", "$1,140"],
                ["Body", "Confirm the client received the price."],
                ["Secondary", "Last touch on Tue 24 Nov"],
                ["Label", "Next step"],
                ["Record data", "D-0311   11:30 PM PKT"],
              ].map(([k, v], i) => (
                <div key={k}>
                  <span className="label">{k}</span>
                  <span className={"type" + i}>{v}</span>
                </div>
              ))}
            </div>
          </section>
          <section id="palette">
            <h2>Color tokens</h2>
            <div className="palette">
              {colors.map((c, i) => (
                <div key={c}>
                  <i style={{ background: "var(--" + c + ")" }} />
                  <span>{c}</span>
                  <small
                    ref={(el) => {
                      swatches.current[i] = el;
                    }}
                  />
                </div>
              ))}
            </div>
          </section>
          <a className="top" href="#overview">
            <ArrowUp size={14} /> Back to overview
          </a>
        </article>
      </main>
    </div>
  );
}
