import { failureText, rpcRoute } from "../../../src/lib/rpc";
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
  // The demo database is saved in the browser. Its name comes from the newest migration, so a
  // demo built with new database rules starts fresh instead of reusing an old copy.
  const key = "estipro-" + files.version;
  for (const old of Object.keys(localStorage))
    if (
      old.startsWith("estipro-") &&
      old !== key &&
      localStorage.getItem(old) === "ready"
    ) {
      localStorage.removeItem(old);
      indexedDB.deleteDatabase("/pglite/" + old);
    }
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
  // Same routing table as the live CRM (src/lib/rpc.ts), run in the in-browser database.
  const route = rpcRoute(action, p);
  const args = Object.values(route.args);
  const list = args.map((_, i) => "$" + (i + 1)).join(",");
  try {
    return await db.transaction(async (t) => {
      await t.exec("set local role authenticated");
      await t.query("select set_config('request.jwt.claim.sub',$1,true)", [
        user,
      ]);
      if (route.rows)
        return (
          await t.query("select * from " + route.name + "(" + list + ")", args)
        ).rows;
      return (
        await t.query<{ value: unknown }>(
          "select " + route.name + "(" + list + ") value",
          args,
        )
      ).rows[0].value;
    });
  } catch (e) {
    const err = e as { code?: string; message?: string };
    return {
      failure: failureText(
        { code: err.code, message: err.message },
        route.read,
      ),
    };
  }
}
