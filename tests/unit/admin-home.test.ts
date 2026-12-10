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
  it("opens a list behind every number, and each list is as long as its number", () =>
    isolated(async () => {
      await winAndCheck();
      await db.exec("reset role");
      await db.exec(
        "insert into activities(company_id,user_id,type,outcome,direction,occurred_at,source) values(" +
          uid(5) + "," + uid(1) + ",'call','connected','outbound',now(),'manual')",
      );
      await as(3);
      const list = async (p: Record<string, unknown>) =>
        (await db.query<{ l: Row[] }>("select admin_list('" + JSON.stringify(p) + "') l")).rows[0].l;
      const h = await home();
      // The strip: the whole team.
      expect(await list({ kind: "unpaid" })).toHaveLength(Number(h.strip.unpaid_jobs));
      expect(await list({ kind: "open_jobs" })).toHaveLength(Number(h.strip.open_jobs));
      expect(await list({ kind: "plans" })).toHaveLength(Number(h.strip.plans));
      expect(await list({ kind: "won" })).toHaveLength(Number(h.strip.won));
      expect(await list({ kind: "overdue" })).toHaveLength(Number(h.strip.overdue));
      const owed = await list({ kind: "unpaid" });
      expect(owed[0]).toMatchObject({ company_id: key(5), owner: "Demo Rep" });
      expect(Number(owed[0].amount)).toBe(450);
      // Every row of the three tables, for each BDE.
      for (const n of [1, 2]) {
        const rep = key(n);
        const s = row(h.shift_rows, n), g = row(h.stage_rows, n), f = row(h.funnel_rows, n);
        expect(await list({ kind: "shift_followups", rep })).toHaveLength(Number(s.done) + Number(s.still_due));
        expect(await list({ kind: "overdue", rep })).toHaveLength(Number(s.overdue));
        expect(await list({ kind: "calls", rep })).toHaveLength(Number(s.calls));
        expect(await list({ kind: "connected", rep })).toHaveLength(Number(s.connected));
        expect(await list({ kind: "shift_samples", rep })).toHaveLength(Number(s.samples));
        expect(await list({ kind: "dialer", rep })).toHaveLength(Number(s.dialer));
        for (const stage of ["new_lead", "samples_sent", "project_asked", "awaiting_project"])
          expect(await list({ kind: "lead", stage, rep })).toHaveLength(g.leads?.[stage] ?? 0);
        expect(await list({ kind: "now_plans", rep })).toHaveLength(Number(g.plans));
        expect(await list({ kind: "now_price", rep })).toHaveLength(Number(g.price));
        expect(await list({ kind: "unpaid", rep })).toHaveLength(Number(g.won_unpaid));
        expect(await list({ kind: "samples", rep })).toHaveLength(Number(f.samples));
        expect(await list({ kind: "plans", rep })).toHaveLength(Number(f.plans));
        expect(await list({ kind: "price", rep })).toHaveLength(Number(f.price));
        expect(await list({ kind: "won", rep })).toHaveLength(Number(f.won));
      }
      expect((await list({ kind: "calls", rep: key(1) })).length).toBeGreaterThan(0);
      // Paid: nothing until the payment is checked, then one line of $450.
      expect(await list({ kind: "paid" })).toHaveLength(0);
      await db.exec("select admin_action('" + JSON.stringify({ kind: "check_payment", payment: h.attention.payments.rows[0].payment }) + "')");
      const paid = await list({ kind: "paid", rep: key(1) });
      expect(paid).toHaveLength(1);
      expect(Number(paid[0].amount)).toBe(450);
      // A BDE cannot open any list.
      await as(1);
      await expect(db.exec("select admin_list('{\"kind\":\"paid\"}')")).rejects.toThrow(/Only an admin/);
    }));
  it("takes a custom period and can return every line of a Needs attention list", () =>
    isolated(async () => {
      await winAndCheck();
      const h = await home({ period: "custom", from: "2026-01-01", to: "2026-01-31" });
      expect(h.period).toMatchObject({ key: "custom", from: "2026-01-01", to: "2026-01-31" });
      expect(h.strip.plans).toBe(0);
      await db.exec("savepoint s");
      await expect(home({ period: "custom", from: "2026-02-01", to: "2026-01-01" })).rejects.toThrow(/Pick a start date/);
      await db.exec("rollback to savepoint s");
      expect((await home({ flags: 500 })).attention.payments.rows).toHaveLength(1);
    }));
  it("tells every admin when a BDE reports a payment", () =>
    isolated(async () => {
      await winAndCheck();
      await db.exec("reset role");
      const n = (await db.query<{ body: string; user_id: string }>("select body, user_id::text from notifications where type='payment_reported'")).rows;
      expect(n.length).toBeGreaterThan(0);
      expect(n.map((x) => x.user_id)).toContain(key(3));
      expect(n.map((x) => x.user_id)).not.toContain(key(1));
      expect(n[0].body).toContain("$450.00 on ");
      expect(n[0].body).toContain("reported by Demo Rep");
    }));
});
