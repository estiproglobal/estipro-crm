import { shiftRPC } from "../../../src/lib/shift-rpc";
import { PGlite } from "@electric-sql/pglite";
import type { Payload } from "../../../src/lib/companies";
let engine: Promise<PGlite> | undefined;
async function init() {
  const files = window.stageTwo.dbFiles;
  const blob = (name: string) =>
    new Blob([Uint8Array.from(atob(files[name]), (c) => c.charCodeAt(0))]);
  const unpack = (name: string) =>
    new Response(
      blob(name).stream().pipeThrough(new DecompressionStream("gzip")),
    );
  const key = "estipro-s6b-review-v3";
  const db = new PGlite("idb://" + key, {
    loadDataDir: localStorage.getItem(key) ? undefined : blob("seed"),
    pgliteWasmModule: await WebAssembly.compile(
      await unpack("pglite.wasm").arrayBuffer(),
    ),
    fsBundle: await unpack("pglite.data").blob(),
    extensions: {
      pg_trgm: {
        name: "pg_trgm",
        setup: async () => ({
          bundlePath: new URL(URL.createObjectURL(blob("pg_trgm.tar.gz"))),
        }),
      },
    },
  });
  await db.waitReady;
  if (!localStorage.getItem(key)) {
    await db.exec(`update followups f set due_at=now()+interval '50 minutes'
      from companies c where c.id=f.company_id and c.name='Alder Studio'
      and f.status='open' and f.purpose='Review the drawing request'`);
  }
  localStorage.setItem(key, "ready");
  return db;
}
export async function offlineCompany(user: string, action: string, p: Payload) {
  const db = await (engine ??= init().catch((e) => {
    engine = undefined;
    throw e;
  }));
  return db.transaction(async (t) => {
    await t.exec("set local role authenticated");
    await t.query("select set_config('request.jwt.claim.sub',$1,true)", [user]);
    const route = shiftRPC(action, p);
    if (route) {
      const args = Object.values(route.args);
      const sql =
        "select " +
        route.name +
        "(" +
        args.map((_, i) => "$" + (i + 1)).join(",") +
        ") value";
      return (await t.query<{ value: unknown }>(sql, args)).rows[0].value;
    }
    if (action === "cadence")
      return await t
        .query("select start_selected_cadence($1)", [p])
        .then(() => null);
    if (action === "templates")
      return (await t.query<{ value: unknown }>("select log_templates() value"))
        .rows[0].value;
    if (action === "work-log" || action === "work-snooze")
      return (
        await t.query<{ value: unknown }>("select submit_work($1,$2) value", [
          action.slice(5),
          p,
        ])
      ).rows[0].value;
    if (action === "search")
      return (await t.query("select * from workspace_search($1)", [p.term]))
        .rows;
    if (action === "overview")
      return (
        await t.query<{ data: unknown }>("select company_overview() data")
      ).rows[0].data;
    if (action === "matches")
      return (await t.query("select * from prospect_matches($1)", [p])).rows;
    const [sql, args] =
      action === "directory"
        ? (["select company_directory() result", []] as const)
        : action === "detail"
          ? (["select company_detail($1) result", [p.company]] as const)
          : (["select company_change($1,$2) result", [action, p]] as const);
    return (await t.query<{ result: unknown }>(sql, [...args])).rows[0].result;
  });
}
