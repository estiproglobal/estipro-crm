// Decision 109: a BDE sees only their own companies and the pool. Users 1 and 2 are BDEs, 3 is the
// demo manager. Company 5 and 7 belong to BDE 1 (jobs 8 and 9 on company 5), company 6 to BDE 2.
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { database, key } from "../database/fixture";
let db: PGlite;
beforeAll(async () => {
  db = await database();
}, 60000);
afterAll(async () => {
  await db?.close();
});
const uid = (n: number) => "'" + key(n) + "'";
const as = (rep: number) =>
  db.exec("set local role authenticated; set local request.jwt.claim.sub=" + uid(rep));
const system = () => db.exec("reset role; set local request.jwt.claim.sub=''");
async function isolated(run: () => Promise<void>) {
  await db.exec("begin");
  try {
    await run();
  } finally {
    await db.exec("rollback");
  }
}
const count = async (sql: string) => Number((await db.query<{ n: string }>(sql)).rows[0].n);
const one = async <T,>(sql: string) => (await db.query<{ v: T }>(sql)).rows[0]?.v;
const onCompany5 = (table: string) =>
  count("select count(*) n from " + table + " where company_id=" + uid(5));

describe("A BDE sees only their own companies", () => {
  it("another BDE's company, people, jobs, timeline and comments are hidden", () =>
    isolated(async () => {
      await system();
      await db.exec("insert into comments(company_id, author_id, body) values (" + uid(5) + ", " + uid(1) + ", 'A note for the team')");
      await as(1);
      expect(await count("select count(*) n from companies where id=" + uid(5))).toBe(1);
      expect(await onCompany5("contacts")).toBeGreaterThan(0);
      expect(await onCompany5("deals")).toBe(2);
      expect(await onCompany5("activities")).toBeGreaterThan(0);
      expect(await onCompany5("comments")).toBe(1);
      await as(2);
      expect(await count("select count(*) n from companies where id=" + uid(5))).toBe(0);
      for (const t of ["contacts", "deals", "activities", "comments"]) expect(await onCompany5(t)).toBe(0);
      expect(await count("select count(*) n from deal_events e join deals d on d.id=e.deal_id where d.company_id=" + uid(5))).toBe(0);
      expect(await count("select count(*) n from companies where owner_id=" + uid(2))).toBe(1);
      await as(3);
      expect(await count("select count(*) n from companies where id=" + uid(5))).toBe(1);
      expect(await onCompany5("comments")).toBe(1);
    }));
  it("the company page, search, lists and pipeline leave it out", () =>
    isolated(async () => {
      await as(2);
      expect((await one<{ row: unknown }>("select company_page(" + uid(5) + ") v"))?.row ?? null).toBeNull();
      const name = await one<string>("select name v from companies where id=" + uid(6));
      expect(name).toBeTruthy();
      await system();
      const hidden = await one<string>("select name v from companies where id=" + uid(5));
      await as(2);
      expect(await count("select count(*) n from workspace_search('" + hidden!.slice(0, 6) + "') where id=" + uid(5))).toBe(0);
      const rows = (await one<{ id: string }[]>("select company_directory()->'rows' v"))!;
      expect(rows.some((r) => r.id === key(5))).toBe(false);
      expect(rows.some((r) => r.id === key(6))).toBe(true);
      const board = await one<{ leads: { id: string }[]; jobs: { company_id: string }[] }>("select pipeline_board(null) v");
      expect((board!.leads ?? []).some((r) => r.id === key(5))).toBe(false);
      expect((board!.jobs ?? []).some((r) => r.company_id === key(5))).toBe(false);
    }));
  it("a pool company is visible to every BDE, and claiming it makes it theirs", () =>
    isolated(async () => {
      await system();
      await db.exec("update companies set owner_id=null where id=" + uid(7));
      await db.exec("update followups set owner_id=" + uid(2) + " where company_id=" + uid(7) + " and status='open'");
      await as(2);
      expect(await count("select count(*) n from companies where id=" + uid(7))).toBe(1);
      await db.exec("select claim_company(" + uid(7) + ")");
      expect(await one<string>("select owner_id v from companies where id=" + uid(7))).toBe(key(2));
      await as(1);
      expect(await count("select count(*) n from companies where id=" + uid(7))).toBe(0);
    }));
  it("the duplicate guard still names a hidden match and its owner, and Ask for it works", () =>
    isolated(async () => {
      await system();
      const hidden = await one<string>("select name v from companies where id=" + uid(5));
      await db.exec("update users set manager_id=" + uid(3) + " where id=" + uid(1));
      await as(2);
      const matches = (await db.query<{ id: string; owner: string; name: string }>("select * from prospect_matches('" + JSON.stringify({ name: hidden }) + "')")).rows;
      const m = matches.find((x) => x.id === key(5));
      expect(m?.name).toBe(hidden);
      expect(m?.owner).toBe("Demo Rep");
      await db.exec("select request_company(" + uid(5) + ")");
      await system();
      expect(await count("select count(*) n from notifications where type='ownership_request' and user_id=" + uid(3))).toBe(1);
    }));
});
