// Stage 7C part 2 (PLAN-7): templates and call scripts, follow-up timings, a target for one BDE,
// the invite check, export and the backup line. Users 1 and 2 are BDEs, 3 is the demo manager.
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
const lit = (p: unknown) => "'" + JSON.stringify(p).replaceAll("'", "''") + "'";
const act = (p: Record<string, unknown>) => db.exec("select settings_more_action(" + lit(p) + ")");
const fails = async (sql: string, why: RegExp) => {
  await db.exec("savepoint s");
  await expect(db.exec(sql)).rejects.toThrow(why);
  await db.exec("rollback to savepoint s");
};
const refused = (p: Record<string, unknown>, why: RegExp) =>
  fails("select settings_more_action(" + lit(p) + ")", why);
type More = {
  templates: { id: string; name: string; channel: string; stage_tag: string | null; body: string; is_active: boolean; in_timing: boolean }[];
  cadences: { key: string; name: string; steps: { offset_days: number; channel: string; purpose: string }[] }[];
  rep_targets: Record<string, number>;
  last_backup: string | null;
};
const more = async () => (await q<More>("select settings_more() v"))!;

describe("Settings part 2: who can use it", () => {
  it("a BDE can use none of it", () =>
    isolated(async () => {
      await as(1);
      await fails("select settings_more()", /Only an admin/);
      await refused({ kind: "rep_target", user: key(1), amount: "5" }, /Only an admin/);
      await fails("select export_rows('companies')", /Only an admin/);
      await fails("select invite_check('new@estiproglobal.com')", /Only an admin/);
      await fails("select * from backup_log", /permission denied/);
    }));
});

describe("Settings part 2: templates and call scripts", () => {
  it("adds a call script for a lead stage and Follow-up mode shows it", () =>
    isolated(async () => {
      await system();
      // Company 7 belongs to BDE 1 and has no job: its script follows the lead stage.
      await db.exec("update companies set lead_stage='samples_sent', lifecycle='samples_sent' where id=" + uid(7));
      const task = await q<string>("select id v from followups where status='open' and deal_id is null and company_id=" + uid(7));
      await as(1);
      const before = await q<string | null>("select shift_item('" + task + "')->>'script' v");
      await as(3);
      await refused({ kind: "template", name: "Samples call", channel: "call", stage_tag: "samples_sent", body: " " }, /Write the text first/);
      await refused({ kind: "template", name: "Samples call", channel: "call", stage_tag: "samples_sent", body: "Hi \u2014 there" }, /long dashes/);
      await refused({ kind: "template", name: "Samples call", channel: "call", stage_tag: "made_up", body: "Hi" }, /Unknown stage/);
      await act({ kind: "template", name: "Samples call", channel: "call", stage_tag: "samples_sent", body: "Hi {first_name}, did the samples arrive?" });
      await refused({ kind: "template", name: "samples call", channel: "call", stage_tag: "", body: "Again" }, /that name exists/);
      await as(1);
      const after = await q<string>("select shift_item('" + task + "')->>'script' v");
      expect(after).toBe("Hi {first_name}, did the samples arrive?");
      expect(after).not.toBe(before);
      // Switched off, it is gone again.
      await as(3);
      const t = (await more()).templates.find((x) => x.name === "Samples call")!;
      expect(t).toMatchObject({ channel: "call", stage_tag: "samples_sent", is_active: true });
      await act({ kind: "template", id: t.id, channel: "call", stage_tag: "samples_sent", body: t.body, is_active: false });
      await as(1);
      expect(await q("select shift_item('" + task + "')->>'script' v")).toBe(before ?? null);
    }));
  it("edits a message template but keeps its name", () =>
    isolated(async () => {
      await as(3);
      const t = (await more()).templates.find((x) => x.channel === "email" && x.in_timing)!;
      await act({ kind: "template", id: t.id, name: "Something else", channel: "email", subject: "New subject", body: "New words." });
      const after = (await more()).templates.find((x) => x.id === t.id)!;
      expect(after.name).toBe(t.name);
      expect(after.body).toBe("New words.");
      await system();
      expect(await q("select count(*)::int v from audit_log where entity='templates' and actor_id=" + uid(3))).toBeGreaterThan(0);
    }));
});

describe("Settings part 2: follow-up timings", () => {
  it("changes the day and channel of a step and keeps the steps in order", () =>
    isolated(async () => {
      await as(3);
      const c = (await more()).cadences.find((x) => x.key === "price")!;
      expect(c.steps.map((s) => s.offset_days)).toEqual([1, 3, 7]);
      await refused({ kind: "cadence_step", key: "price", index: 1, offset_days: "8", channel: "email" }, /after the step below/);
      await refused({ kind: "cadence_step", key: "price", index: 1, offset_days: "0", channel: "email" }, /before the step above/);
      await refused({ kind: "cadence_step", key: "price", index: 1, offset_days: "soon", channel: "email" }, /whole number/);
      await refused({ kind: "cadence_step", key: "price", index: 1, offset_days: "4", channel: "fax" }, /call, email or text/);
      await refused({ kind: "cadence_step", key: "price", index: 9, offset_days: "4", channel: "call" }, /Step not found/);
      await act({ kind: "cadence_step", key: "price", index: 1, offset_days: "4", channel: "call" });
      const after = (await more()).cadences.find((x) => x.key === "price")!;
      expect(after.steps[1]).toMatchObject({ offset_days: 4, channel: "call", purpose: c.steps[1].purpose });
      expect(after.steps.length).toBe(3);
      // The template link and the other fields of the step are untouched.
      await system();
      expect(await q("select steps->1->>'template_key' v from cadences where key='price'")).toBe("Price chase (day 3)");
    }));
});

describe("Settings part 2: a target for one BDE", () => {
  it("saves it, shows it on the admin home for that BDE, and clears it", () =>
    isolated(async () => {
      await as(3);
      await refused({ kind: "rep_target", user: key(1), amount: "-5" }, /between 0 and/);
      await act({ kind: "rep_target", user: key(1), amount: "2500" });
      expect(Number((await more()).rep_targets[key(1)])).toBe(2500);
      expect(Number(await q("select admin_home('{\"rep\":\"" + key(1) + "\"}')->'strip'->>'target' v"))).toBe(2500);
      expect(await q("select admin_home('{\"rep\":\"" + key(2) + "\"}')->'strip'->>'target' v")).toBe(null);
      expect(await q("select admin_home()->'strip'->>'target' v")).toBe(null);
      await act({ kind: "rep_target", user: key(1), amount: "" });
      expect((await more()).rep_targets[key(1)]).toBeUndefined();
    }));
});

describe("Settings part 2: invite check, export, backup", () => {
  it("lets an admin invite only a new company address", () =>
    isolated(async () => {
      await system();
      const taken = await q<string>("select email v from users where id=" + uid(1));
      await as(3);
      await fails("select invite_check('someone@gmail.com')", /Only company email/);
      await fails("select invite_check('not an email')", /Check the email/);
      await fails("select invite_check('" + taken.toUpperCase() + "')", /already has an account/);
      expect(await q("select invite_check(' New.Person@EstiproGlobal.com ') v")).toBe("new.person@estiproglobal.com");
    }));
  it("exports each list and writes each export to the audit log", () =>
    isolated(async () => {
      await as(3);
      for (const what of ["companies", "contacts", "jobs", "payments", "followups"]) {
        const rows = (await q<Record<string, unknown>[]>("select export_rows('" + what + "') v"))!;
        expect(Array.isArray(rows)).toBe(true);
        if (what !== "payments") expect(rows.length).toBeGreaterThan(0);
      }
      await fails("select export_rows('users')", /Unknown export/);
      const n = Number(await q("select count(*)::int v from companies where deleted_at is null"));
      const rows = (await q<{ name: string; owner: string }[]>("select export_rows('companies') v"))!;
      expect(rows.length).toBe(n);
      expect(Object.keys(rows[0])).toContain("owner");
      const log = (await q<{ audit: { action: string; entity: string }[] }>("select settings_page() v"))!.audit;
      expect(log.filter((a) => a.action === "export").length).toBe(6);
    }));
  it("shows the time of the last backup", () =>
    isolated(async () => {
      await as(3);
      expect((await more()).last_backup).toBe(null);
      await system();
      await db.exec("insert into backup_log default values");
      await as(3);
      expect((await more()).last_backup).not.toBe(null);
    }));
});
