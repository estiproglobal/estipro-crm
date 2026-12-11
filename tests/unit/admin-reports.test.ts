// Stage 7D (PLAN-7): Reports v1. Users 1 and 2 are BDEs, 3 is the demo manager. Company 5 (BDE 1)
// has job 8 at Price sent ($450) and job 9 at Plans received.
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
const q = async <T,>(sql: string) => (await db.query<{ v: T }>(sql)).rows[0]?.v;
const fails = async (sql: string, why: RegExp) => {
  await db.exec("savepoint s");
  await expect(db.exec(sql)).rejects.toThrow(why);
  await db.exec("rollback to savepoint s");
};
type Row = Record<string, number | string | null>;
type Reports = {
  period: { key: string; from: string; to: string };
  funnel: Row[];
  activity: Row[];
  hours: Row[];
  discipline: Row[];
  money: { by_rep: Row[]; by_month: Row[]; aging: Row[] };
  time_in_stage: Row[];
  lost: Row[];
  closed: Row[];
};
const reports = async (p: Record<string, unknown> = {}) =>
  (await q<Reports>("select admin_reports('" + JSON.stringify(p) + "') v"))!;
const sum = (rows: Row[], k: string) => rows.reduce((n, r) => n + Number(r[k] ?? 0), 0);

describe("Reports: who can use them", () => {
  it("a BDE cannot read reports or log an export", () =>
    isolated(async () => {
      await as(1);
      await fails("select admin_reports()", /Only an admin/);
      await fails("select report_export_log('funnel', 3)", /Only an admin/);
    }));
});

describe("Reports: the numbers agree with the admin home", () => {
  it("funnel rows match the home's funnel, BDE by BDE", () =>
    isolated(async () => {
      await as(3);
      const r = await reports();
      const home = (await q<{ funnel_rows: Row[] }>("select admin_home() v"))!.funnel_rows;
      expect(r.funnel.length).toBe(home.length);
      for (const h of home) {
        const f = r.funnel.find((x) => x.id === h.id)!;
        for (const k of ["samples", "plans", "price", "won"]) expect(Number(f[k])).toBe(Number(h[k]));
        expect(Number(f.paid)).toBe(Number(h.paid));
      }
    }));
  it("follow-up discipline matches the home, and paid by BDE adds up to the paid total", () =>
    isolated(async () => {
      await system();
      // A checked payment this month on job 8, so there is money to count.
      await db.exec("update deals set stage='won', won_amount=450, payment_terms='pay_after_preview' where id=" + uid(8));
      await db.exec("insert into payments(deal_id, amount, received_at, method, verified_by, verified_at) values (" + uid(8) + ", 200, (now() at time zone 'Asia/Karachi')::date, 'Zelle', " + uid(3) + ", now())");
      await as(3);
      const r = await reports();
      const home = (await q<{ funnel_rows: Row[]; strip: Row }>("select admin_home() v"))!;
      for (const h of home.funnel_rows) {
        const d = r.discipline.find((x) => x.id === h.id)!;
        expect(Number(d.on_time)).toBe(Number(h.on_time));
        expect(Number(d.counted)).toBe(Number(h.counted));
        expect(Number(d.overdue)).toBe(Number(h.overdue));
      }
      expect(sum(r.money.by_rep, "paid")).toBe(Number(home.strip.paid));
      expect(sum(r.money.by_rep, "paid")).toBe(200);
      expect(Number(r.money.by_month.at(-1)!.paid)).toBe(200);
      expect(r.money.by_month.length).toBe(6);
      // $250 is still owed on the won job, in the first aging bucket.
      expect(Number(r.money.aging[0].owed)).toBe(250);
      expect(sum(r.money.aging, "jobs")).toBe(Number(home.strip.unpaid_jobs));
    }));
});

describe("Reports: activity, time in stage and loss reasons", () => {
  it("counts calls by BDE and day, and connected calls by PKT hour", () =>
    isolated(async () => {
      await system();
      await db.exec("insert into activities(company_id, user_id, type, outcome, source, occurred_at) values (" + uid(5) + ", " + uid(1) + ", 'call', 'connected', 'manual', now()), (" + uid(5) + ", " + uid(1) + ", 'call', 'no_answer', 'manual', now()), (" + uid(5) + ", " + uid(1) + ", 'email', null, 'manual', now())");
      await as(3);
      const before = await reports({ rep: key(2) });
      const r = await reports({ rep: key(1) });
      const today = await q<string>("select shift_day(now())::text v");
      const row = r.activity.find((x) => x.id === key(1) && x.day === today)!;
      expect(Number(row.calls)).toBeGreaterThanOrEqual(2);
      expect(Number(row.connected)).toBeGreaterThanOrEqual(1);
      expect(Number(row.emails)).toBeGreaterThanOrEqual(1);
      expect(sum(r.hours, "calls")).toBe(sum(r.activity, "calls"));
      expect(sum(r.hours, "connected")).toBe(sum(r.activity, "connected"));
      // The BDE filter keeps the other BDE's rows out.
      expect(before.activity.every((x) => x.id === key(2))).toBe(true);
    }));
  it("shows the median days between milestones and why jobs were lost", () =>
    isolated(async () => {
      await system();
      await db.exec("update companies set samples_sent_at = now() - interval '10 days' where id=" + uid(5));
      await db.exec("update deals set plans_received_at = now() - interval '6 days', price_sent_at = now() - interval '4 days' where id=" + uid(8));
      await db.exec("update deals set stage='lost', lost_reason='Price too high' where id=" + uid(8));
      await as(3);
      const r = await reports({ period: "custom", from: await q<string>("select (now() - interval '20 days')::date::text v"), to: await q<string>("select (now() at time zone 'Asia/Karachi')::date::text v") });
      const step = (k: string) => r.time_in_stage.find((x) => x.step === k)!;
      expect(r.time_in_stage.map((x) => x.step)).toEqual(["samples_to_plans", "plans_to_price", "price_to_decision"]);
      expect(Number(step("plans_to_price").median_days)).toBe(2);
      expect(Number(step("price_to_decision").median_days)).toBe(4);
      expect(Number(step("price_to_decision").jobs)).toBe(1);
      expect(r.lost).toEqual([expect.objectContaining({ reason: "Price too high", jobs: 1 })]);
      expect(Number(r.lost[0].value)).toBe(450);
    }));
  it("counts companies closed in the period by reason", () =>
    isolated(async () => {
      await system();
      await db.exec("update followups set status='cancelled' where status='open' and company_id=" + uid(7));
      await db.exec("update companies set lifecycle='not_a_fit', not_a_fit_reason='Too small' where id=" + uid(7));
      await as(3);
      const r = await reports();
      expect(r.closed).toContainEqual(expect.objectContaining({ kind: "not_a_fit", reason: "Too small", companies: 1 }));
    }));
  it("refuses a bad period and logs a report export", () =>
    isolated(async () => {
      await as(3);
      await fails("select admin_reports('{\"period\":\"custom\",\"from\":\"2026-12-10\",\"to\":\"2026-12-01\"}')", /start date and an end date/);
      await fails("select report_export_log('secrets', 1)", /Unknown report/);
      await db.exec("select report_export_log('funnel', 4)");
      await system();
      expect(await q("select after->>'rows' v from audit_log where action='export' and entity='report_funnel' and actor_id=" + uid(3))).toBe("4");
    }));
});
