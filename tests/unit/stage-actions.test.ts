import { beforeAll, afterAll, describe, it, expect } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { database, key } from "../database/fixture";

// Stage 6B, part 2: the stage dialogs' single action, and the Pipeline data.
let db: PGlite;
beforeAll(async () => {
  db = await database();
}, 60000);
afterAll(async () => {
  await db?.close();
});
const ridgeline = key(5),
  cobalt = key(7),
  harbor = key(8),
  lakeview = key(9);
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
const act = (p: Record<string, unknown>) =>
  db.query("select stage_action($1) v", [p]);
async function fails(p: Record<string, unknown>, re: RegExp) {
  await db.exec("savepoint expected");
  await expect(act(p)).rejects.toThrow(re);
  await db.exec("rollback to savepoint expected");
}
const rule = () => db.exec("set constraints all immediate");
const nextWeek = { channel: "call", purpose: "Ask what is next", date: "2030-01-08" };

describe("Stage actions", () => {
  it("records plans as a new job and moves the company's next step onto it", () =>
    isolated(async () => {
      // Only the next step is needed: no drawings link, bid date or name (decision 75).
      await fails({ company: cobalt, kind: "plans" }, /next step/);
      const job = await v<string>("select stage_action($1) v", [
        {
          company: cobalt,
          kind: "plans",
          next: { channel: "call", purpose: "Send the price", date: "2030-01-09" },
        },
      ]);
      expect(await v<string>("select name v from deals where id=$1", [job])).toMatch(/^New job, \w{3} \d{1,2} \w{3}$/);
      await db.query("select stage_action($1)", [{ company: cobalt, deal: job, kind: "rename", name: "Fire Station 12" }]);
      expect(await v<string>("select name v from deals where id=$1", [job])).toBe("Fire Station 12");
      await fails({ company: cobalt, deal: job, kind: "rename", name: " " }, /job name/);
      expect(
        await v<string>("select stage::text v from deals where id=$1", [job]),
      ).toBe("plans_received");
      expect(
        await v<number>(
          "select count(*)::int v from followups where company_id=$1 and status='open' and deal_id is null",
          [cobalt],
        ),
      ).toBe(0);
      expect(
        await v<string>(
          "select display_stage v from company_stages where id=$1",
          [cobalt],
        ),
      ).toBe("plans_received");
      await rule();
    }));

  it("sends a price, wins, delivers and takes payment, keeping exactly one next step throughout", () =>
    isolated(async () => {
      await fails({ company: ridgeline, deal: lakeview, kind: "price" }, /Price must be more than \$0/);
      await act({ company: ridgeline, deal: lakeview, kind: "price", price: 300, delivery: "2030-01-10" });
      await rule();
      await act({ company: ridgeline, deal: lakeview, kind: "won", terms: "pay_after_preview" });
      await rule();
      expect(
        await v<string>("select won_amount::text v from deals where id=$1", [lakeview]),
      ).toBe("300.00");
      await act({ company: ridgeline, deal: lakeview, kind: "delivered" });
      await rule();
      await act({ company: ridgeline, deal: lakeview, kind: "payment", amount: 300, method: "Payoneer" });
      await rule();
      expect(
        await v<string>("select amount_paid::text v from deals where id=$1", [lakeview]),
      ).toBe("300.00");
    }));

  it("needs the company's next step when its last open job is lost", () =>
    isolated(async () => {
      await act({ company: ridgeline, deal: harbor, kind: "lost", reason: "Price too high" });
      await fails(
        { company: ridgeline, deal: lakeview, kind: "lost", reason: "Did it in-house" },
        /next step for this company/,
      );
      await act({ company: ridgeline, deal: lakeview, kind: "lost", reason: "Did it in-house", next: nextWeek });
      await rule();
      expect(
        await v<string>(
          "select purpose v from followups where company_id=$1 and deal_id is null and status='open'",
          [ridgeline],
        ),
      ).toBe("Ask what is next");
      expect(
        await v<string>("select lead_stage::text v from companies where id=$1", [ridgeline]),
      ).toBe("project_asked");
    }));

  it("moves a company to nurture only when no job is open, and refuses another rep's record", async () => {
    await isolated(async () => {
      await fails({ company: ridgeline, kind: "nurture" }, /Close the open jobs/);
      await act({ company: cobalt, kind: "nurture", reason: "Slow season" });
      await rule();
      expect(
        await v<string>("select display_stage v from company_stages where id=$1", [cobalt]),
      ).toBe("nurture");
    });
    await isolated(() => fails({ company: cobalt, kind: "nurture" }, /read-only/), 2);
  });
});

describe("Pipeline data", () => {
  it("lists leads by stage and open jobs with value, weight and next step", () =>
    isolated(async () => {
      const board = await v<{
        leads: { name: string; stage: string; late: boolean }[];
        jobs: { name: string; stage: string; weighted: number; next_purpose: string }[];
      }>("select pipeline_board($1) v", [key(1)]);
      expect(board.leads.map((l) => l.name)).toEqual(["Cobalt Mechanical"]);
      expect(board.leads[0].stage).toBe("samples_sent");
      expect(board.leads[0].late).toBe(true);
      const harborJob = board.jobs.find((j) => j.name === "Harbor Point Medical Office");
      expect(harborJob?.stage).toBe("price_sent");
      expect(Number(harborJob?.weighted)).toBeCloseTo(247.5);
      expect(harborJob?.next_purpose).toBe("Confirm the price arrived");
      expect(board.jobs).toHaveLength(2);
    }));
});
