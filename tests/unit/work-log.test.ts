import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { database, key } from "../database/fixture";
import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { callbackTime } from "../../src/lib/logging";
import type { Reminder } from "../../src/lib/logging";
let db: PGlite;
beforeAll(async () => {
  db = await database();
}, 60000);
afterAll(async () => {
  await db?.close();
});
async function isolated(fn: () => Promise<void>) {
  await db.exec("begin");
  try {
    await db.exec("set local role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,true)", [
      key(1),
    ]);
    await fn();
  } finally {
    await db.exec("rollback");
  }
}
async function scalar<T>(sql: string, params: unknown[] = []) {
  return (await db.query<{ v: T }>(sql, params)).rows[0].v;
}
async function task(id = key(5)) {
  return (await scalar<{ tasks: Reminder[] }>("select record_work($1) v", [id]))
    .tasks[0];
}
const payload = (f: Reminder) => ({
  company: key(5),
  task: f.id,
  token: randomUUID(),
  revision: f.revision,
  date: "2030-01-10",
  channel: "call",
  purpose: "Review the price",
  type: "call",
  outcome: "connected",
  body: "Scope confirmed.",
});
const send = (p: unknown, mode = "log") =>
  scalar<string>("select submit_work($1,$2) v", [mode, p]);
describe("Logging and scheduling", () => {
  it("links the call to exactly one completed reminder, preserves the other job, and safely retries", () =>
    isolated(async () => {
      const f = await task(),
        p = payload(f),
        id = await send(p);
      expect(await send(p)).toBe(id);
      expect(
        await scalar<number>(
          "select count(*)::int v from followups where completed_activity_id=$1",
          [id],
        ),
      ).toBe(1);
      expect(
        await scalar<number>(
          "select count(*)::int v from followups where company_id=$1 and status='open'",
          [key(5)],
        ),
      ).toBe(2);
      expect(
        await scalar<number>(
          "select count(*)::int v from activities where id=$1 and deal_id=$2",
          [id, f.deal_id],
        ),
      ).toBe(1);
      await expect(send({ ...p, token: randomUUID() })).rejects.toThrow(
        /changed/,
      );
    }));
  for (const missing of ["date", "purpose", "channel", "outcome"])
    it("rolls back without " + missing, () =>
      isolated(async () => {
        const f = await task();
        await db.exec("savepoint attempt");
        await expect(
          send({ ...payload(f), [missing]: null }),
        ).rejects.toThrow();
        await db.exec("rollback to attempt");
        expect((await task()).id).toBe(f.id);
        expect(
          await scalar<number>(
            "select count(*)::int v from activities where body='Scope confirmed.'",
          ),
        ).toBe(0);
      }),
    );
  it("prevents a BDE logging on another owner's task", () =>
    isolated(async () => {
      const f = await task();
      await db.query("select set_config('request.jwt.claim.sub',$1,true)", [
        key(2),
      ]);
      await expect(send(payload(f))).rejects.toThrow(/read-only/);
    }));
  it("snoozes the existing reminder without completing it, and reports the third snooze", () =>
    isolated(async () => {
      const f = await task();
      for (let i = 0; i < 3; i++) {
        const t = await scalar<{ tasks: Reminder[] }>(
          "select record_work($1) v",
          [key(5)],
        );
        const current = t.tasks.find((x) => x.id === f.id)!;
        await send(payload(current), "snooze");
      }
      expect(
        await scalar<number>(
          "select snooze_count v from followups where id=$1 and status='open'",
          [f.id],
        ),
      ).toBe(3);
      await db.query("select set_config('request.jwt.claim.sub',$1,true)", [
        key(3),
      ]);
      expect(
        await scalar<number>(
          "select count(*)::int v from notifications where type='snooze_review'",
        ),
      ).toBe(1);
    }));
  it("starts the samples cadence on capture; day 5 follows seller-local dates, with weekends moved to Monday", () =>
    isolated(async () => {
      const id = await scalar<string>(
        "select create_prospect('Sample QA','Alex','Pine','team@sampleqa.example',null,'America/New_York',true,array[(select id from sample_sets where is_active order by name limit 1)],'call','Check samples',current_date+2) v",
      );
      const f = await task(id);
      expect(f.plan.key).toBe("samples");
      expect(f.plan.suggestion.channel).toBe("email");
      expect(f.plan.suggestion.offset_days).toBe(5);
      expect([0, 6]).not.toContain(
        new Date(f.plan.suggestion.date + "T12:00:00Z").getUTCDay(),
      );
      await send({ ...payload(f), company: id });
      expect((await task(id)).plan.index).toBe(1);
    }));
  it("aligns time callbacks with PKT across summer, winter and US clock changes", () => {
    expect(
      callbackTime("2027-06-14", "10:00", "America/New_York")?.toISOString(),
    ).toBe("2027-06-14T14:00:00.000Z");
    expect(
      callbackTime("2027-01-14", "10:00", "America/New_York")?.toISOString(),
    ).toBe("2027-01-14T15:00:00.000Z");
    expect(callbackTime("2027-03-14", "02:30", "America/New_York")).toBeNull();
    expect(
      callbackTime("2027-11-07", "01:30", "America/New_York")?.toISOString(),
    ).toBe("2027-11-07T06:30:00.000Z");
  });
});
it("places a Monday bid call on Friday and moves a Saturday cadence step to Monday", async () => {
  await db.exec("begin");
  try {
    const run = await scalar<string>(
      "select crm_private.begin_cadence($1,$2,'price','2030-01-04 16:00:00Z',true) v",
      [key(5), key(8)],
    );
    await db.query("update deals set bid_due_date='2030-01-14' where id=$1", [
      key(8),
    ]);
    const steps = await scalar<{ date: string; bid_eve?: boolean }[]>(
      "select jsonb_agg(crm_private.cadence_step($1,i) order by i) v from generate_series(0,3) i",
      [run],
    );
    expect(steps[0].date).toBe("2030-01-07");
    expect(steps.find((s) => s.bid_eve)?.date).toBe("2030-01-11");
  } finally {
    await db.exec("rollback");
  }
});
it("rejects a skipped local hour and stores the later fall-back callback as a UTC instant", () =>
  isolated(async () => {
    const f = await task();
    await db.exec("savepoint gap");
    await expect(
      send({ ...payload(f), date: "2027-03-14", time: "02:30" }),
    ).rejects.toThrow(/daylight saving/);
    await db.exec("rollback to gap");
    await send({ ...payload(f), date: "2027-11-07", time: "01:30" });
    expect(
      await scalar<boolean>(
        "select due_at='2027-11-07 07:30Z'::timestamptz v from followups where deal_id=$1 and status='open'",
        [f.deal_id],
      ),
    ).toBe(true);
  }));
