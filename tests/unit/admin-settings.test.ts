// Stage 7C part 1 (PLAN-7): Settings for admins. Users 1 and 2 are BDEs, 3 is the demo manager
// (admin access, decision 92), 4 is inactive. Company 5 (jobs 8 and 9) and 7 belong to BDE 1, 6 to BDE 2.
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
async function isolated(run: () => Promise<void>) {
  await db.exec("begin");
  try {
    await run();
  } finally {
    await db.exec("rollback");
  }
}
const q = async <T>(sql: string) => (await db.query<{ v: T }>(sql)).rows[0]?.v;
const act = (p: Record<string, unknown>) =>
  db.exec(
    "select settings_action('" + JSON.stringify(p).replaceAll("'", "''") + "')",
  );
const refused = async (p: Record<string, unknown>, why: RegExp) => {
  await db.exec("savepoint s");
  await expect(act(p)).rejects.toThrow(why);
  await db.exec("rollback to savepoint s");
};
type Page = {
  users: {
    id: string;
    full_name: string;
    role: string;
    is_active: boolean;
    companies: number;
    followups: number;
  }[];
  daily: Record<string, number>;
  month_targets: Record<string, number | null>;
  commission: { threshold_usd: number; base_pkr: number } | null;
  stage_probability: Record<string, number>;
  lists: { id: string; category: string; name: string; is_active: boolean }[];
  sample_sets: { id: string; name: string; is_active: boolean }[];
  audit: { entity: string; action: string }[];
};
const page = async () => (await q<Page>("select settings_page() v"))!;

describe("Settings: who can use them", () => {
  it("a BDE can neither read nor change settings", () =>
    isolated(async () => {
      await as(1);
      await db.exec("savepoint s");
      await expect(db.exec("select settings_page()")).rejects.toThrow(
        /Only an admin/,
      );
      await db.exec("rollback to savepoint s");
      await refused(
        { kind: "daily_targets", followups: 1, calls: 1, samples: 1 },
        /Only an admin/,
      );
    }));
});

describe("Settings: users", () => {
  it("edits a person's names, portal and campaigns", () =>
    isolated(async () => {
      await as(3);
      await refused(
        {
          kind: "user",
          id: key(1),
          full_name: " ",
          role: "bde",
          campaigns: [],
        },
        /Full name is needed/,
      );
      await act({
        kind: "user",
        id: key(1),
        full_name: "Demo Rep One",
        calling_name: "Donna Parker",
        role: "bde",
        campaigns: ["estimating"],
      });
      const u = (await page()).users.find((x) => x.id === key(1))!;
      expect(u.full_name).toBe("Demo Rep One");
      expect(
        await q("select calling_name v from users where id=" + uid(1)),
      ).toBe("Donna Parker");
      expect(
        await q("select campaigns::text v from users where id=" + uid(1)),
      ).toBe("{estimating}");
      await act({
        kind: "user",
        id: key(1),
        full_name: "Demo Rep One",
        role: "admin",
        campaigns: [],
      });
      expect(await q("select role::text v from users where id=" + uid(1))).toBe(
        "admin",
      );
    }));
  it("never leaves the CRM without an admin", () =>
    isolated(async () => {
      await system();
      await db.exec(
        "update users set role='bde' where role in ('admin','manager') and id<>" +
          uid(3),
      );
      await as(3);
      await refused(
        {
          kind: "user",
          id: key(3),
          full_name: "Demo Manager",
          role: "bde",
          campaigns: [],
        },
        /only admin/,
      );
      await refused(
        { kind: "deactivate", id: key(3), to: [key(1)] },
        /cannot deactivate yourself/,
      );
    }));
  it("deactivates a person and hands every company, job and follow-up to one person", () =>
    isolated(async () => {
      await as(3);
      await refused(
        { kind: "deactivate", id: key(1), to: [] },
        /Pick who takes/,
      );
      await refused(
        { kind: "deactivate", id: key(1), to: [key(4)] },
        /Pick active people/,
      );
      const owned = Number(
        await q(
          "select count(*)::int v from companies where deleted_at is null and owner_id=" +
            uid(1),
        ),
      );
      const before = Number(
        await q(
          "select count(*)::int v from companies where deleted_at is null and owner_id=" +
            uid(2),
        ),
      );
      await act({ kind: "deactivate", id: key(1), to: [key(2)] });
      await db.exec("set constraints all immediate");
      expect(await q("select is_active v from users where id=" + uid(1))).toBe(
        false,
      );
      expect(
        await q(
          "select count(*)::int v from companies where deleted_at is null and owner_id=" +
            uid(2),
        ),
      ).toBe(before + owned);
      for (const t of [
        "companies where deleted_at is null and",
        "deals where deleted_at is null and",
        "followups where status='open' and",
        "dialer_leads where status='open' and",
      ])
        expect(
          await q("select count(*)::int v from " + t + " owner_id=" + uid(1)),
        ).toBe(0);
      // The taker is told, and the deactivated person can no longer use the CRM.
      await system();
      expect(
        await q(
          "select count(*)::int v from notifications where type='handover' and user_id=" +
            uid(2),
        ),
      ).toBe(1);
      await as(1);
      await expect(db.exec("select today_dashboard()")).rejects.toThrow(
        /Sign in again/,
      );
    }));
  it("splits the companies evenly between several people", () =>
    isolated(async () => {
      await system();
      // BDE 1 owns companies 5 and 7 in the demo; give one more so the split is 2 and 1 or better.
      const owned = Number(
        await q(
          "select count(*)::int v from companies where deleted_at is null and owner_id=" +
            uid(1),
        ),
      );
      const b2 = Number(
        await q(
          "select count(*)::int v from companies where deleted_at is null and owner_id=" +
            uid(2),
        ),
      );
      const b3 = Number(
        await q(
          "select count(*)::int v from companies where deleted_at is null and owner_id=" +
            uid(3),
        ),
      );
      await as(3);
      await act({ kind: "deactivate", id: key(1), to: [key(2), key(3)] });
      await db.exec("set constraints all immediate");
      const got2 =
        Number(
          await q(
            "select count(*)::int v from companies where deleted_at is null and owner_id=" +
              uid(2),
          ),
        ) - b2;
      const got3 =
        Number(
          await q(
            "select count(*)::int v from companies where deleted_at is null and owner_id=" +
              uid(3),
          ),
        ) - b3;
      expect(got2 + got3).toBe(owned);
      expect(Math.abs(got2 - got3)).toBeLessThanOrEqual(1);
      // Every open follow-up sits with the owner of its job or company.
      expect(
        await q(
          "select count(*)::int v from followups f join companies c on c.id=f.company_id left join deals d on d.id=f.deal_id where f.status='open' and f.owner_id is distinct from coalesce(d.owner_id,c.owner_id)",
        ),
      ).toBe(0);
      await act({ kind: "reactivate", id: key(1) });
      expect(await q("select is_active v from users where id=" + uid(1))).toBe(
        true,
      );
    }));
});

describe("Settings: numbers", () => {
  it("saves the daily targets", () =>
    isolated(async () => {
      await as(3);
      await refused(
        { kind: "daily_targets", followups: "many", calls: 40, samples: 5 },
        /whole number/,
      );
      await refused(
        { kind: "daily_targets", followups: "20", calls: "many", samples: "5" },
        /whole number/,
      );
      await act({
        kind: "daily_targets",
        followups: 25,
        calls: 50,
        samples: 6,
      });
      expect((await page()).daily).toEqual({
        followups: 25,
        calls: 50,
        samples: 6,
      });
    }));
  it("saves this month's money target and the admin home shows it", () =>
    isolated(async () => {
      await as(3);
      expect((await page()).month_targets.team).toBe(null);
      await act({
        kind: "month_targets",
        team: "6000",
        estimating: "4000",
        design: "",
      });
      const t = (await page()).month_targets;
      expect(Number(t.team)).toBe(6000);
      expect(Number(t.estimating)).toBe(4000);
      expect(t.design).toBe(null);
      expect(Number(await q("select admin_home()->'strip'->>'target' v"))).toBe(
        6000,
      );
      expect(
        Number(
          await q(
            "select admin_home('{\"campaign\":\"estimating\"}')->'strip'->>'target' v",
          ),
        ),
      ).toBe(4000);
      // Clearing it brings back "No target set".
      await act({
        kind: "month_targets",
        team: "",
        estimating: "",
        design: "",
      });
      expect(await q("select admin_home()->'strip'->>'target' v")).toBe(null);
    }));
  it("adds a commission rule from a date and keeps the old one for earlier months", () =>
    isolated(async () => {
      await system();
      const old = Number(
        await q("select count(*)::int v from commission_rules"),
      );
      await as(3);
      await refused(
        {
          kind: "commission",
          effective_from: "2027-02-01",
          threshold_usd: 1000,
          base_pkr: 20000,
          step_usd: 0,
          step_pkr: 10000,
        },
        /Check the commission numbers/,
      );
      await act({
        kind: "commission",
        effective_from: "2027-02-01",
        threshold_usd: 1200,
        base_pkr: 25000,
        step_usd: 500,
        step_pkr: 10000,
      });
      await system();
      expect(await q("select count(*)::int v from commission_rules")).toBe(
        old + 1,
      );
      expect(
        Number(
          await q(
            "select commission_pkr(1200, r.threshold_usd, r.base_pkr, r.step_usd, r.step_pkr) v from commission_rules r where effective_from='2027-02-01'",
          ),
        ),
      ).toBe(25000);
      expect(
        await q(
          "select count(*)::int v from audit_log where entity='commission_rules' and lower(action)='insert' and actor_id=" +
            uid(3),
        ),
      ).toBeGreaterThan(0);
    }));
  it("saves the stage percentages and default job values, and the pipeline uses them", () =>
    isolated(async () => {
      await as(3);
      await refused(
        {
          kind: "numbers",
          stage_probability: { plans_received: 1.5, price_sent: 0.5 },
          default_deal_value: { estimating: 300, design: 300 },
        },
        /0 to 100/,
      );
      await act({
        kind: "numbers",
        stage_probability: { plans_received: 0.2, price_sent: 0.6 },
        default_deal_value: { estimating: 400, design: 500 },
      });
      expect((await page()).stage_probability).toEqual({
        plans_received: 0.2,
        price_sent: 0.6,
      });
      // Job 8: $450 at Price sent. Job 9: no price, so the new default.
      expect(
        Number(
          await q("select weighted_value(d) v from deals d where id=" + uid(8)),
        ),
      ).toBe(270);
      const camp = await q<string>(
        "select campaign::text v from deals where id=" + uid(9),
      );
      expect(
        Number(
          await q("select weighted_value(d) v from deals d where id=" + uid(9)),
        ),
      ).toBe((camp === "design" ? 500 : 400) * 0.2);
    }));
});

describe("Settings: lists and sample sets", () => {
  it("adds, renames and switches off a choice without deleting it", () =>
    isolated(async () => {
      await as(3);
      const p = await page();
      const cat = p.lists[0].category;
      await refused(
        {
          kind: "list_item",
          category: cat,
          name: p.lists[0].name.toUpperCase(),
        },
        /already on the list/,
      );
      await refused(
        { kind: "list_item", category: "made_up", name: "X" },
        /Unknown list/,
      );
      await act({ kind: "list_item", category: cat, name: "A new choice" });
      const added = (await page()).lists.find(
        (i) => i.name === "A new choice",
      )!;
      expect(added.category).toBe(cat);
      await act({
        kind: "list_item",
        id: added.id,
        name: "A renamed choice",
        is_active: false,
      });
      const after = (await page()).lists.find((i) => i.id === added.id)!;
      expect(after).toMatchObject({
        name: "A renamed choice",
        is_active: false,
      });
    }));
  it("adds and edits a sample set", () =>
    isolated(async () => {
      await as(3);
      await act({
        kind: "sample_set",
        name: "20 - Test set",
        campaign: "estimating",
        trades: ["Electrical", " "],
        file_link: "",
      });
      const s = (await page()).sample_sets.find(
        (x) => x.name === "20 - Test set",
      )!;
      expect(s.is_active).toBe(true);
      await act({
        kind: "sample_set",
        id: s.id,
        name: "20 - Test set",
        campaign: "",
        trades: [],
        is_active: false,
      });
      expect(
        (await page()).sample_sets.find((x) => x.id === s.id)!.is_active,
      ).toBe(false);
    }));
  it("shows sensitive changes in the audit list", () =>
    isolated(async () => {
      await as(3);
      await act({
        kind: "daily_targets",
        followups: 21,
        calls: 41,
        samples: 6,
      });
      const a = (await page()).audit;
      expect(
        a.some((x) => x.entity === "settings" && x.action === "update"),
      ).toBe(true);
    }));
});
