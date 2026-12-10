import { beforeAll, afterAll, expect, it } from "vitest";
import { database, key } from "../database/fixture";
import type { PGlite } from "@electric-sql/pglite";
import {
  focusable,
  group,
  ordered,
  zoneBand,
  defaultFilters,
  type Dashboard,
  type QueueRow,
} from "../../src/lib/shift";
import { standardWindow } from "../../src/lib/time";
let db: PGlite;
beforeAll(async () => {
  db = await database();
}, 60000);
afterAll(async () => {
  await db?.close();
});
async function as(n: number) {
  await db.exec("set local role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,true)", [
    key(n),
  ]);
}
async function tx(f: () => Promise<void>) {
  await db.exec("begin");
  try {
    await f();
  } finally {
    await db.exec("rollback");
  }
}
async function scalar<T>(sql: string, params: unknown[] = []) {
  return (await db.query<{ v: T }>(sql, params)).rows[0].v;
}
const dash = () => scalar<Dashboard>("select today_dashboard() v");
it("returns only the signed-in rep's open and completed queue, bids, triage and call captures", () =>
  tx(async () => {
    await as(1);
    const d = await dash();
    expect(d.rows.some((r) => r.company_id === key(5))).toBe(true);
    expect(d.rows.some((r) => r.company_id === key(6))).toBe(false);
    expect(d.bids.every((b) => b.company_id === key(5))).toBe(true);
    await as(2);
    const other = await dash();
    expect(other.rows.every((r) => r.company_id === key(6))).toBe(true);
    expect(await scalar("select shift_item($1) v", [d.rows[0].id])).toBeNull();
    await as(3);
    expect((await dash()).rows).toHaveLength(0);
  }));
it("fills a triage placeholder in place and rejects stale replacement", () =>
  tx(async () => {
    await db.query("update followups set is_triage=true where company_id=$1", [
      key(7),
    ]);
    await as(1);
    const d = await dash();
    expect(d.needs.some((n) => n.company_id === key(7))).toBe(true);
    const p = {
      company: key(7),
      date: d.shift,
      channel: "call",
      purpose: "Agree a bid date",
    };
    await db.query("select set_triage_step($1)", [p]);
    expect((await dash()).needs.some((n) => n.company_id === key(7))).toBe(
      false,
    );
    await expect(db.query("select set_triage_step($1)", [p])).rejects.toThrow(
      /already scheduled/,
    );
  }));
it("sends the ten-minute and due alerts once, to the owner, and withdraws reminders after snooze", () =>
  tx(async () => {
    await db.query(
      "update followups set due_date=null,due_at=now()+interval '9 minutes' where company_id=$1",
      [key(7)],
    );
    await as(2);
    const reminders = () =>
      scalar<{
        created: { id: string; payload: { phase: string } }[];
        notice: { id: string } | null;
      }>("select shift_reminders() v");
    expect((await reminders()).created).toHaveLength(0);
    await as(1);
    expect((await reminders()).created[0].payload.phase).toBe("soon");
    expect((await reminders()).created).toHaveLength(0);
    await db.query(
      "update followups set due_at=now()-interval '1 minute' where company_id=$1",
      [key(7)],
    );
    const due = await reminders();
    expect(due.created[0].payload.phase).toBe("due");
    expect((await reminders()).created).toHaveLength(0);
    await db.query(
      "update followups set due_at=now()+interval '20 minutes' where company_id=$1",
      [key(7)],
    );
    expect((await reminders()).notice).toBeNull();
  }));
it("files a captured call once, without completing the next step", () =>
  tx(async () => {
    const eid = await scalar<string>(
      "insert into call_events(owner_id,remote_phone) values($1,'+1 212 555 0142') returning id v",
      [key(1)],
    );
    await as(1);
    expect((await dash()).untagged.some((x) => x.id === eid)).toBe(true);
    const before = (await dash()).rows.map((x) => x.id);
    await db.query("select tag_shift_call($1)", [
      { id: eid, company: key(7), outcome: "connected", unmatched: true },
    ]);
    const after = await dash();
    expect(after.untagged.some((x) => x.id === eid)).toBe(false);
    expect(after.rows.map((x) => x.id)).toEqual(before);
    expect(after.connected).toBeGreaterThan(0);
  }));
const base = {
  id: "a",
  company_id: "c",
  due_date: "2026-11-24",
  due_shift: "2026-11-24",
  due_at: null,
  timezone: "America/Phoenix",
  calling_window: standardWindow,
  temperature: "warm",
  campaigns: ["design"],
  status: "open",
  channel: "call",
  stage: "lead",
  name: "Example",
} as QueueRow;
it("keeps the PKT shift across midnight and honors each US zone's calling window", () => {
  const now = new Date("2026-11-25T01:30:00+05:00");
  for (const zone of [
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Los_Angeles",
    "America/Phoenix",
    "America/Anchorage",
    "Pacific/Honolulu",
  ]) {
    expect(group({ ...base, timezone: zone }, now, "06:00")).toBe(
      "Callable now",
    );
  }
  expect(
    group(
      { ...base, due_at: "2026-11-24T21:00:00Z", due_date: null },
      now,
      "06:00",
    ),
  ).toBe("Later today");
  // A company with no calling days is never callable now, and Follow-up mode skips it.
  expect(
    group({ ...base, calling_window: { ...standardWindow, days: [] } }, now, "06:00"),
  ).toBe("Later today");
  expect(
    focusable({ ...base, calling_window: { ...standardWindow, days: [] } }, now),
  ).toBe(false);
  expect(group(base, new Date("2026-11-25T06:00:00+05:00"), "06:00")).toBe(
    "Overdue",
  );
});
it("puts a late callback under Callable now even when their office is closed (R9)", () => {
  // 1:30 AM PKT; the callback was at 1:15 AM PKT, and the company has no calling days.
  const now = new Date("2026-11-25T01:30:00+05:00");
  const late = {
    ...base,
    due_date: null,
    due_at: "2026-11-24T20:15:00Z",
    calling_window: { ...standardWindow, days: [] },
  } as QueueRow;
  expect(group(late, now, "06:00")).toBe("Callable now");
  expect(focusable(late, now)).toBe(true);
  // Not yet due: still Later today.
  expect(group({ ...late, due_at: "2026-11-24T21:00:00Z" }, now, "06:00")).toBe("Later today");
});
it("moves Mountain's strip for DST, keeps Arizona fixed and ranks timed callbacks first", () => {
  const winter = zoneBand("2026-12-01", "America/Denver", standardWindow),
    summer = zoneBand("2026-07-01", "America/Denver", standardWindow);
  expect(winter[0].left - summer[0].left).toBe(10);
  expect(
    zoneBand("2026-07-01", "America/Phoenix", standardWindow)[0].left,
  ).toBe(winter[0].left);
  const hot = { ...base, id: "hot", temperature: "hot" },
    timed = { ...base, id: "timed", due_at: "2026-11-24T18:00:00Z" };
  expect(ordered([base, hot, timed], defaultFilters).map((x) => x.id)).toEqual([
    "timed",
    "hot",
    "a",
  ]);
});
