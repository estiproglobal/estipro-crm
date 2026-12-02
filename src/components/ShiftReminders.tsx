"use client";
import { useEffect, useState } from "react";
import { Bell } from "@phosphor-icons/react";
import type { CompanyCall } from "../lib/companies";
import { clockText, shiftCall } from "../lib/shift";
type Notice = {
  id: string;
  title: string;
  body: string;
  payload: { task: string; time: string; zone: string; phase: string };
};
type Result = {
  next_check: string | null;
  unread: number;
  notice: Notice | null;
  created: Notice[];
};
export function ShiftReminders({
  call,
  user,
  onCount,
}: {
  call: CompanyCall;
  user: string;
  onCount: (n: number) => void;
}) {
  const [notice, setNotice] = useState<Notice | null>(null),
    [status, setStatus] = useState(""),
    [ask, setAsk] = useState(false),
    [cycle, setCycle] = useState(0);
  const key = "crm-callback-alerts-" + user;
  useEffect(() => {
    let alive = true,
      working = false,
      last = 0;
    let alarm: number | undefined;
    const refresh = async () => {
      if (working) return;
      working = true;
      last = Date.now();
      try {
        const r = await shiftCall<Result>(call, "reminders");
        if (!alive || !r || !Array.isArray(r.created)) return;
        try {
          setAsk(
            typeof Notification !== "undefined" &&
              Notification.permission === "default" &&
              !localStorage.getItem(key),
          );
        } catch {
          setAsk(false);
        }
        window.clearTimeout(alarm);
        if (r.next_check)
          alarm = window.setTimeout(
            refresh,
            Math.max(100, Date.parse(r.next_check) - Date.now() + 50),
          );
        setNotice(r.notice);
        onCount(r.unread);
        setStatus("");
        if (
          typeof Notification !== "undefined" &&
          Notification.permission === "granted"
        )
          for (const n of r.created) {
            try {
              const os = new Notification(n.title, { body: n.body, tag: n.id });
              os.onclick = () => {
                window.focus();
                location.hash = "today/" + n.payload.task;
                os.close();
              };
            } catch {
              /* The in-app reminder also works on browsers without desktop notification support. */
            }
          }
      } catch {
        if (alive) setStatus("Callback reminders could not refresh.");
      } finally {
        working = false;
      }
    };
    // No fixed polling (QA items 3 and 52): the database tells this tab when follow-ups or
    // notices change (LiveShift), the next reminder time sets its own alarm, and a slow safety
    // check runs every 5 minutes. Coming back to the tab checks again at most once a minute.
    const wake = () => {
      if (document.visibilityState !== "hidden" && Date.now() - last > 60000)
        void refresh();
    };
    void refresh();
    const timer = window.setInterval(refresh, 300000);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    window.addEventListener("crm-live", refresh);
    return () => {
      alive = false;
      clearInterval(timer);
      window.clearTimeout(alarm);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
      window.removeEventListener("crm-live", refresh);
    };
  }, [call, onCount, cycle, key]);
  async function dismiss(open: boolean) {
    if (!notice) return;
    try {
      await shiftCall(call, "read-reminder", { id: notice.id });
      if (open) location.hash = "today/" + notice.payload.task;
      setNotice(null);
      setCycle((n) => n + 1);
    } catch {
      setStatus("Could not dismiss this reminder. Try again.");
    }
  }
  return (
    <>
      {ask && (
        <div className="alertConsent">
          <Bell size={14} /> <span>Show desktop callback reminders?</span>
          <button
            onClick={async () => {
              try {
                await Notification.requestPermission();
                localStorage.setItem(key, "asked");
              } catch {
                setStatus("Use the CRM tab for callback reminders.");
              }
              setAsk(false);
            }}
          >
            Enable
          </button>
          <button
            onClick={() => {
              localStorage.setItem(key, "later");
              setAsk(false);
            }}
          >
            Use in-app only
          </button>
        </div>
      )}
      {notice && (
        <div role="alert" className="callbackAlert">
          <Bell size={18} />
          <div>
            <strong>{notice.title}</strong>
            <p>{notice.body}</p>
            <small>
              {clockText(notice.payload.time, "Asia/Karachi")} PKT /{" "}
              {clockText(notice.payload.time, notice.payload.zone, true)}
            </small>
          </div>
          <button onClick={() => void dismiss(true)}>Open callback</button>
          <button onClick={() => void dismiss(false)}>Dismiss</button>
        </div>
      )}
      {status && (
        <div role="status" className="alertConsent">
          {status}
          <button onClick={() => setCycle((n) => n + 1)}>Retry</button>
        </div>
      )}
    </>
  );
}
