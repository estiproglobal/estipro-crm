"use client";
import { useEffect } from "react";
import { createBrowserClient } from "@supabase/ssr";
export function LiveShift({
  user,
  url,
  anon,
}: {
  user: string;
  url: string;
  anon: string;
}) {
  useEffect(() => {
    const db = createBrowserClient(url, anon);
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => window.dispatchEvent(new Event("crm-live")),
        100,
      );
    };
    const stream = db.channel("shift-" + user);
    for (const [table, key] of [
      ["followups", "owner_id"],
      ["notifications", "user_id"],
      ["activities", "user_id"],
      ["dialer_leads", "owner_id"],
    ])
      stream.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: key + "=eq." + user },
        wake,
      );
    stream.subscribe();
    return () => {
      clearTimeout(timer);
      void db.removeChannel(stream);
    };
  }, [url, anon, user]);
  return null;
}
