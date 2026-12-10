import { beforeAll, afterAll, describe, it, expect } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { database, key } from "../database/fixture";

// Stage 6D: the QA fixes (docs/QA-REPORT-2026-12-01.md) and Dialer mode (decisions 52 to 63).
let db: PGlite;
beforeAll(async () => {
  db = await database();
}, 60000);
afterAll(async () => {
  await db?.close();
});
const ridgeline = key(5); // rep 1's company with two open jobs
const northgate = key(6); // rep 2's company
const cobalt = key(7); // rep 1's company with no jobs, follow-up overdue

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
async function fails(sql: string, params: unknown[], re: RegExp) {
  await db.exec("savepoint expected");
  await expect(db.query(sql, params)).rejects.toThrow(re);
  await db.exec("rollback to savepoint expected");
}
const rule = () => db.exec("set constraints all immediate");
void northgate;

describe("Batch A: one company per call, search", () => {
  it("opens one company with its header row and record in one call", () =>
    isolated(async () => {
      const page = await v<{
        row: { id: string; name: string; next_step: string; due: string };
        detail: { tasks: unknown[]; people: unknown[] };
      }>("select company_page($1) v", [cobalt]);
      expect(page.row.id).toBe(cobalt);
      expect(page.row.name).toBe("Cobalt Mechanical");
      expect(page.row.next_step).toMatch(/Ask about the next set of plans/);
      expect(page.detail.tasks).toHaveLength(1);
      expect(page.detail.people).toHaveLength(1);
    }));
  it("keeps the list and the single row in the same shape", () =>
    isolated(async () => {
      const list = await v<{ rows: Record<string, unknown>[] }>(
        "select company_directory() v",
      );
      const one = await v<{ row: Record<string, unknown> }>(
        "select company_page($1) v",
        [ridgeline],
      );
      const fromList = list.rows.find((r) => r.id === ridgeline)!;
      expect(Object.keys(one.row).sort()).toEqual(Object.keys(fromList).sort());
      expect(one.row.next_step).toBe(fromList.next_step);
    }));
  it("returns no row for a company that does not exist", () =>
    isolated(async () => {
      expect(
        await v("select company_page($1) v", [randomUUID()]),
      ).toBeFalsy();
    }));
  it("lists the list choices without the rows", () =>
    isolated(async () => {
      const meta = await v<{ rows: unknown[]; samples: unknown[]; cadences: unknown[] }>(
        "select company_directory_meta() v",
      );
      expect(meta.rows).toHaveLength(0);
      expect(meta.samples.length).toBeGreaterThan(10);
      expect(meta.cadences.length).toBeGreaterThan(5);
    }));
  it("searches companies first and names the company of a contact", () =>
    isolated(async () => {
      const hits = (
        await db.query<{ kind: string; label: string; company: string }>(
          "select * from workspace_search('ridgeline')",
        )
      ).rows;
      expect(hits[0].kind).toBe("Company");
      const riley = (
        await db.query<{ kind: string; company: string; company_id: string }>(
          "select * from workspace_search('riley')",
        )
      ).rows[0];
      expect(riley.kind).toBe("Contact");
      expect(riley.company).toBe("Ridgeline Drywall & Acoustics");
      expect(riley.company_id).toBe(ridgeline);
    }));
  it("counts open jobs in the overview", () =>
    isolated(async () => {
      const o = await v<{ deals: number; owned: number }>(
        "select company_overview() v",
      );
      expect(o.deals).toBe(2);
      expect(o.owned).toBe(2);
    }));
});

type Task = { id: string; revision: string; due: string; cadence_step: number | null };
const openTask = (company: string, deal: string | null = null) =>
  db
    .query<Task>(
      "select id,updated_at::text revision,coalesce(due_date,shift_day(due_at))::text due,cadence_step from followups where company_id=$1 and deal_id is not distinct from $2 and status='open'",
      [company, deal],
    )
    .then((r) => r.rows[0]);
const day = (n: number) => v<string>("select (shift_day(now())+$1::int)::text v", [n]);
async function log(
  company: string,
  extra: Record<string, unknown>,
  mode = "log",
  deal: string | null = null,
) {
  const t = await openTask(company, deal);
  return v<string>("select submit_work($1,$2) v", [
    mode,
    {
      company,
      task: t.id,
      revision: t.revision,
      token: randomUUID(),
      type: "call",
      outcome: "connected",
      channel: "call",
      purpose: "Next call",
      date: await day(3),
      ...extra,
    },
  ]);
}
const tally = () =>
  v<{ done: number; due: number }>("select today_dashboard()->'followups' v");

describe("Batch B: notes, retries, snooze and stage moves", () => {
  it("saves a note without touching the follow-up (decision 57)", () =>
    isolated(async () => {
      const before = await openTask(cobalt);
      await log(cobalt, { type: "note", body: "Owner is on site all week", date: null }, "note");
      const after = await openTask(cobalt);
      expect(after.id).toBe(before.id);
      expect(after.due).toBe(before.due);
      expect(
        await v<number>(
          "select count(*)::int v from activities where company_id=$1 and type='note'",
          [cobalt],
        ),
      ).toBe(1);
      // A note sent through the old log mode is treated the same way.
      await log(cobalt, { type: "note", body: "Second note" });
      expect((await openTask(cobalt)).id).toBe(before.id);
      await fails(
        "select submit_work('note',$1)",
        [{ company: cobalt, task: before.id, revision: before.revision, token: randomUUID(), body: " " }],
        /Write the note/,
      );
    }));
  it("keeps the cadence step on a second unanswered call in the same shift day", () =>
    isolated(async () => {
      await db.exec("reset role");
      await db.query("select crm_private.begin_cadence($1,null,'samples',now())", [cobalt]);
      await db.exec("set local role authenticated");
      await log(cobalt, { outcome: "no_answer" });
      const first = await openTask(cobalt);
      expect(first.cadence_step).toBe(1);
      await log(cobalt, { outcome: "voicemail", date: await day(1) });
      const second = await openTask(cobalt);
      expect(second.id).toBe(first.id);
      expect(second.cadence_step).toBe(1);
      expect(second.due).toBe(await day(1));
      // A connected call moves the cadence on again.
      await log(cobalt, { outcome: "connected" });
      expect((await openTask(cobalt)).cadence_step).toBe(2);
      await rule();
    }));
  it("counts a second unanswered call on a follow-up due today as done for the day (R8, decision 85)", () =>
    isolated(async () => {
      await db.exec("reset role");
      await db.query("select crm_private.begin_cadence($1,null,'samples',now())", [cobalt]);
      await db.exec("set local role authenticated");
      // First try: no answer, and the BDE sets a callback for later today.
      await log(cobalt, { outcome: "no_answer", date: await day(0) });
      const due = await openTask(cobalt);
      expect(due.due).toBe(await day(0));
      expect(due.cadence_step).toBe(1);
      const before = await tally();
      // Second try on the callback: no answer again, next try tomorrow.
      await log(cobalt, { outcome: "voicemail", date: await day(1) });
      const next = await openTask(cobalt);
      expect(next.id).not.toBe(due.id);
      expect(next.due).toBe(await day(1));
      expect(next.cadence_step).toBe(1);
      expect(
        await v<string>("select status::text v from followups where id=$1", [due.id]),
      ).toBe("done");
      const after = await tally();
      expect(after.done).toBe(before.done + 1);
      expect(after.due).toBe(before.due);
      await rule();
    }));
  it("keeps a second try open when the next try is later the same day, so redialing cannot raise the count", () =>
    isolated(async () => {
      await log(cobalt, { outcome: "no_answer", date: await day(0) });
      const due = await openTask(cobalt);
      const before = await tally();
      await log(cobalt, { outcome: "voicemail", date: await day(0) });
      await log(cobalt, { outcome: "no_answer", date: await day(0) });
      const still = await openTask(cobalt);
      expect(still.id).toBe(due.id);
      expect(still.due).toBe(await day(0));
      expect(await tally()).toEqual(before);
      await rule();
    }));
  it("never snoozes a follow-up to an earlier day (QA item 14)", () =>
    isolated(async () => {
      await log(cobalt, { date: await day(5) });
      await db.exec("savepoint s");
      await expect(log(cobalt, { date: await day(1) }, "snooze")).rejects.toThrow(
        /Snooze moves a follow-up later/,
      );
      await db.exec("rollback to savepoint s");
      await log(cobalt, { date: await day(6) }, "snooze");
      expect((await openTask(cobalt)).due).toBe(await day(6));
      await fails(
        "select company_change('snooze',$1)",
        [{ ids: [cobalt], value: await day(1) }],
        /Snooze moves a follow-up later/,
      );
    }));
  it("logs samples sent from a connected call on a New lead (QA item 15)", () =>
    isolated(async () => {
      const id = await v<string>(
        "select create_prospect('Dialer Glass','Tia','Moss','tia@dialerglass.example',null,'America/Chicago',false,'{}','call','Send samples',shift_day(now())+1) v",
      );
      const set = await v<string>(
        "select id v from sample_sets where is_active order by name limit 1",
      );
      const chosen = await day(2);
      await log(id, { samples: [set], date: chosen, purpose: "Check the samples arrived" });
      expect(
        await v<string>("select lead_stage::text v from companies where id=$1", [id]),
      ).toBe("samples_sent");
      expect(
        await v<number>(
          "select count(*)::int v from activities where company_id=$1 and type='samples_sent'",
          [id],
        ),
      ).toBe(1);
      const t = await openTask(id);
      expect(t.due).toBe(chosen);
      expect(
        await v<string>(
          "select c.key v from followups f join cadence_runs r on r.id=f.cadence_run_id join cadences c on c.id=r.cadence_id where f.id=$1",
          [t.id],
        ),
      ).toBe("samples");
      await rule();
    }));
  it("moves the next follow-up with a stage move on the ladder (QA item 4)", () =>
    isolated(async () => {
      const expected = await v<string>("select next_weekday(shift_day(now())+6)::text v");
      await db.query("select stage_action($1)", [
        { company: cobalt, kind: "lead", stage: "awaiting_project", job: "Fire Station 12", expected },
      ]);
      const step = () =>
        db
          .query<{ due: string; purpose: string }>(
            "select due_date::text due,purpose from followups where company_id=$1 and status='open'",
            [cobalt],
          )
          .then((r) => r.rows[0]);
      expect((await step()).due).toBe(
        await v<string>("select next_weekday($1::date+1)::text v", [expected]),
      );
      expect((await step()).purpose).toBe("Ask if the plans are out");
      await db.query("select stage_action($1)", [
        { company: cobalt, kind: "lead", stage: "project_asked" },
      ]);
      expect((await step()).purpose).toBe("Ask what they are bidding next");
      await rule();
    }));
  it("keeps the chosen date when a logged call also moves the stage", () =>
    isolated(async () => {
      const chosen = await day(4);
      const t = await openTask(cobalt);
      await db.query("select submit_work_and_move('log',$1)", [
        {
          company: cobalt,
          task: t.id,
          revision: t.revision,
          token: randomUUID(),
          type: "call",
          outcome: "connected",
          channel: "call",
          purpose: "Ask for the plans",
          date: chosen,
          lead_stage: "project_asked",
        },
      ]);
      expect((await openTask(cobalt)).due).toBe(chosen);
      await rule();
    }));
  it("counts follow-ups due today, done or not, and keeps work on closed companies (decision 58)", () =>
    isolated(async () => {
      // Rep 1: Cobalt is overdue from yesterday and Harbor Point is due today; Lakeview is due tomorrow.
      expect(await tally()).toEqual({ done: 0, due: 2 });
      // Done early: Lakeview is due tomorrow, so it does not count today.
      await log(ridgeline, { date: await day(5) }, "log", key(9));
      expect(await tally()).toEqual({ done: 0, due: 2 });
      // Overdue work done today counts as done today.
      await log(cobalt, {});
      expect(await tally()).toEqual({ done: 1, due: 2 });
      // Closing the company keeps the done follow-up in the count.
      await db.query("select stage_action($1)", [
        { company: cobalt, kind: "not_a_fit", reason: "Too small" },
      ]);
      expect(await tally()).toEqual({ done: 1, due: 2 });
    }));
});

const harbor = key(8); // Ridgeline's job at Price sent ($450)
const act = (p: Record<string, unknown>) => db.query("select stage_action($1)", [p]);
const next = async () => ({ channel: "call", purpose: "Ask what is next", date: await day(7) });
async function wonHarbor(extra: Record<string, unknown> = {}) {
  await act({ company: ridgeline, deal: harbor, kind: "won", terms: "upfront", next: await next(), ...extra });
}

describe("Batch C: data checks", () => {
  it("refuses a payment above the balance, at $0 or dated in the future (QA item 7)", () =>
    isolated(async () => {
      await wonHarbor();
      const pay = async (extra: Record<string, unknown>) =>
        act({ company: ridgeline, deal: harbor, kind: "payment", amount: 100, method: "Stripe", next: await next(), ...extra });
      await fails("select stage_action($1)", [{ company: ridgeline, deal: harbor, kind: "payment", amount: 99999 }], /more than the \$450\.00 still owed/);
      await fails("select stage_action($1)", [{ company: ridgeline, deal: harbor, kind: "payment", amount: 0 }], /more than \$0/);
      await fails(
        "select stage_action($1)",
        [{ company: ridgeline, deal: harbor, kind: "payment", amount: 50, date: await day(5) }],
        /cannot be dated in the future/,
      );
      await pay({ amount: 400 });
      // $50 is left; $60 is refused for a BDE.
      await fails("select stage_action($1)", [{ company: ridgeline, deal: harbor, kind: "payment", amount: 60 }], /\$50\.00 still owed/);
      const shown = await v<{ history: { kind: string; body: string }[] }>("select record_work($1) v", [ridgeline]);
      expect(shown.history.find((e) => e.kind === "payment")?.body).toMatch(/^\$400\.00, Stripe, received/);
    }));
  it("lets a manager record more than the balance", () =>
    isolated(async () => {
      await wonHarbor();
      await act({ company: ridgeline, deal: harbor, kind: "payment", amount: 500, override: true, next: await next() });
      expect(await v<number>("select sum(amount)::int v from payments where deal_id=$1", [harbor])).toBe(500);
    }, 3));
  it("records a payment taken at the win (decision 62)", () =>
    isolated(async () => {
      await wonHarbor({ paid_amount: 225, paid_date: await day(0), paid_method: "Payoneer" });
      const p = (
        await db.query<{ amount: string; method: string; verified_at: string | null }>(
          "select amount::text,method,verified_at from payments where deal_id=$1",
          [harbor],
        )
      ).rows;
      expect(p).toEqual([{ amount: "225.00", method: "Payoneer", verified_at: null }]);
      await rule();
    }));
  it("refuses a delivery date in the future (QA item 8)", () =>
    isolated(async () => {
      await act({ company: ridgeline, deal: harbor, kind: "won", terms: "pay_after_preview", next: await next() });
      await fails(
        "select stage_action($1)",
        [{ company: ridgeline, deal: harbor, kind: "delivered", date: await day(10) }],
        /cannot be in the future/,
      );
      await act({ company: ridgeline, deal: harbor, kind: "delivered", date: await day(-1), next: await next() });
    }));
  it("keeps the design answers on Record plans; the project city is optional (QA item 9, decision 75)", () =>
    isolated(async () => {
      const base = {
        company: cobalt,
        kind: "plans",
        name: "Garage ADU",
        campaign: "design",
        next: await next(),
      };
      const job = await v<string>("select stage_action($1) v", [
        { ...base, project_city: "Mesa", project_state: "az", qualifiers: { building: "home", work: "addition" } },
      ]);
      const d = (
        await db.query<{ project_state: string; building: string; no_bid_date: boolean }>(
          "select project_state,design_qualifiers->>'building' building,no_bid_date from deals where id=$1",
          [job],
        )
      ).rows[0];
      expect(d).toEqual({ project_state: "AZ", building: "home", no_bid_date: true });
      await rule();
    }));
  it("needs a note for Not a fit with the reason Other (QA item 37)", () =>
    isolated(async () => {
      await fails("select stage_action($1)", [{ company: cobalt, kind: "not_a_fit", reason: "Other" }], /Say why/);
      await act({ company: cobalt, kind: "not_a_fit", reason: "Other", note: "Sold the business" });
      expect(await v<string>("select not_a_fit_reason v from companies where id=$1", [cobalt])).toBe(
        "Other: Sold the business",
      );
    }));
  it("needs a sample set when samples went out with a new prospect (QA item 23)", () =>
    isolated(async () => {
      await fails(
        "select create_prospect('Set QA','Ann','Lee','ann@setqa.example',null,'America/Chicago',true,'{}','call','Check samples',shift_day(now())+2)",
        [],
        /Pick the sample sets/,
      );
    }));
  it("names the contact, company and owner of an email already in the CRM (QA item 19)", () =>
    isolated(async () => {
      await fails(
        "select company_change('contact',$1)",
        [{ company: cobalt, first: "Dupe", last: "Contact", email: "JULES@northgate.example" }],
        /This email belongs to Jules West at Northgate Glazing, owned by Second Rep\./,
      );
    }));
  it("shows another BDE's next step date but not its purpose (decision 59)", () =>
    isolated(async () => {
      const page = await v<{ row: { next_step: string | null; due: string | null } }>(
        "select company_page($1) v",
        [northgate],
      );
      expect(page.row.next_step).toBeNull();
      expect(page.row.due).toBe(await day(0));
      const own = await v<{ row: { next_step: string | null } }>("select company_page($1) v", [cobalt]);
      expect(own.row.next_step).toMatch(/Ask about the next set of plans/);
      const board = await v<{ leads: { id: string; due: string | null; next_purpose: string | null }[] }>(
        "select pipeline_board() v",
      );
      const ng = board.leads.find((l) => l.id === northgate)!;
      expect(ng.due).toBe(await day(0));
      expect(ng.next_purpose).toBeNull();
    }));
});

type Capture = { id: string; status: string; phone_digits: string | null; email: string | null };
const capture = (p: Record<string, unknown>) => v<Capture>("select dialer_capture($1) v", [p]);

describe("Dialer mode (decisions 52 to 54)", () => {
  it("captures with only a phone or an email, never with neither", () =>
    isolated(async () => {
      const a = await capture({ phone: "(813) 555-0164" });
      expect(a.phone_digits).toBe("8135550164");
      const b = await capture({ email: " Rick@SunbeltFraming.example ", name: "Rick Alvarez", note: "wants samples" });
      expect(b.email).toBe("rick@sunbeltframing.example");
      await fails("select dialer_capture($1)", [{ name: "Only a name" }], /phone number or an email/);
      await fails("select dialer_capture($1)", [{ email: "not-an-email" }], /Check the email/);
      // The rule also holds in the table itself.
      await fails("insert into dialer_leads(contact_name) values('x')", [], /dialer_phone_or_email/);
    }));
  it("shows a BDE only their own captures, and a manager everyone's", async () => {
    await isolated(async () => {
      await capture({ phone: "813 555 0101" });
      await db.query("select set_config('request.jwt.claim.sub',$1,true)", [key(2)]);
      await capture({ phone: "813 555 0102" });
      expect(await v<number>("select count(*)::int v from dialer_leads")).toBe(1);
      expect(await v<number>("select jsonb_array_length(dialer_list()->'rows') v")).toBe(1);
      await db.query("select set_config('request.jwt.claim.sub',$1,true)", [key(3)]);
      expect(await v<number>("select count(*)::int v from dialer_leads")).toBe(2);
      expect(await v<number>("select jsonb_array_length(dialer_list(true)->'rows') v")).toBe(2);
      // Only admin deletes; a manager's delete removes nothing.
      expect((await db.query("delete from dialer_leads returning id")).rows).toHaveLength(0);
    });
  });
  it("warns about a number already in the CRM or captured by someone else, without the details", async () => {
    await isolated(async () => {
      await db.exec("reset role");
      await db.exec("update companies set phone_main='(602) 555-0147' where id='" + cobalt + "'");
      await db.exec("set local role authenticated");
      await db.query("select set_config('request.jwt.claim.sub',$1,true)", [key(2)]);
      await capture({ phone: "+1 813 555 0177", note: "secret note" });
      await db.query("select set_config('request.jwt.claim.sub',$1,true)", [key(1)]);
      const m = await v<{ crm: { name: string; owner: string }[]; captures: Record<string, unknown>[] }>(
        "select dialer_matches($1) v",
        [{ phone: "602.555.0147" }],
      );
      expect(m.crm[0]).toMatchObject({ name: "Cobalt Mechanical", owner: "Demo Rep" });
      const other = await v<{ captures: Record<string, unknown>[] }>("select dialer_matches($1) v", [
        { phone: "813-555-0177" },
      ]);
      expect(other.captures).toHaveLength(1);
      expect(other.captures[0].who).toBe("Second Rep");
      expect(Object.keys(other.captures[0]).sort()).toEqual(["at", "mine", "who"]);
    });
  });
  it("turns a capture into a company with the capture time and note on its timeline", () =>
    isolated(async () => {
      const c = await capture({ phone: "(480) 555-0122", name: "Tom Becker", company: "Becker Drywall", note: "Said yes to samples" });
      await db.exec("reset role");
      await db.query("update dialer_leads set captured_at=now()-interval '3 days' where id=$1", [c.id]);
      await db.exec("set local role authenticated");
      const set = await v<string>("select id v from sample_sets where is_active order by name limit 1");
      const id = await v<string>("select dialer_convert($1,$2) v", [
        c.id,
        {
          name: "Becker Drywall", first: "Tom", last: "Becker", phone: "(480) 555-0122", zone: "America/Phoenix",
          sent: true, samples: [set], channel: "call", purpose: "Check the samples arrived", date: await day(2),
          trades: [], campaigns: [],
        },
      ]);
      const company = (
        await db.query<{ source: string; first: string }>(
          "select source,first_contacted_at::date::text first from companies where id=$1",
          [id],
        )
      ).rows[0];
      expect(company.source).toBe("Cold call, predictive dialer");
      expect(company.first).toBe(await v<string>("select (now()-interval '3 days')::date::text v"));
      const entries = await history(id);
      const oldest = entries[entries.length - 1];
      expect(oldest.title).toMatch(/^Captured in Dialer mode, \w{3} \d{1,2} \w{3}, \d{1,2}:\d{2} [AP]M PKT$/);
      expect(oldest.body).toBe("Said yes to samples");
      const row = (await db.query<{ status: string; company_id: string }>("select status,company_id from dialer_leads where id=$1", [c.id])).rows[0];
      expect(row).toEqual({ status: "converted", company_id: id });
      await fails("select dialer_convert($1,$2)", [c.id, {}], /already sorted/);
      await rule();
    }));
  it("drops with a reason, reopens, and undoes only a fresh capture", () =>
    isolated(async () => {
      const c = await capture({ phone: "503 555 0108" });
      await fails("select dialer_update($1)", [{ id: c.id, action: "drop" }], /Pick a reason/);
      await fails("select dialer_update($1)", [{ id: c.id, action: "drop", reason: "Other" }], /Say why/);
      await db.query("select dialer_update($1)", [{ id: c.id, action: "drop", reason: "Wrong number" }]);
      expect(await v<string>("select drop_reason v from dialer_leads where id=$1", [c.id])).toBe("Wrong number");
      await db.query("select dialer_update($1)", [{ id: c.id, action: "reopen" }]);
      expect(await v<string>("select status::text v from dialer_leads where id=$1", [c.id])).toBe("open");
      await db.query("select dialer_undo($1)", [c.id]);
      expect(await v<number>("select count(*)::int v from dialer_leads where id=$1", [c.id])).toBe(0);
      const old = await capture({ phone: "503 555 0109" });
      await db.exec("reset role");
      await db.query("update dialer_leads set created_at=now()-interval '5 minutes' where id=$1", [old.id]);
      await db.exec("set local role authenticated");
      await fails("select dialer_undo($1)", [old.id], /can no longer be undone/);
    }));
  it("counts open captures for Today and the sidebar, old ones after 2 shift days (decision 54)", () =>
    isolated(async () => {
      const fresh = await capture({ phone: "214 555 0190" });
      const stale = await capture({ email: "marco@pinecrest.example" });
      await db.exec("reset role");
      // Shift-day ageing across midnight PKT: 2 shift days back at 11 PM PKT.
      await db.query(
        "update dialer_leads set captured_at=((shift_day(now())-2)::timestamp+time '23:00') at time zone 'Asia/Karachi' where id=$1",
        [stale.id],
      );
      await db.exec("set local role authenticated");
      const t = await v<{ open: number; old: number; days: number }>("select today_dashboard()->'dialer' v");
      expect(t).toMatchObject({ open: 2, old: 1, days: 2 });
      expect(await v<{ open: number; old: number }>("select company_overview()->'dialer' v")).toEqual({ open: 2, old: 1 });
      await db.query("select dialer_update($1)", [{ id: stale.id, action: "drop", reason: "Not interested" }]);
      expect(await v<number>("select (today_dashboard()->'dialer'->>'old')::int v")).toBe(0);
      void fresh;
    }));
  it("finds captures in search by name, company, phone digits and email", () =>
    isolated(async () => {
      await capture({ phone: "(919) 555-0133", name: "Jenna Ruiz", company: "Ruiz Electric", email: "jenna@ruiz.example" });
      for (const term of ["jenna", "ruiz electric", "9195550133", "jenna@ruiz"]) {
        const hit = (await db.query<{ kind: string }>("select * from workspace_search($1)", [term])).rows.find(
          (h) => h.kind === "Dialer lead",
        );
        expect(hit, term).toBeTruthy();
      }
    }));
});

const history = (company: string) =>
  v<{ history: { title: string; body: string | null; kind: string }[] }>("select record_work($1) v", [
    company,
  ]).then((r) => r.history);

describe("Batch D: timeline, views, calling names, duplicates", () => {
  it("writes Nurture, Not a fit and Delivered on the timeline with the reason (QA item 17)", () =>
    isolated(async () => {
      await act({ company: cobalt, kind: "nurture", reason: "Slow season" });
      expect((await history(cobalt)).find((e) => e.title === "Moved to Nurture")?.body).toBe("Slow season");
      await act({ company: ridgeline, deal: harbor, kind: "won", terms: "pay_after_preview", next: await next() });
      await act({ company: ridgeline, deal: harbor, kind: "delivered", next: await next() });
      expect((await history(ridgeline)).some((e) => e.title === "Delivered")).toBe(true);
      // Sentence case, never "Samples Sent" (QA item 29).
      expect((await history(ridgeline)).some((e) => e.title === "Moved to Won")).toBe(true);
    }));
  it("lets the owner of a saved view rename and delete it (QA item 34)", () =>
    isolated(async () => {
      const id = await v<string>("select company_change('view',$1) v", [{ name: "QA view", columns: [], filters: {} }]);
      await db.query("select saved_view_change('rename',$1,'Hot leads')", [id]);
      expect(await v<string>("select name v from saved_views where id=$1", [id])).toBe("Hot leads");
      await db.query("select saved_view_change('delete',$1)", [id]);
      expect(await v<number>("select count(*)::int v from saved_views where id=$1", [id])).toBe(0);
    }));
  it("keeps another person's saved view safe", async () => {
    let id = "";
    await isolated(async () => {
      id = await v<string>("select company_change('view',$1) v", [{ name: "Rep two view", columns: [], filters: {} }]);
      await db.exec("set local role authenticated");
      await db.query("select set_config('request.jwt.claim.sub',$1,true)", [key(1)]);
      await fails("select saved_view_change('delete',$1)", [id], /Only the person who saved a view/);
    }, 2);
  });
  it("lets only an admin change a calling name (decision 60)", () =>
    isolated(async () => {
      await fails("select personal_settings('Someone else',null,null)", [], /Only an admin/);
      // Saving the same name again, as the settings form does, is fine.
      await db.query("select personal_settings('Demo Rep',null,null)");
    }));
  it("names the record a duplicate matches (QA item 38)", () =>
    isolated(async () => {
      await fails(
        "select company_change('facts',$1)",
        [{ company: cobalt, name: "Northgate Glazing", zone: "America/Phoenix", temperature: "warm", trades: [], campaigns: [] }],
        /This matches Northgate Glazing \(EP-\d+\), already in the CRM/,
      );
    }));
  it("dates New lead on the ladder from the first contact, not the import day (QA item 44)", () =>
    isolated(async () => {
      await db.exec("reset role");
      await db.query("update companies set first_contacted_at=now()-interval '200 days' where id=$1", [cobalt]);
      await db.exec("set local role authenticated");
      const reached = await v<string>("select (company_stage_detail($1)->'stage'->'reached'->>'new_lead')::date::text v", [cobalt]);
      expect(reached).toBe(await v<string>("select (now()-interval '200 days')::date::text v"));
    }));
});
