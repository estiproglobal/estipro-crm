// QA pass of 11 Dec (docs/QA-REPORT-2026-12-11.md): next month's targets and the Dialer match date.
// Users 1 and 2 are BDEs, 3 is the demo manager. Company 5 belongs to BDE 1.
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
async function isolated(run: () => Promise<void>) {
  await db.exec("begin");
  try {
    await run();
  } finally {
    await db.exec("rollback");
  }
}
const one = async <T,>(sql: string) => (await db.query<{ v: T }>(sql)).rows[0]?.v;
const fails = async (sql: string, why: RegExp) => {
  await db.exec("savepoint s");
  await expect(db.exec(sql)).rejects.toThrow(why);
  await db.exec("rollback to savepoint s");
};
const month = (n: number) =>
  "(date_trunc('month', now() at time zone 'Asia/Karachi') + interval '" + n + " month')::date";
type Targets = { month: string; team: number | null; estimating: number | null; reps: Record<string, number> };

describe("Targets for this month or next month", () => {
  it("an admin sets next month's team and BDE targets without touching this month", () =>
    isolated(async () => {
      await as(3);
      const next = await one<string>("select " + month(1) + "::text v");
      await db.exec("select settings_action(jsonb_build_object('kind', 'month_targets', 'month', " + month(1) + ", 'team', '5000', 'estimating', '4000'))");
      await db.exec("select set_rep_target(jsonb_build_object('user', " + uid(1) + ", 'amount', '1500', 'month', " + month(1) + "))");
      const t = (await one<Targets>("select month_targets(" + month(1) + ") v"))!;
      expect(t.month).toBe(next);
      expect(Number(t.team)).toBe(5000);
      expect(Number(t.estimating)).toBe(4000);
      expect(Number(t.reps[key(1)])).toBe(1500);
      const now = (await one<Targets>("select month_targets() v"))!;
      expect(now.team).toBeNull();
      expect(now.reps[key(1)]).toBeUndefined();
      // Clearing the box removes the target.
      await db.exec("select set_rep_target(jsonb_build_object('user', " + uid(1) + ", 'amount', '', 'month', " + month(1) + "))");
      expect((await one<Targets>("select month_targets(" + month(1) + ") v"))!.reps[key(1)]).toBeUndefined();
    }));
  it("refuses other months and refuses a BDE", () =>
    isolated(async () => {
      await as(3);
      await fails("select month_targets(" + month(2) + ")", /this month or next month/);
      await fails("select set_rep_target(jsonb_build_object('user', " + uid(1) + ", 'amount', '10', 'month', " + month(-1) + "))", /this month or next month/);
      await as(1);
      await fails("select month_targets()", /Only an admin/);
      await fails("select set_rep_target(jsonb_build_object('user', " + uid(1) + ", 'amount', '10'))", /Only an admin/);
    }));
});

describe("Dialer mode match check (decision 109)", () => {
  it("names another BDE's company and owner but not its next step date", () =>
    isolated(async () => {
      await db.exec("reset role");
      const name = await one<string>("select name v from companies where id=" + uid(5));
      const q = "select dialer_matches(jsonb_build_object('company', '" + name!.replace(/'/g, "''") + "')) v";
      type M = { crm: { id: string; owner: string; mine: boolean; due: string | null }[] };
      await as(2);
      const other = (await one<M>(q))!.crm.find((x) => x.id === key(5))!;
      expect(other.owner).toBe("Demo Rep");
      expect(other.mine).toBe(false);
      expect(other.due).toBeNull();
      await as(1);
      const own = (await one<M>(q))!.crm.find((x) => x.id === key(5))!;
      expect(own.mine).toBe(true);
      expect(own.due).not.toBeNull();
    }));
});
