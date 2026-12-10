// Stage 7B (PLAN-7): the admin home loads with one call, admin_home. These tests check its numbers
// against the demo records: company 5 (BDE 1) has job 8 at Price sent, $450, and job 9 at Plans received.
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
type Row = Record<string, number | string | null> & { leads?: Record<string, number> | null };
type Home = {
  period: { key: string; from: string; to: string };
  strip: Record<string, number | null>;
  reps: { id: string; name: string }[];
  shift_rows: Row[];
  stage_rows: Row[];
  funnel_rows: Row[];
  attention: Record<string, { count: number; rows: Row[] }>;
  closest: Row[];
};
const home = async (p: Record<string, unknown> = {}) =>
  (await db.query<{ h: Home }>("select admin_home('" + JSON.stringify(p) + "') h")).rows[0].h;
const row = (rows: Row[], n: number) => rows.find((r) => r.id === key(n))!;
// BDE 1 wins job 8 and reports the full $450; the admin checks it.
const winAndCheck = async () => {
  await as(1);
  await db.exec("update deals set stage='won',won_amount=450,payment_terms='pay_after_preview' where id=" + uid(8));
  await db.exec("insert into payments(deal_id,amount,received_at,method) values(" + uid(8) + ",450,(now() at time zone 'Asia/Karachi')::date,'other')");
  await as(3);
};

describe("Admin home", () => {
  it("is for admins only", () =>
    isolated(async () => {
      await as(1);
      await expect(db.exec("select admin_home()")).rejects.toThrow(/Only an admin/);
    }));
  it("counts the open jobs, their weighted value and each BDE's pipeline", () =>
    isolated(async () => {
      await as(3);
      const h = await home();
      expect(h.period.key).toBe("month");
      expect(h.strip.open_jobs).toBe(2);
      // $450 at Price sent (55%) plus a $300 default at Plans received (25%).
      expect(Number(h.strip.weighted)).toBe(450 * 0.55 + 300 * 0.25);
      const rep = row(h.stage_rows, 1);
      expect(rep.plans).toBe(1);
      expect(rep.price).toBe(1);
      expect(rep.won_unpaid).toBe(0);
      expect(Number(rep.open_value)).toBe(750);
      // A company with an open job is counted under its job, not as a lead.
      const leads = Object.values(rep.leads ?? {}).reduce((a, b) => a + b, 0);
      const owned = (await db.query<{ n: number }>(
        "select count(*)::int n from companies c where owner_id=" + uid(1) +
          " and deleted_at is null and lifecycle not in ('nurture','not_a_fit','do_not_contact') and not exists(select from deals d where d.company_id=c.id and d.deleted_at is null and d.stage in ('plans_received','price_sent'))",
      )).rows[0].n;
      expect(leads).toBe(owned);
      expect(h.closest.map((c) => c.id)).toEqual([key(8), key(9)]);
      expect(h.closest[0].stage).toBe("price_sent");
      expect(h.closest[0].next_purpose).toBeTruthy();
    }));
  it("shows a reported payment as waiting, then as paid once it is checked", () =>
    isolated(async () => {
      await winAndCheck();
      let h = await home();
      expect(h.attention.payments.count).toBe(1);
      expect(Number(h.attention.payments.rows[0].amount)).toBe(450);
      expect(Number(h.strip.paid)).toBe(0);
      expect(Number(h.strip.unpaid)).toBe(450);
      expect(h.strip.unpaid_jobs).toBe(1);
      expect(row(h.stage_rows, 1).won_unpaid).toBe(1);
      expect(h.strip.target).toBe(null);
      await db.exec("select admin_action('" + JSON.stringify({ kind: "check_payment", payment: h.attention.payments.rows[0].payment }) + "')");
      h = await home();
      expect(h.attention.payments).toBeUndefined();
      expect(Number(h.strip.paid)).toBe(450);
      expect(Number(h.strip.paid_estimating) + Number(h.strip.paid_design)).toBe(450);
      expect(Number(h.strip.unpaid)).toBe(0);
      expect(h.strip.won).toBe(1);
      const f = row(h.funnel_rows, 1);
      expect(f.won).toBe(1);
      expect(Number(f.paid)).toBe(450);
      // $450 is under the $1,000 line, so no commission yet.
      expect(f.commission_pkr).toBe(0);
      expect(Number(row(h.funnel_rows, 2).paid)).toBe(0);
    }));
  it("filters by BDE, by campaign and by period", () =>
    isolated(async () => {
      await winAndCheck();
      const pay = (await home()).attention.payments.rows[0].payment;
      await db.exec("select admin_action('" + JSON.stringify({ kind: "check_payment", payment: pay }) + "')");
      const other = await home({ rep: key(2) });
      expect(other.shift_rows.map((r) => r.id)).toEqual([key(2)]);
      expect(other.strip.open_jobs).toBe(0);
      expect(Number(other.strip.paid)).toBe(0);
      const camp = (await db.query<{ c: string }>("select campaign::text c from deals where id=" + uid(8))).rows[0].c;
      const off = await home({ campaign: camp === "design" ? "estimating" : "design" });
      expect(Number(off.strip.paid)).toBe(0);
      expect(Number((await home({ campaign: camp })).strip.paid)).toBe(450);
      const last = await home({ period: "last_month" });
      expect(last.period.key).toBe("last_month");
      expect(Number(last.strip.paid)).toBe(0);
      expect(last.period.to < (await home()).period.from).toBe(true);
      expect(Number((await home({ period: "quarter" })).strip.paid)).toBe(450);
    }));
  it("counts this shift's work for each BDE", () =>
    isolated(async () => {
      await as(3);
      const before = row((await home()).shift_rows, 1);
      await db.exec("reset role");
      await db.exec(
        "insert into activities(company_id,user_id,type,outcome,direction,occurred_at,source) values(" +
          uid(5) + "," + uid(1) + ",'call','connected','outbound',now(),'manual')",
      );
      await as(3);
      const after = row((await home()).shift_rows, 1);
      expect(Number(after.calls)).toBe(Number(before.calls) + 1);
      expect(Number(after.connected)).toBe(Number(before.connected) + 1);
      expect(after.last_log).toBeTruthy();
    }));
  it("lists a price that nobody chased for 3 days, and a bid coming with no price", () =>
    isolated(async () => {
      await db.exec("update activities set occurred_at=occurred_at-interval '20 days' where deal_id in (" + uid(8) + "," + uid(9) + ")");
      await db.exec("update deals set price_sent_at=now()-interval '5 days',plans_received_at=now()-interval '20 days' where id=" + uid(8));
      await db.exec("update deals set plans_received_at=now()-interval '20 days',bid_due_date=(now() at time zone 'America/Chicago')::date+2 where id=" + uid(9));
      await as(3);
      const a = (await home()).attention;
      expect(a.price_not_chased.rows.map((r) => r.key)).toContain(key(8));
      expect(a.bid_no_price.rows.map((r) => r.key)).toContain(key(9));
      expect(a.job_idle.rows.map((r) => r.key)).toContain(key(9));
      // Every active record in the demo has its next step.
      expect(a.no_next_step).toBeUndefined();
    }));
});
