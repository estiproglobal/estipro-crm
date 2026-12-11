import { beforeAll, afterAll, describe, it, expect } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { database, key } from "../database/fixture";
import { callableNow, shiftDay, dueState } from "../../src/lib/time";
let db: PGlite;
beforeAll(async () => {
  db = await database();
}, 60000);
afterAll(async () => {
  await db?.close();
});
const uid = (n: number) => "'" + key(n) + "'";
async function as(rep: number) {
  await db.exec(
    "set local role authenticated; set local request.jwt.claim.sub=" + uid(rep),
  );
}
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
describe("Sales database", () => {
  it("loads the migrations, seed templates, cadences and trade sample sets", async () => {
    expect(await scalar("select count(*)::int from templates")).toBe(11);
    expect(await scalar("select count(*)::int from cadences")).toBe(11);
    expect(
      await scalar("select count(*)::int from sample_sets"),
    ).toBeGreaterThan(10);
  });
  it("requires a next step in the same transaction", async () =>
    isolated(async () => {
      await db.exec("delete from followups where company_id=" + uid(6));
      await expect(db.exec("set constraints all immediate")).rejects.toThrow(
        /exactly one/,
      );
    }));
  it("rejects a second company reminder", async () => {
    await expect(
      db.exec(
        "insert into followups(company_id,channel,purpose,due_date) values(" +
          uid(6) +
          ",'call','Duplicate',current_date)",
      ),
    ).rejects.toThrow(/unique/);
  });
  it("lets a rep see only their own companies, never another rep's records or queue", async () =>
    isolated(async () => {
      await as(1);
      expect(await scalar("select count(*)::int from companies")).toBe(2);
      expect(await scalar("select count(*)::int from contacts where company_id=" + uid(6))).toBe(0);
      expect(
        (
          await db.query(
            "update companies set name='Changed' where id=" +
              uid(6) +
              " returning id",
          )
        ).rows,
      ).toHaveLength(0);
      expect(
        await scalar(
          "select count(*)::int from followups where company_id=" + uid(6),
        ),
      ).toBe(0);
    }));
  it("blocks inactive reps", async () =>
    isolated(async () => {
      await as(4);
      for (const table of [
        "companies",
        "followups",
        "deals",
        "users",
        "templates",
        "deal_scores",
      ])
        expect(await scalar("select count(*)::int from " + table)).toBe(0);
    }));
  it("makes logging and scheduling atomic and rejects a stale task", async () =>
    isolated(async () => {
      await as(1);
      const id = await scalar(
        "select id from followups where company_id=" + uid(7),
      );
      const call =
        "select log_and_schedule('" +
        id +
        "','call','connected','Received samples','email','Ask for plans',current_date+2)";
      await db.exec(call);
      await db.exec("set constraints all immediate");
      expect(
        await scalar(
          "select count(*)::int from followups where status='open' and company_id=" +
            uid(7),
        ),
      ).toBe(1);
      await expect(db.exec(call)).rejects.toThrow();
    }));
  it("tracks each deal and reconciles movement with open weighted value", async () => {
    expect(
      await scalar(
        "select count(*)::int from followups where company_id=" +
          uid(5) +
          " and status='open'",
      ),
    ).toBe(2);
    expect(
      await scalar(
        "select sum(change)=(select sum(weighted_value(d)) from deals d) from pipeline_movement",
      ),
    ).toBe(true);
    expect(
      await scalar("select sum(change)::float from pipeline_movement"),
    ).toBe(322.5);
  });
  it("explains the close score", async () => {
    expect(
      await scalar("select score from deal_scores where id=" + uid(8)),
    ).toBe(66);
  });
  it.each([
    [999.99, 0],
    [1000, 20000],
    [1499, 20000],
    [1500, 30000],
    [2250, 40000],
  ])("calculates commission at %s", async (paid, expected) =>
    expect(
      await scalar("select commission_pkr(" + paid + ",1000,20000,500,10000)"),
    ).toBe(expected),
  );
  it("pauses collection on a pending receipt and credits the winning rep only after verification", async () =>
    isolated(async () => {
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
      expect(
        await scalar(
          "select checked::float from monthly_commission(" +
            uid(1) +
            ",current_date)",
        ),
      ).toBe(0);
      expect(
        await scalar(
          "select count(*)::int from today_queue where deal_id=" + uid(8),
        ),
      ).toBe(0);
      await as(3);
      await db.exec(
        "update payments set verified_at=now() where deal_id=" + uid(8),
      );
      await db.exec("set constraints all immediate");
      expect(
        await scalar(
          "select checked::float from monthly_commission(" +
            uid(1) +
            ",current_date)",
        ),
      ).toBe(450);
      expect(
        await scalar("select payment_status from deals where id=" + uid(8)),
      ).toBe("paid");
    }));
  it("preserves due dates when work returns to the pool", async () =>
    isolated(async () => {
      await as(3);
      await db.exec("update companies set owner_id=null where id=" + uid(5));
      expect(
        await scalar(
          "select count(*)::int from followups where company_id=" +
            uid(5) +
            " and owner_id is null and due_date is not null",
        ),
      ).toBe(2);
    }));
  it("halts outreach immediately on a do-not-contact request", async () =>
    isolated(async () => {
      await as(1);
      await db.exec(
        "update companies set lifecycle='do_not_contact',not_a_fit_reason='Asked to stop' where id=" +
          uid(5),
      );
      await db.exec("set constraints all immediate");
      expect(
        await scalar(
          "select count(*)::int from followups where company_id=" +
            uid(5) +
            " and status='open'",
        ),
      ).toBe(0);
      await as(3);
      expect(
        await scalar(
          "select count(*)::int from notifications where type='review'",
        ),
      ).toBe(1);
    }));
});
describe("Shift and calling windows", () => {
  it.each([
    "2026-11-24T20:30:00Z",
    "2026-11-25T00:59:59Z",
    "2026-11-25T01:00:00Z",
  ])("matches SQL at %s", async (iso) =>
    expect(await scalar("select shift_day('" + iso + "')::text")).toBe(
      shiftDay(new Date(iso)),
    ),
  );
  it("keeps 1:30 AM PKT in the previous shift", () =>
    expect(shiftDay(new Date("2026-11-24T20:30:00Z"))).toBe("2026-11-24"));
  it("marks timed callbacks late at 15 minutes and overdue at 60", () => {
    const due = new Date("2026-11-24T15:00:00Z");
    expect(dueState(new Date(+due + 900000), null, due)).toBe("late");
    expect(dueState(new Date(+due + 3600000), null, due)).toBe("overdue");
  });
  it.each([
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Phoenix",
    "America/Los_Angeles",
    "America/Anchorage",
    "America/Adak",
    "Pacific/Honolulu",
  ])("agrees with PostgreSQL in %s over both clock changes", async (zone) => {
    for (const day of [
      "2026-03-06",
      "2026-03-08",
      "2026-03-09",
      "2026-10-30",
      "2026-11-01",
      "2026-11-02",
    ]) {
      for (const hour of [12, 15, 19, 23]) {
        const iso = day + "T" + hour + ":00:00Z";
        expect(
          await scalar("select callable_now('" + iso + "','" + zone + "')"),
        ).toBe(callableNow(new Date(iso), zone));
      }
    }
  });
  it("keeps Phoenix on MST while Denver changes", () => {
    const t = new Date("2026-03-09T14:00Z");
    expect(callableNow(t, "America/Phoenix")).toBe(false);
    expect(callableNow(t, "America/Denver")).toBe(true);
  });
});
describe("Ownership and stage boundaries", () => {
  it("refuses a self-verified payment from a rep", async () =>
    isolated(async () => {
      await as(1);
      await expect(
        db.exec(
          "insert into payments(deal_id,amount,method,received_at,verified_by,verified_at) values(" +
            uid(8) +
            ",450,'other',current_date," +
            uid(1) +
            ",now())",
        ),
      ).rejects.toThrow(/permission/);
    }));
  it("moves a pool follow-up with its original due date", async () =>
    isolated(async () => {
      await as(3);
      const initial = await scalar(
        "select due_date::text from followups where company_id=" + uid(6),
      );
      await db.exec("update companies set owner_id=null where id=" + uid(6));
      await as(1);
      await db.exec("select claim_company(" + uid(6) + ")");
      await db.exec("set constraints all immediate");
      expect(
        await scalar(
          "select due_date::text from followups where owner_id=" +
            uid(1) +
            " and company_id=" +
            uid(6),
        ),
      ).toBe(initial);
      await expect(
        db.exec("select claim_company(" + uid(6) + ")"),
      ).rejects.toThrow(/unavailable/);
    }));
  it("reconciles re-pricing and a winner leaving the pipeline", async () =>
    isolated(async () => {
      await db.exec(
        "update settings set values_json=jsonb_set(values_json,'{stage_probability,price_sent}','0.60')",
      );
      await db.exec("update deals set price_amount=550 where id=" + uid(8));
      await db.exec(
        "update deals set stage='won',payment_terms='half_upfront' where id=" +
          uid(8),
      );
      expect(
        await scalar(
          "select sum(change)=(select sum(weighted_value(d)) from deals d) from pipeline_movement",
        ),
      ).toBe(true);
    }));
  it("replaces the last collection reminder with next-plans outreach after full verification", async () =>
    isolated(async () => {
      await db.exec(
        "update deals set stage='lost',lost_reason='Turnaround too slow' where id=" +
          uid(9),
      );
      await db.exec(
        "update followups set status='cancelled' where deal_id=" + uid(9),
      );
      await as(1);
      await db.exec(
        "update deals set stage='won',payment_terms='upfront' where id=" +
          uid(8),
      );
      await db.exec(
        "insert into payments(deal_id,amount,received_at,method) values(" +
          uid(8) +
          ",450,current_date,'other')",
      );
      await as(3);
      await db.exec(
        "update payments set verified_at=now() where deal_id=" + uid(8),
      );
      await db.exec("set constraints all immediate");
      expect(
        await scalar(
          "select purpose from followups where company_id=" +
            uid(5) +
            " and status='open' and deal_id is null",
        ),
      ).toBe("Ask about the next plans");
    }));
  it("prevents closing a company as not a fit while jobs are open", async () =>
    isolated(async () => {
      await as(1);
      await expect(
        db.exec(
          "update companies set lifecycle='not_a_fit',not_a_fit_reason='Outside our services' where id=" +
            uid(5),
        ),
      ).rejects.toThrow(/Resolve the open jobs/);
    }));
  it("lets a price go out without the design questions or scope notes (decision 76)", async () =>
    isolated(async () => {
      await as(1);
      await db.exec("update deals set campaign='design' where id=" + uid(9));
      await db.exec(
        "update deals set stage='price_sent',price_amount=1250,delivery_date=current_date+3 where id=" + uid(9),
      );
    }));
  it("repairs missing steps once and snapshots the pipeline once", async () =>
    isolated(async () => {
      await db.exec("delete from followups where company_id=" + uid(6));
      expect(await scalar("select crm_private.repair_next_steps()")).toBe(1);
      expect(await scalar("select crm_private.repair_next_steps()")).toBe(0);
      await db.exec(
        "select crm_private.take_snapshot(); select crm_private.take_snapshot(); set constraints all immediate",
      );
      expect(
        await scalar(
          "select sum(weighted_value)::float from pipeline_snapshots",
        ),
      ).toBe(322.5);
    }));
  it("enables row security on every business table", async () =>
    expect(
      await scalar(
        "select count(*)::int from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity",
      ),
    ).toBe(0));
  it("rolls an invalid log back without recording a call", async () =>
    isolated(async () => {
      await as(1);
      const task = await scalar(
        "select id from followups where company_id=" + uid(7),
      );
      await db.exec("savepoint before_log");
      await expect(
        db.exec(
          "select log_and_schedule('" +
            task +
            "','call','connected','Asked for plans','call','',current_date)",
        ),
      ).rejects.toThrow(/next step/);
      await db.exec("rollback to before_log");
      expect(
        await scalar(
          "select count(*)::int from activities where company_id=" + uid(7),
        ),
      ).toBe(0);
    }));
});
it("captures a prospect, then moves its reminder to the first set of plans", async () =>
  isolated(async () => {
    await as(1);
    const id = await scalar(
      "select create_prospect('Demo builders','Sam','Pine','sam@demobuilders.example',null,'America/Chicago',true,array[(select id from sample_sets where is_active order by name limit 1)],'call','Confirm samples',current_date+2)",
    );
    expect(
      await scalar("select lifecycle from companies where id='" + id + "'"),
    ).toBe("samples_sent");
    const deal = await scalar(
      "select record_plans('" +
        id +
        "','Office addition','estimating','https://example.com/plans',current_date+6,null,'call','Check scope',current_date+1)",
    );
    await db.exec("set constraints all immediate");
    expect(
      await scalar(
        "select deal_id from followups where company_id='" +
          id +
          "' and status='open'",
      ),
    ).toBe(deal);
  }));
describe("Workspace access", () => {
  it("finds records by email, reference, name and formatted phone", async () =>
    isolated(async () => {
      await as(1);
      await db.exec(
        "update companies set phone_main='+16155550142' where id=" + uid(5),
      );
      for (const term of [
        "riley@example.com",
        "D-0001",
        "Ridgeline",
        "(615) 555-0142",
      ])
        expect(
          (await db.query("select * from workspace_search($1)", [term])).rows
            .length,
        ).toBeGreaterThan(0);
    }));
  it("saves only the signed-in user's personal preferences", async () =>
    isolated(async () => {
      await as(1);
      await db.exec("savepoint calling");
      await expect(
        db.exec("select personal_settings('Alex','paper','comfortable')"),
      ).rejects.toThrow(/Only an admin can change a calling name/);
      await db.exec("rollback to savepoint calling");
      await db.exec("select personal_settings(null,'paper','comfortable')");
      expect(
        await scalar(
          "select density from staff_profiles() where id=" + uid(1),
        ),
      ).toBe("comfortable");
      expect(
        await scalar(
          "select count(*)::int from staff_profiles() where id=" + uid(2),
        ),
      ).toBe(0);
      await as(4);
      await expect(
        db.exec("select personal_settings('Other','night','compact')"),
      ).rejects.toThrow(/Sign in/);
    }));
  it("checks the exact company domain", async () => {
    expect(
      await scalar("select allowed_login_email('a@estiproglobal.com')"),
    ).toBe(true);
    expect(
      await scalar("select allowed_login_email('a@fakeestiproglobal.com')"),
    ).toBe(false);
  });
});
