"use client";
import { useCallback, useMemo } from "react";
import { browserCall } from "../lib/browser-rpc";
import { LiveShift } from "./LiveShift";
import { Shell } from "./Shell";
import type {
  Hit,
  Preferences,
  Workspace,
  WorkspaceAPI,
} from "../lib/workspace";
/** The signed-in CRM. Database calls go straight from the browser (Stage 6D, QA items 1 to 3). */
export function CrmApp({
  data,
  url,
  anon,
  logout,
  invite,
  sendLink,
}: {
  data: Workspace;
  url: string;
  anon: string;
  logout: () => Promise<void>;
} & Pick<WorkspaceAPI, "invite" | "sendLink">) {
  const call = useMemo(() => browserCall(url, anon), [url, anon]);
  const search = useCallback(
    async (term: string, signal?: AbortSignal) => {
      const r = await call("search", { term }, signal);
      if (r && typeof r === "object" && "failure" in r)
        throw Error(String(r.failure));
      return (r ?? []) as Hit[];
    },
    [call],
  );
  const save = useCallback(
    async (v: Preferences) => {
      const r = await call("settings", v);
      if (r && typeof r === "object" && "failure" in r)
        throw Error(String(r.failure));
    },
    [call],
  );
  return (
    <>
      <LiveShift user={data.profile.id} url={url} anon={anon} />
      <Shell
        companyAction={call}
        data={data}
        search={search}
        save={save}
        logout={logout}
        invite={invite}
        sendLink={sendLink}
      />
    </>
  );
}
