import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { readFileSync, readdirSync } from "node:fs";
export const key = (n: number) =>
  "30000000-0000-4000-8000-" + String(n).padStart(12, "0");
export async function database({ demo = true }: { demo?: boolean } = {}) {
  const db = new PGlite({ extensions: { pg_trgm } });
  // Supabase normally supplies these roles, auth.users and auth.uid().
  await db.exec(`create role authenticated; create role anon; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated, anon;`);
  for (const file of readdirSync("supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    try {
      await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
    } catch (e) {
      throw Error(file + ": " + (e as Error).message, { cause: e });
    }
  }
  // The import preview (scripts/import-sheet.mjs) starts from an empty CRM instead.
  if (demo) await db.exec(readFileSync("supabase/demo/fictional.sql", "utf8"));
  return db;
}
