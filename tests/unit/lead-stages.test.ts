import { beforeAll, afterAll, describe, it, expect } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { database, key } from "../database/fixture";
import type { Reminder } from "../../src/lib/logging";

// Stage 6B, part 1: lead stages, Delivered, softer price checks (decisions 31 to 35).
let db: PGlite;
beforeAll(async () => {
  db = await database();
}, 60000);
afterAll(async () => {
  await db?.close();
});
const cobalt = key(7); // rep 1's company with no jobs
const ridgeline = key(5); // rep 1's company with two open jobs
const harbor = key(8); // Ridgeline's job at Price sent
const lakeview = key(9); // Ridgeline's job at Plans received

async function isolated(fn: () => Promise<void>, rep = 1) {
  await db.exec("begin");
  try {
    await db.exec("set local role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,true)", [
      key(rep),
    ]);
    await fn();
  } finally {
    await db.exec("rollback");
  }
}
async function v<T>(sql: string, params: unknown[] = []) {
  return (await db.query<{ v: T }>(sql, params)).rows[0]?.v;
}
const stage = (id: string) =>
  v<string>("select lead_stage::text v from companies where id=$1", [id]);
const shown = (id: string) =>
  v<string>("select display_stage v from company_stages where id=$1", [id]);
const cadence = (id: string, deal: string | null = null) =>
  v<string>(
    "select c.key v from cadence_runs r join cadences c on c.id=r.cadence_id where r.company_id=$1 and r.deal_id is not distinct from $2 and r.status='active'",
    [id, deal],
  );
const openStep = (id: string, deal: string | null = null) =>
  db
    .query<{ due_date: string; purpose: string; cadence_step: number }>(
      "select due_date::text,purpose,cadence_step from followups where company_id=$1 and deal_id is not distinct from $2 and status='open'",
      [id, deal],
    )
    .then((r) => r.rows);
const rule = () => db.exec("set constraints all immediate");
// Cadence steps are internal; read them as the database owner, then return to the rep.
async function asOwner<T>(fn: () => Promise<T>) {
  await db.exec("reset role");
  try {
    return await fn();
  } finally {
    await db.exec("set local role authenticated");
  }
}
// Expected failures run inside a savepoint so the test's transaction survives them.
async function fails(sql: string, params: unknown[], re: RegExp) {
  await db.exec("savepoint expected");
  await expect(db.query(sql, params)).rejects.toThrow(re);
  await db.exec("rollback to savepoint expected");
}

describe("Lead stages", () => {
  it("starts a prospect without samples at New lead, then moves it to Samples sent when samples go out", () =>
    isolated(async () => {
      const id = await v<string>(
        "select create_prospect('Stage QA','Sam','Pine','sam@stageqa.example',null,'America/Chicago',false,'{}','call','Send samples',current_date+1) v",
      );
      expect(await stage(id)).toBe("new_lead");
      expect(await cadence(id)).toBe("new");
      await db.query(
        "insert into activities(company_id,type,sample_set_ids) values($1,'samples_sent','{}')",
        [id],
      );
      expect(await stage(id)).toBe("samples_sent");
      expect(await cadence(id)).toBe("samples");
      await rule();
    }));

  // Stage 6D (QA item 4): a move on the ladder makes the open follow-up the new cadence's first step.
  it("moves to Project asked with a timeline entry, starts its first step, and repeats weekly", () =>
    isolated(async () => {
      await db.query("select move_lead_stage($1,'project_asked')", [cobalt]);
      expect(await stage(cobalt)).toBe("project_asked");
      expect(await shown(cobalt)).toBe("project_asked");
      expect(await cadence(cobalt)).toBe("asked");
      expect((await openStep(cobalt))[0].purpose).toBe("Ask what they are bidding next");
      expect((await openStep(cobalt))[0].due_date).toBe(
        await v<string>("select next_weekday((now() at time zone 'America/Phoenix')::date+7)::text v"),
      );
      expect(
        await v<string>(
          "select meta->>'to_stage' v from activities where company_id=$1 and type='stage_change' and meta->>'scope'='lead'",
          [cobalt],
        ),
      ).toBe("project_asked");
      const run = await v<string>(
        "select id v from cadence_runs where company_id=$1 and status='active'",
        [cobalt],
      );
      // Steps alternate call and email, a week apart, and never run out.
      const steps = await asOwner(() =>
        db.query<{ c: string; d: number }>(
          "select s->>'channel' c,(s->>'date')::date-(select (started_at at time zone 'America/Phoenix')::date from cadence_runs where id=$1) d from generate_series(0,3) i,crm_private.cadence_step($1,i) s",
          [run],
        ),
      );
      expect(steps.rows.map((r) => r.c)).toEqual([
        "call",
        "email",
        "call",
        "email",
      ]);
      expect(steps.rows[3].d).toBeGreaterThanOrEqual(28);
      await rule();
    }));

  it("needs only the expected date for Awaiting project and times follow-ups from that date", () =>
    isolated(async () => {
      await fails(
        "select move_lead_stage($1,'awaiting_project')",
        [cobalt],
        /when they expect/,
      );
      // No job name: clients rarely name the project (decision 74).
      await db.query(
        "select move_lead_stage($1,'awaiting_project',null,'2030-01-07')",
        [cobalt],
      );
      expect(
        await v<string>(
          "select coalesce(awaiting_job,'none')||' '||awaiting_expected_date v from companies where id=$1",
          [cobalt],
        ),
      ).toBe("none 2030-01-07");
      const run = await v<string>(
        "select id v from cadence_runs where company_id=$1 and status='active'",
        [cobalt],
      );
      // Monday 7 Jan expected: first call Tuesday 8 Jan.
      expect(
        await asOwner(() =>
          v<string>("select crm_private.cadence_step($1,0)->>'date' v", [run]),
        ),
      ).toBe("2030-01-08");
      // Moving back is allowed for the rep and clears the awaiting details.
      await db.query("select move_lead_stage($1,'project_asked')", [cobalt]);
      expect(
        await v<string>(
          "select coalesce(awaiting_job,'none') v from companies where id=$1",
          [cobalt],
        ),
      ).toBe("none");
      await rule();
    }));

  it("refuses a lead stage while a job is open, and on another rep's company", async () => {
    await isolated(() =>
      fails(
        "select move_lead_stage($1,'project_asked')",
        [ridgeline],
        /open job/,
      ),
    );
    await isolated(
      () =>
        fails(
          "select move_lead_stage($1,'project_asked')",
          [cobalt],
          /read-only/,
        ),
      2,
    );
  });

  it("logs, schedules and moves in one action, and rolls everything back when the move is incomplete", () =>
    isolated(async () => {
      const task = (
        await v<{ tasks: Reminder[] }>("select record_work($1) v", [cobalt])
      ).tasks[0];
      const p = {
        company: cobalt,
        task: task.id,
        token: randomUUID(),
        revision: task.revision,
        date: "2030-01-08",
        channel: "call",
        purpose: "Ask if the plans are out",
        type: "call",
        outcome: "connected",
        body: "She will send the fire station set Monday.",
        lead_stage: "awaiting_project",
        awaiting_expected_date: "",
      };
      await fails("select submit_work_and_move('log',$1)", [p], /when they expect/);
      expect(
        await v<number>(
          "select count(*)::int v from activities where company_id=$1 and type='call'",
          [cobalt],
        ),
      ).toBe(0);
      await db.query("select submit_work_and_move('log',$1)", [
        { ...p, awaiting_expected_date: "2030-01-07" },
      ]);
      expect(await stage(cobalt)).toBe("awaiting_project");
      const step = await openStep(cobalt);
      expect(step).toHaveLength(1);
      expect(step[0].due_date).toBe("2030-01-08");
      expect(step[0].cadence_step).toBe(0);
      await rule();
    }));
});

describe("Jobs: price, won, delivered", () => {
  it("lets a price go out without 'priced by' or 'package confirmed', but not without price and delivery date", () =>
    isolated(async () => {
      await fails(
        "update deals set stage='price_sent',price_amount=300 where id=$1",
        [lakeview],
        /delivery date/,
      );
      await db.query(
        "update deals set stage='price_sent',price_amount=300,delivery_date=current_date+2,priced_by=null,package_confirmed=false where id=$1",
        [lakeview],
      );
      expect(
        await v<string>("select stage::text v from deals where id=$1", [
          lakeview,
        ]),
      ).toBe("price_sent");
      await rule();
    }));

  it("checks delivery first for pay after preview, then chases payment from the delivery day", () =>
    isolated(async () => {
      await db.query(
        "update deals set stage='won',payment_terms='pay_after_preview' where id=$1",
        [harbor],
      );
      expect(await shown(ridgeline)).toBe("won");
      expect(await cadence(ridgeline, harbor)).toBe("delivery");
      expect((await openStep(ridgeline, harbor))[0].purpose).toMatch(
        /preview went out/,
      );
      await db.query("select mark_delivered($1)", [harbor]);
      expect(await cadence(ridgeline, harbor)).toBe("payment");
      await fails("select mark_delivered($1)", [harbor], /already/);
      await fails("select mark_delivered($1)", [lakeview], /won job/);
      await rule();
    }));

  it("chases payment straight away for upfront terms", () =>
    isolated(async () => {
      await db.query(
        "update deals set stage='won',payment_terms='upfront' where id=$1",
        [harbor],
      );
      expect(await cadence(ridgeline, harbor)).toBe("payment");
      await rule();
    }));

  it("returns the company to Project asked when its last open job is lost", () =>
    isolated(async () => {
      await db.query(
        "update deals set stage='lost',lost_reason='Price too high' where id=$1",
        [harbor],
      );
      expect(await shown(ridgeline)).toBe("plans_received");
      expect(await stage(ridgeline)).not.toBe("project_asked");
      await db.query(
        "insert into followups(company_id,channel,purpose,due_date) values($1,'call','Ask what is next',current_date+3)",
        [ridgeline],
      );
      await db.query(
        "update followups set status='cancelled' where deal_id in ($1,$2) and status='open'",
        [harbor, lakeview],
      );
      await db.query(
        "update deals set stage='lost',lost_reason='Did it in-house' where id=$1",
        [lakeview],
      );
      expect(await stage(ridgeline)).toBe("project_asked");
      expect(await shown(ridgeline)).toBe("project_asked");
      expect(await cadence(ridgeline)).toBe("lost");
      await rule();
    }));
});
