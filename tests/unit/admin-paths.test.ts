// Stage 7A (decision 91): the admin paths, never tested on the live site (decision 56).
// Each test acts as the demo manager (user 3) or a BDE (users 1 and 2) under row security.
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
  db.exec(
    "set local role authenticated; set local request.jwt.claim.sub=" + uid(rep),
  );
const system = () => db.exec("reset role; set local request.jwt.claim.sub=''");
async function scalar(sql: string) {
  return Object.values(
    (await db.query<Record<string, unknown>>(sql)).rows[0],
  )[0];
}
async function isolated(run: () => Promise<void>) {
  await db.exec("begin");
  try {
    await run();
  } finally {
    await db.exec("rollback");
  }
}
const openSteps = (where: string) =>
  scalar(
    "select count(*)::int from followups where status='open' and " + where,
  );
// Company 5 (owner: BDE 1) has job 8 at Price sent ($450) and job 9 at Plans received.
const win = async () => {
  await as(1);
  await db.exec(
    "update deals set stage='won',payment_terms='pay_after_preview' where id=" +
      uid(8),
  );
  await db.exec(
    "insert into payments(deal_id,amount,received_at,method) values(" +
      uid(8) +
      ",450,current_date,'other')",
  );
};

describe("Admin paths: payments", () => {
  it("lets an admin check a payment, which then counts and marks the job paid", () =>
    isolated(async () => {
      await win();
      await as(3);
      await db.exec(
        "update payments set verified_at=now() where deal_id=" + uid(8),
      );
      await db.exec("set constraints all immediate");
      expect(
        await scalar("select payment_status from deals where id=" + uid(8)),
      ).toBe("paid");
      expect(
        await scalar(
          "select verified_by::text from payments where deal_id=" + uid(8),
        ),
      ).toBe(key(3));
    }));
  it("refuses a BDE who tries to check a payment", () =>
    isolated(async () => {
      await win();
      await as(1);
      await db.exec(
        "update payments set verified_at=now() where deal_id=" + uid(8),
      );
      // Row security hides the row from the update, so nothing is checked.
      await system();
      expect(
        await scalar(
          "select count(*)::int from payments where deal_id=" +
            uid(8) +
            " and verified_at is not null",
        ),
      ).toBe(0);
    }));
  it("GAP: nobody signed in can remove a payment typed in by mistake", () =>
    isolated(async () => {
      await win();
      await as(3);
      await expect(
        db.exec("delete from payments where deal_id=" + uid(8)),
      ).rejects.toThrow(/permission denied/);
    }));
  it("GAP: a won job with a mistaken payment cannot be reopened either", () =>
    isolated(async () => {
      await win();
      await as(3);
      await expect(
        db.exec("update deals set stage='price_sent' where id=" + uid(8)),
      ).rejects.toThrow(/Resolve the recorded payments/);
    }));
});

describe("Admin paths: reassign", () => {
  it("moves a company, its jobs and every open follow-up to the new owner", () =>
    isolated(async () => {
      await as(3);
      await db.exec(
        "select company_change('reassign','" +
          JSON.stringify({ ids: [key(5)], value: key(2) }) +
          "')",
      );
      await db.exec("set constraints all immediate");
      expect(
        await scalar("select owner_id::text from companies where id=" + uid(5)),
      ).toBe(key(2));
      expect(
        await scalar(
          "select count(*)::int from deals where company_id=" +
            uid(5) +
            " and owner_id<>" +
            uid(2),
        ),
      ).toBe(0);
      expect(
        await openSteps("company_id=" + uid(5) + " and owner_id<>" + uid(2)),
      ).toBe(0);
      expect(await openSteps("company_id=" + uid(5))).toBe(2);
    }));
  it("refuses a BDE who tries to reassign", () =>
    isolated(async () => {
      await as(1);
      await expect(
        db.exec(
          "select company_change('reassign','" +
            JSON.stringify({ ids: [key(5)], value: key(2) }) +
            "')",
        ),
      ).rejects.toThrow(/manager must reassign/);
    }));
});

describe("Admin paths: moving a job back and reopening", () => {
  it("lets an admin move a job from Price sent back to Plans received, keeping one next step", () =>
    isolated(async () => {
      await as(3);
      await db.exec(
        "update deals set stage='plans_received' where id=" + uid(8),
      );
      await db.exec("set constraints all immediate");
      expect(await openSteps("deal_id=" + uid(8))).toBe(1);
    }));
  it("refuses a BDE who tries to move a job back", () =>
    isolated(async () => {
      await as(1);
      await expect(
        db.exec("update deals set stage='plans_received' where id=" + uid(8)),
      ).rejects.toThrow(/Manager required/);
    }));
  it("GAP: reopening a lost job fails, because nothing sets the job's next step again", () =>
    isolated(async () => {
      await as(1);
      await db.exec(
        "select stage_action('" +
          JSON.stringify({
            company: key(5),
            deal: key(8),
            kind: "lost",
            reason: "Price too high",
          }) +
          "')",
      );
      await db.exec("set constraints all immediate");
      expect(await openSteps("deal_id=" + uid(8))).toBe(0);
      await as(3);
      await db.exec("set constraints all deferred");
      await db.exec("update deals set stage='price_sent' where id=" + uid(8));
      await expect(db.exec("set constraints all immediate")).rejects.toThrow(
        /exactly one next step/,
      );
    }));
  it("refuses a BDE who tries to reopen a Not a fit company", () =>
    isolated(async () => {
      // Company 6 (owner: BDE 2) has no jobs.
      await as(2);
      await db.exec(
        "select stage_action('" +
          JSON.stringify({
            company: key(6),
            kind: "not_a_fit",
            reason: "Too small",
          }) +
          "')",
      );
      await db.exec("set constraints all immediate");
      await expect(
        db.exec(
          "update companies set lifecycle='samples_sent' where id=" + uid(6),
        ),
      ).rejects.toThrow(/manager must reopen/);
    }));
  it("GAP: an admin reopening a Not a fit company fails for the same reason", () =>
    isolated(async () => {
      await as(2);
      await db.exec(
        "select stage_action('" +
          JSON.stringify({
            company: key(6),
            kind: "not_a_fit",
            reason: "Too small",
          }) +
          "')",
      );
      await db.exec("set constraints all immediate");
      await as(3);
      await db.exec("set constraints all deferred");
      await db.exec(
        "update companies set lifecycle='samples_sent' where id=" + uid(6),
      );
      await expect(db.exec("set constraints all immediate")).rejects.toThrow(
        /exactly one next step/,
      );
    }));
});
