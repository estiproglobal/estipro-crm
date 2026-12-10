// Stage 7A and 7B (decision 91, PLAN-7 section 2a): the admin paths, never tested on the live
// site (decision 56), and the admin actions of migration 30 that closed the gaps 7A found.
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
const json = (p: Record<string, unknown>) =>
  "'" + JSON.stringify(p).replaceAll("'", "''") + "'";
const admin = (p: Record<string, unknown>) =>
  db.exec("select admin_action(" + json(p) + ")");
const stage = (p: Record<string, unknown>) =>
  db.exec("select stage_action(" + json(p) + ")");
const strict = () => db.exec("set constraints all immediate");
const loose = () => db.exec("set constraints all deferred");
const next = {
  channel: "call",
  purpose: "Ask if they still need the price",
  date: "2027-01-06",
};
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
const payment = async () =>
  (await scalar(
    "select id::text from payments where deal_id=" + uid(8),
  )) as string;
const waiting = () => scalar("select jsonb_array_length(payments_waiting())");

describe("Admin paths: payments", () => {
  it("checks a payment: it counts, the job is paid and the BDE is told", () =>
    isolated(async () => {
      await win();
      await as(3);
      expect(await waiting()).toBe(1);
      await admin({ kind: "check_payment", payment: await payment() });
      await strict();
      expect(
        await scalar("select payment_status from deals where id=" + uid(8)),
      ).toBe("paid");
      expect(
        await scalar(
          "select verified_by::text from payments where deal_id=" + uid(8),
        ),
      ).toBe(key(3));
      expect(await waiting()).toBe(0);
      // Checking twice is refused.
      await expect(
        admin({ kind: "check_payment", payment: await payment() }),
      ).rejects.toThrow(/already checked/);
    }));
  it("tells the BDE when their payment is checked", () =>
    isolated(async () => {
      await win();
      await as(3);
      await admin({ kind: "check_payment", payment: await payment() });
      await system();
      expect(
        await scalar(
          "select count(*)::int from notifications where type='payment_checked' and user_id=" +
            uid(1),
        ),
      ).toBe(1);
    }));
  it("refuses a BDE: no check, no removal, and an empty waiting list", () =>
    isolated(async () => {
      await win();
      const id = await payment();
      await as(1);
      expect(await waiting()).toBe(0);
      await db.exec("savepoint s");
      for (const kind of ["check_payment", "reject_payment"]) {
        await expect(admin({ kind, payment: id, reason: "x" })).rejects.toThrow(
          /Only an admin/,
        );
        await db.exec("rollback to savepoint s");
      }
    }));
  it("removes a payment recorded by mistake: reason needed, chase resumes, it is on the timeline and in the audit log", () =>
    isolated(async () => {
      await win();
      const id = await payment();
      await as(3);
      await db.exec("savepoint s");
      await expect(
        admin({ kind: "reject_payment", payment: id }),
      ).rejects.toThrow(/Say why/);
      await db.exec("rollback to savepoint s");
      await admin({
        kind: "reject_payment",
        payment: id,
        reason: "Typed on the wrong job",
      });
      await strict();
      expect(
        await scalar(
          "select count(*)::int from payments where deal_id=" + uid(8),
        ),
      ).toBe(0);
      expect(
        await scalar("select payment_status from deals where id=" + uid(8)),
      ).toBe("awaiting");
      expect(
        await scalar("select amount_paid::float from deals where id=" + uid(8)),
      ).toBe(0);
      // The job keeps its one open step, and with no payment waiting the chase is no longer paused.
      expect(await openSteps("deal_id=" + uid(8))).toBe(1);
      expect(
        await scalar(
          "select body from activities where subject='Payment removed' and deal_id=" +
            uid(8),
        ),
      ).toBe("$450.00 removed by Demo Manager: Typed on the wrong job");
      await system();
      expect(
        await scalar(
          "select count(*)::int from audit_log where entity='payments' and lower(action)='delete'",
        ),
      ).toBe(1);
      expect(
        await scalar(
          "select count(*)::int from notifications where type='payment_removed' and user_id=" +
            uid(1),
        ),
      ).toBe(1);
    }));
  it("will not remove a payment that is already checked", () =>
    isolated(async () => {
      await win();
      const id = await payment();
      await as(3);
      await admin({ kind: "check_payment", payment: id });
      await expect(
        admin({
          kind: "reject_payment",
          payment: id,
          reason: "Changed my mind",
        }),
      ).rejects.toThrow(/already counts as paid/);
    }));
  it("shows each job's payments on the company page", () =>
    isolated(async () => {
      await win();
      await as(1);
      expect(
        await scalar(
          "select (select j->'payments'->0->>'checked' from jsonb_array_elements(company_stage_detail(" +
            uid(5) +
            ")->'stage'->'jobs') j where j->>'id'=" +
            uid(8) +
            ")",
        ),
      ).toBe("false");
    }));
});

describe("Admin paths: reassign", () => {
  const move =
    "select company_change('reassign'," +
    json({ ids: [key(5)], value: key(2) }) +
    ")";
  it("moves a company, its jobs and every open follow-up to the new owner", () =>
    isolated(async () => {
      await as(3);
      await db.exec(move);
      await strict();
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
      await expect(db.exec(move)).rejects.toThrow(/manager must reassign/);
    }));
});

describe("Admin paths: moving a job back and reopening", () => {
  it("moves a job from Price sent back to Plans received, keeping its one next step", () =>
    isolated(async () => {
      await as(3);
      await admin({ kind: "move_back", deal: key(8) });
      await strict();
      expect(await scalar("select stage from deals where id=" + uid(8))).toBe(
        "plans_received",
      );
      expect(await openSteps("deal_id=" + uid(8))).toBe(1);
      // Job 9 is already at Plans received.
      await expect(admin({ kind: "move_back", deal: key(9) })).rejects.toThrow(
        /Only a job at Price sent/,
      );
    }));
  it("refuses a BDE who tries to move a job back", () =>
    isolated(async () => {
      await as(1);
      await db.exec("savepoint s");
      await expect(admin({ kind: "move_back", deal: key(8) })).rejects.toThrow(
        /Only an admin/,
      );
      await db.exec("rollback to savepoint s");
      await expect(
        db.exec("update deals set stage='plans_received' where id=" + uid(8)),
      ).rejects.toThrow(/Manager required/);
    }));
  it("reopens a lost job at the stage it had, with the admin's next step", () =>
    isolated(async () => {
      await as(1);
      await stage({
        company: key(5),
        deal: key(8),
        kind: "lost",
        reason: "Price too high",
      });
      await strict();
      await as(3);
      await loose();
      await db.exec("savepoint s");
      await expect(admin({ kind: "reopen_job", deal: key(8) })).rejects.toThrow(
        /Set the next step/,
      );
      await db.exec("rollback to savepoint s");
      await admin({ kind: "reopen_job", deal: key(8), next });
      await strict();
      expect(await scalar("select stage from deals where id=" + uid(8))).toBe(
        "price_sent",
      );
      expect(
        await scalar("select lost_reason from deals where id=" + uid(8)),
      ).toBe(null);
      expect(
        await scalar(
          "select purpose||' '||due_date::text from followups where status='open' and deal_id=" +
            uid(8),
        ),
      ).toBe("Ask if they still need the price 2027-01-06");
    }));
  it("reopens the last lost job of a company: the company's own step gives way to the job's", () =>
    isolated(async () => {
      // Company 7 (owner: BDE 1) has no job. Give it one, lose it, reopen it.
      await as(1);
      await stage({
        company: key(7),
        kind: "plans",
        campaign: "estimating",
        next: {
          channel: "call",
          purpose: "Give them the price",
          date: "2027-01-05",
        },
      });
      const job = (await scalar(
        "select id::text from deals where company_id=" + uid(7),
      )) as string;
      await stage({
        company: key(7),
        deal: job,
        kind: "lost",
        reason: "Price too high",
        next: {
          channel: "call",
          purpose: "Ask what they are bidding next",
          date: "2027-01-12",
        },
      });
      await strict();
      expect(
        await openSteps("company_id=" + uid(7) + " and deal_id is null"),
      ).toBe(1);
      await as(3);
      await loose();
      await admin({ kind: "reopen_job", deal: job, next });
      await strict();
      expect(
        await scalar("select stage from deals where id='" + job + "'"),
      ).toBe("plans_received");
      expect(await openSteps("company_id=" + uid(7))).toBe(1);
      expect(await openSteps("deal_id='" + job + "'")).toBe(1);
    }));
  it("reopens a won job only when no payment is on it", () =>
    isolated(async () => {
      await win();
      const id = await payment();
      await as(3);
      await loose();
      await db.exec("savepoint s");
      await expect(
        admin({ kind: "reopen_job", deal: key(8), next }),
      ).rejects.toThrow(/Check or remove the payment/);
      await db.exec("rollback to savepoint s");
      await admin({
        kind: "reject_payment",
        payment: id,
        reason: "Client never paid",
      });
      await admin({ kind: "reopen_job", deal: key(8), next });
      await strict();
      expect(await scalar("select stage from deals where id=" + uid(8))).toBe(
        "price_sent",
      );
      expect(await openSteps("deal_id=" + uid(8))).toBe(1);
    }));
  it("keeps a won job with a checked payment won", () =>
    isolated(async () => {
      await win();
      await as(3);
      await admin({ kind: "check_payment", payment: await payment() });
      await expect(
        admin({ kind: "reopen_job", deal: key(8), next }),
      ).rejects.toThrow(/stays won/);
    }));
});

describe("Admin paths: reopening a closed company", () => {
  // Company 6 (owner: BDE 2) has no jobs.
  const close = async (kind: string) => {
    await as(2);
    await stage({
      company: key(6),
      kind,
      reason: kind === "not_a_fit" ? "Too small" : "Asked not to be contacted",
    });
    await strict();
  };
  it("refuses a BDE", () =>
    isolated(async () => {
      await close("not_a_fit");
      await db.exec("savepoint s");
      await expect(
        admin({ kind: "reopen_company", company: key(6), next }),
      ).rejects.toThrow(/Only an admin/);
      await db.exec("rollback to savepoint s");
      await expect(
        db.exec(
          "update companies set lifecycle='samples_sent' where id=" + uid(6),
        ),
      ).rejects.toThrow(/manager must reopen/);
    }));
  it.each(["not_a_fit", "do_not_contact"])(
    "reopens a %s company with exactly one next step and tells the owner",
    (kind) =>
      isolated(async () => {
        await close(kind);
        expect(await openSteps("company_id=" + uid(6))).toBe(0);
        await as(3);
        await loose();
        await db.exec("savepoint s");
        await expect(
          admin({ kind: "reopen_company", company: key(6) }),
        ).rejects.toThrow(/Set the next step/);
        await db.exec("rollback to savepoint s");
        await admin({ kind: "reopen_company", company: key(6), next });
        await strict();
        expect(
          await scalar("select lifecycle from companies where id=" + uid(6)),
        ).toBe("samples_sent");
        expect(await openSteps("company_id=" + uid(6))).toBe(1);
        expect(
          await scalar(
            "select count(*)::int from activities where subject='Company reopened' and company_id=" +
              uid(6),
          ),
        ).toBe(1);
        await db.exec("savepoint t");
        await expect(
          admin({ kind: "reopen_company", company: key(6), next }),
        ).rejects.toThrow(/not closed/);
        await db.exec("rollback to savepoint t");
        await system();
        expect(
          await scalar(
            "select count(*)::int from notifications where type='company_reopened' and user_id=" +
              uid(2),
          ),
        ).toBe(1);
      }),
  );
  it("gives the step to each open job when a Do not contact company with jobs is reopened", () =>
    isolated(async () => {
      // Company 5 has two open jobs; Do not contact cancels their steps.
      await as(1);
      await stage({
        company: key(5),
        kind: "do_not_contact",
        reason: "Asked not to be contacted",
      });
      await strict();
      expect(await openSteps("company_id=" + uid(5))).toBe(0);
      await as(3);
      await loose();
      await admin({ kind: "reopen_company", company: key(5), next });
      await strict();
      expect(
        await openSteps("company_id=" + uid(5) + " and deal_id is null"),
      ).toBe(0);
      expect(await openSteps("deal_id=" + uid(8))).toBe(1);
      expect(await openSteps("deal_id=" + uid(9))).toBe(1);
    }));
});
