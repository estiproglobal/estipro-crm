import { afterAll, beforeAll, expect, it } from "vitest";
import { database, key } from "../database/fixture";
import type { PGlite } from "@electric-sql/pglite";
import { zoneFor } from "../../src/lib/companies";
let db: PGlite;
beforeAll(async () => {
  db = await database();
  prospect.samples = [
    (await db.query<{ id: string }>("select id from sample_sets where is_active order by name limit 1")).rows[0].id,
  ];
}, 60000);
afterAll(async () => {
  await db?.close();
});
const prospect = {
  name: "Orchard Construction",
  first: "Pat",
  last: "Reed",
  email: "pat@orchard.example",
  phone: "(212) 555-0101",
  zone: "America/New_York",
  sent: true,
  // Filled with a real sample set once the database loads: samples sent needs a set (QA item 23).
  samples: [] as string[],
  channel: "call",
  purpose: "Confirm receipt",
  date: "2027-05-03",
  campaigns: ["estimating"],
  trades: ["Concrete"],
};
async function as(n: number) {
  await db.exec("set local role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,true)", [
    key(n),
  ]);
}
async function tx(f: () => Promise<void>) {
  await db.exec("begin");
  try {
    await as(1);
    await f();
  } finally {
    await db.exec("rollback");
  }
}
async function change(act: string, p: unknown) {
  return (
    await db.query<{ id: string }>("select company_change($1,$2) id", [act, p])
  ).rows[0].id;
}
it("recognizes every exact identity and the nonblocking near-name match", () =>
  tx(async () => {
    await change("create", prospect);
    for (const p of [
      { name: "Orchard Construction, LLC" },
      { email: "PAT@ORCHARD.EXAMPLE" },
      { phone: "+1 212 555 0101" },
      { email: "other@orchard.example" },
    ]) {
      expect(
        (
          await db.query<{ blocking: boolean }>(
            "select * from prospect_matches($1)",
            [p],
          )
        ).rows[0]?.blocking,
      ).toBe(true);
    }
    expect(
      (
        await db.query<{ blocking: boolean }>(
          "select * from prospect_matches($1)",
          [{ name: "Orchard Constructions" }],
        )
      ).rows[0]?.blocking,
    ).toBe(false);
    expect(
      (
        await db.query("select * from prospect_matches($1)", [
          { email: "other@gmail.com" },
        ])
      ).rows,
    ).toHaveLength(0);
  }));
it("commits company, contact, sample activity and exactly one reminder together", () =>
  tx(async () => {
    const id = await change("create", prospect);
    for (const table of ["contacts", "followups", "activities"]) {
      const rows = (
        await db.query<{ type?: string }>(
          "select * from " + table + " where company_id=$1",
          [id],
        )
      ).rows;
      expect(
        rows.filter((r) => table !== "activities" || r.type === "samples_sent"),
      ).toHaveLength(1);
    }
    await expect(
      change("create", {
        ...prospect,
        name: "Different builder",
        email: "second@orchard.example",
        phone: "",
      }),
    ).rejects.toThrow(/already in the CRM/i);
  }));
it("blocks a duplicate through a direct company write", () =>
  tx(async () => {
    await expect(
      db.query(
        "insert into companies(name,timezone,owner_id) values('Northgate Glazing LLC','America/New_York',auth.uid())",
      ),
    ).rejects.toThrow(/already in the CRM/i);
  }));
it("rejects edits to a different rep's contact, which it cannot even see", () =>
  tx(async () => {
    await db.exec("reset role");
    const pid = (
      await db.query<{ id: string }>(
        "select id from contacts where company_id=$1",
        [key(6)],
      )
    ).rows[0].id;
    await as(1);
    expect(
      (await db.query("select id from contacts where id=$1", [pid])).rows,
    ).toHaveLength(0);
    await expect(
      change("contact", {
        company: key(6),
        id: pid,
        first: "Test",
        email: "test@gmail.com",
        dm: true,
      }),
    ).rejects.toThrow(/read-only/);
  }));
it("delivers one ownership request per manager and keeps private tasks and money out of other reps' rows", () =>
  tx(async () => {
    await change("ask", { company: key(6) });
    await change("ask", { company: key(6) });
    const dir = (
      await db.query<{
        company_directory: {
          rows: { id: string; next_step: string | null; paid: number | null }[];
        };
      }>("select company_directory()")
    ).rows[0].company_directory;
    // Another BDE's company is not in the list at all (decision 109).
    expect(dir.rows.find((c) => c.id === key(6))).toBeUndefined();
    await as(3);
    expect(
      (
        await db.query(
          "select * from notifications where type='ownership_request'",
        )
      ).rows,
    ).toHaveLength(1);
  }));
it("keeps a missing next step from leaving a partial prospect", () =>
  tx(async () => {
    await db.exec("savepoint start_capture");
    await expect(
      change("create", { ...prospect, purpose: "" }),
    ).rejects.toThrow();
    await db.exec("rollback to start_capture");
    expect(
      (await db.query("select * from companies where name=$1", [prospect.name]))
        .rows,
    ).toHaveLength(0);
  }));
it("uses state first, then phone area code, and leaves unknown zones for the rep", () => {
  expect(zoneFor("AZ", "2125550101")).toBe("America/Phoenix");
  expect(zoneFor("", "+1 212 555 0101")).toBe("America/New_York");
  expect(zoneFor("", "")).toBe("");
});
