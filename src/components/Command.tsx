"use client";
import { useEffect, useRef, useState } from "react";
import { MagnifyingGlass, X } from "@phosphor-icons/react";
import type { Hit, WorkspaceAPI } from "../lib/workspace";
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = el.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog className="crmDialog" ref={el} onCancel={close} aria-label={title}>
      <div className="dialogTitle">
        <h2>{title}</h2>
        <button onClick={close} aria-label="Close">
          <X size={15} weight="light" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Command({
  pages,
  search,
  openPage,
  openRecord,
  toggle,
  close,
}: {
  pages: string[];
  search: WorkspaceAPI["search"];
  openPage: (p: string) => void;
  openRecord: (r: Hit) => void;
  toggle: () => void;
  close: () => void;
}) {
  const [term, setTerm] = useState(""),
    [hits, setHits] = useState<Hit[]>([]),
    [state, setState] = useState("idle"),
    [selection, setSelection] = useState(0),
    [retry, setRetry] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      if (!term.trim()) return;
      try {
        const result = await search(term);
        if (current) {
          setHits(result);
          setState("ready");
        }
      } catch {
        if (current) setState("error");
      }
    }, 150);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [term, search, retry]);
  const items = [
    ...pages.map((label) => ({
      label,
      sub: "Page",
      action: () => openPage(label),
    })),
    { label: "Switch theme", sub: "Action", action: toggle },
  ].filter((i) => i.label.toLowerCase().includes(term.trim().toLowerCase()));
  if (
    pages.includes("Focus mode") &&
    "start focus mode".includes(term.trim().toLowerCase()) &&
    term.trim()
  )
    items.push({
      label: "Start focus mode",
      sub: "Action",
      action: () => openPage("Focus mode"),
    });
  const results = [
    ...items,
    ...hits.map((h) => ({
      label: h.label,
      sub: [h.kind, h.ref, h.owner, h.stage].join(" · "),
      action: () => openRecord(h),
    })),
  ];
  const selected = Math.min(selection, Math.max(0, results.length - 1));
  function choose(i: number) {
    const item = results[i];
    if (item) {
      close();
      item.action();
    }
  }
  return (
    <Modal title="Search or jump to" close={close}>
      <div className="paletteInput">
        <MagnifyingGlass size={16} weight="light" />
        <input
          ref={input}
          aria-label="Find a record or page"
          placeholder="Company, contact, deal or page"
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
            setHits([]);
            setSelection(0);
            setState(e.target.value.trim() ? "loading" : "idle");
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const n = Math.max(
                0,
                Math.min(
                  selected + (e.key === "ArrowDown" ? 1 : -1),
                  results.length - 1,
                ),
              );
              setSelection(n);
              document
                .getElementById("command-" + n)
                ?.scrollIntoView({ block: "nearest" });
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(selected);
            }
          }}
        />
      </div>
      <div className="commandRows">
        {results.map((item, i) => (
          <button
            id={"command-" + i}
            key={i}
            className={i === selected ? "chosen" : ""}
            onClick={() => choose(i)}
          >
            <b>{item.label}</b>
            <small>{item.sub}</small>
          </button>
        ))}
      </div>
      {state === "loading" && (
        <div role="status" className="paletteFoot">
          Searching records…
        </div>
      )}
      {state === "ready" && !results.length && (
        <div className="paletteFoot">
          No matches. Try a name or record number.
        </div>
      )}
      {state === "error" && (
        <div role="status" className="paletteFoot">
          Records could not load.{" "}
          <button
            onClick={() => {
              setState("loading");
              setRetry((v) => v + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}
    </Modal>
  );
}
