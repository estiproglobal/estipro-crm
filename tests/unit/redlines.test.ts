// Stage 7B (PLAN-7): redlines. An admin comments on a company or a job; it is pinned on the timeline
// until the owner (or an admin) resolves it. Company 5 and its jobs 8 and 9 belong to BDE 1.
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
const act = async (p: Record<string, unknown>) =>
  (await db.query<{ id: string }>("select redline_action('" + JSON.stringify(p).replaceAll("'", "''") + "') id")).rows[0].id;
const refused = async (p: Record<string, unknown>, why: RegExp) => {
  await db.exec("savepoint s");
  await expect(act(p)).rejects.toThrow(why);
  await db.exec("rollback to savepoint s");
};
type Entry = { id: string; kind: string; title: string; body: string; job: string | null; pinned: boolean; resolved_at: string | null; resolved_by: string | null; author: string };
const entry = async (id: string) =>
  (await db.query<{ h: Entry[] }>("select record_work(" + uid(5) + ")->'history' h")).rows[0].h.find((e) => e.id === id)!;
const notices = async (type: string, user: number) => {
  await system();
  return (await db.query<{ title: string; body: string }>("select title, body from notifications where type='" + type + "' and user_id=" + uid(user))).rows;
};

describe("Redlines", () => {
  it("an admin posts one on a company: it is pinned and the owner is told", () =>
    isolated(async () => {
      await as(3);
      await refused({ kind: "post", company: key(5), body: "  " }, /Write the redline first/);
      const id = await act({ kind: "post", company: key(5), body: "Ask for the very next job this week." });
      const e = await entry(id);
      expect(e).toMatchObject({ kind: "redline", title: "Redline", pinned: true, job: null, resolved_at: null, author: "Demo Manager" });
      const n = await notices("redline", 1);
      expect(n).toHaveLength(1);
      expect(n[0].title).toBe("Redline from Demo Manager");
      expect(n[0].body).toContain("Ask for the very next job this week.");
    }));
  it("a redline can sit on one job", () =>
    isolated(async () => {
      await as(3);
      const id = await act({ kind: "post", company: key(5), deal: key(8), body: "Chase this price before the bid." });
      expect((await entry(id)).job).toBeTruthy();
      // A job from another company is refused.
      await refused({ kind: "post", company: key(6), deal: key(8), body: "x" }, /Job not found/);
    }));
  it("a BDE cannot post a redline", () =>
    isolated(async () => {
      await as(1);
      await refused({ kind: "post", company: key(5), body: "Mine" }, /Only an admin/);
    }));
  it("the owner resolves it: it is no longer pinned, it says who, and the admin is told", () =>
    isolated(async () => {
      await as(3);
      const id = await act({ kind: "post", company: key(5), body: "Add the estimator as a second contact." });
      // Another BDE cannot resolve it, and cannot write to the table directly.
      await as(2);
      await refused({ kind: "resolve", id }, /Only the owner or an admin/);
      await db.exec("savepoint s");
      await expect(db.exec("update comments set resolved_at=now() where id='" + id + "'")).rejects.toThrow(/permission denied/);
      await db.exec("rollback to savepoint s");
      await as(1);
      await act({ kind: "resolve", id });
      const e = await entry(id);
      expect(e.pinned).toBe(false);
      expect(e.kind).toBe("redline");
      expect(e.resolved_by).toBe("Demo Rep");
      expect(e.resolved_at).toBeTruthy();
      await refused({ kind: "resolve", id }, /already resolved/);
      expect(await notices("redline_resolved", 3)).toHaveLength(1);
    }));
  it("an admin can resolve their own redline without a notice to themselves", () =>
    isolated(async () => {
      await as(3);
      const id = await act({ kind: "post", company: key(5), body: "Done on the call." });
      await act({ kind: "resolve", id });
      expect((await entry(id)).resolved_by).toBe("Demo Manager");
      expect(await notices("redline_resolved", 3)).toHaveLength(0);
    }));
});
