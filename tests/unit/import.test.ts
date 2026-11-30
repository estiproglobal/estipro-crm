import { beforeAll, afterAll, describe, it, expect } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { database, key } from "../database/fixture";
import { defaultChoices, parseCsv, prepare, readSheet, workingDays } from "../../src/lib/import";

// Stage 6C: the first import. Fictional rows only; the real sheet never enters the tests.
const head =
  "source_row,company_name,company_type,trades,contact_first_name,contact_last_name,contact_title,contact_is_decision_maker,contact_email,contact_extra_emails,contact_phone_e164,contact_phone_display,city,state,source,campaigns,lifecycle,samples_sent_date,first_contacted_date,next_followup_date,notes,original_type_text,owner_email,review_flags";
const line = (cells: string[]) => cells.map((c) => (/[",\n]/.test(c) ? '"' + c.replaceAll('"', '""') + '"' : c)).join(",");
const sheet = [
  head,
  line(["s1", "Bluefin Roofing", "subcontractor", "Roofing", "Dana", "Hart", "Owner", "true", "dana@bluefin.example", "", "+16155550101", "", "", "", "Cold call, MightyCall", "estimating", "samples_sent", "2026-03-02", "2026-03-02", "2026-03-06", 'Said "send more", call back', "Sub", "", "samples date assumed = first contacted date"]),
  line(["s2", "Bluefin Roofing LLC", "", "", "Sam", "", "", "", "", "", "+16155550101", "", "", "", "Cold call, MightyCall", "estimating", "samples_sent", "", "", "", "Second contact", "", "", ""]),
  line(["s3", "Ridgeline Drywall and Acoustics", "", "", "Pat", "", "", "", "", "", "+12125550199", "", "", "", "Cold call, MightyCall", "estimating", "samples_sent", "2026-04-01", "2026-04-01", "2027-01-05", "", "", "", ""]),
  line(["s4", "Kestrel Concrete", "subcontractor", "Concrete; Masonry", "Lee", "", "", "", "lee@gmail.com", "", "+16025550144", "", "", "", "Existing client", "estimating", "client", "", "", "", "Line one\nline two", "", "", ""]),
  line(["s5", "Osprey Framing", "", "", "", "", "", "", "", "", "", "", "", "", "Cold call, MightyCall", "estimating", "samples_sent", "", "", "", "", "", "", "no contact name"]),
].join("\r\n");

describe("Reading the sheet", () => {
  it("handles quotes, doubled quotes and line breaks inside a cell", () => {
    const rows = readSheet(sheet);
    expect(rows).toHaveLength(5);
    expect(rows[0].notes).toBe('Said "send more", call back');
    expect(rows[3].notes).toBe("Line one\nline two");
    expect(parseCsv('a,b\r\n"x,y",z\r\n')).toEqual([["a", "b"], ["x,y", "z"]]);
  });
  it("finds the time zone from the area code and spreads undated steps over working days", () => {
    const rows = prepare(readSheet(sheet), { today: "2026-11-27", days: 2 });
    expect(rows[0].zone).toBe("America/Chicago");
    expect(rows[3].zone).toBe("America/Phoenix");
    expect(rows[4].zone_guessed).toBe(true);
    expect(rows[0].next).toMatchObject({ triage: true, purpose: "Set the real next step. The sheet said Fri 6 Mar." });
    expect(rows[2].next).toMatchObject({ triage: false, date: "2027-01-05" });
    expect(workingDays("2026-11-27", 2)).toEqual(["2026-11-30", "2026-12-01"]);
    const dates = rows.filter((r) => r.next.triage).map((r) => r.next.date);
    expect(dates).toEqual(["2026-11-30", "2026-11-30", "2026-12-01", "2026-12-01"]);
    // 25 undated rows over 10 days: two or three a day, never a pile on the last day.
    const many = Array.from({ length: 25 }, (_, i) => ({ ...readSheet(sheet)[4], source_row: "m" + i }));
    const perDay: Record<string, number> = {};
    prepare(many, { today: "2026-11-27" }).forEach((r) => (perDay[r.next.date] = (perDay[r.next.date] ?? 0) + 1));
    expect(Object.keys(perDay)).toHaveLength(10);
    expect(Math.max(...Object.values(perDay))).toBe(3);
    expect(readSheet(head + "\n" + line(["x", "A", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "one | two"]))[0].review_flags).toBe("one | two");
    expect(prepare(readSheet(head + "\n" + line(["x", "A", "", "", "", "", "", "", "", "", "+16155550101", "", "", "", "", "", "", "", "", "", "", "", "", "one | two"])), { today: "2026-11-27" })[0].flags).toEqual(["one", "two"]);
  });
});

let db: PGlite;
beforeAll(async () => {
  db = await database();
}, 60000);
afterAll(async () => {
  await db?.close();
});
async function as(user: number, fn: () => Promise<void>) {
  await db.exec("begin");
  try {
    await db.exec("set local role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,true)", [key(user)]);
    await fn();
  } finally {
    await db.exec("rollback");
  }
}
const v = async <T>(sql: string, params: unknown[] = []) => (await db.query<{ v: T }>(sql, params)).rows[0]?.v;

describe("Import in the database", () => {
  it("lets only an admin check or load", async () => {
    await as(1, async () => {
      await expect(db.query("select import_check('[]'::jsonb)")).rejects.toThrow(/Only an admin/);
    });
  });
  it("finds duplicates in the CRM and in the file, then loads with one next step each", async () => {
    await db.exec("update users set role='admin' where id='" + key(3) + "'");
    await as(3, async () => {
      let rows = prepare(readSheet(sheet), { today: "2026-11-27" });
      const check = await v<{ row: number; existing: { id: string; name: string; blocking: boolean }[]; in_file: { row: number; reason: string }[] }[]>(
        "select import_check($1) v",
        [rows],
      );
      expect(check[2].existing[0]).toMatchObject({ name: "Ridgeline Drywall & Acoustics", blocking: true });
      expect(check[1].in_file).toEqual([{ row: 1, reason: "name" }]);
      const choices = defaultChoices(check);
      expect(choices[2]).toMatchObject({ action: "merge", merge_into: { row: 1 } });
      expect(choices[3]).toMatchObject({ action: "skip" });
      rows = prepare(readSheet(sheet), { today: "2026-11-27", choices });
      const result = await v<Record<string, number>>("select import_load('test.csv',$1) v", [rows]);
      expect(result).toMatchObject({ created: 3, merged: 1, skipped: 1, triage: 3 });
      await db.exec("set constraints all immediate");
      const bluefin = await v<string>("select id v from companies where name='Bluefin Roofing'");
      expect(await v<number>("select count(*)::int v from contacts where company_id=$1", [bluefin])).toBe(2);
      expect(await v<number>("select count(*)::int v from followups where company_id=$1 and status='open'", [bluefin])).toBe(1);
      expect(await v<string>("select lead_stage::text v from companies where id=$1", [bluefin])).toBe("samples_sent");
      expect(await v<string>("select body v from activities where company_id=$1 and type='note' and source='import' order by occurred_at limit 1", [bluefin])).toBe('Said "send more", call back');
      expect(await v<number>("select count(*)::int v from import_rows")).toBe(5);
      expect(await v<string>("select action v from audit_log where action='IMPORT'")).toBe("IMPORT");
    });
  });
});
