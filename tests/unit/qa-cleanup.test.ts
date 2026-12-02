import { afterAll, beforeAll, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { database } from "../database/fixture";

// Stage 6D: scripts/qa-cleanup.sql removes exactly the three QA companies and nothing else.
let db: PGlite;
const tester = "30000000-0000-4000-8000-000000000099";
beforeAll(async () => {
  db = await database();
  await db.exec(`begin;
    insert into auth.users(id,email) values ('${tester}','adrianm@estiproglobal.com');
    insert into users(id,email,full_name,calling_name,role,is_active) values ('${tester}','adrianm@estiproglobal.com','Adrian M','Adrian','bde',true);
    insert into companies(ref,name,timezone,owner_id) values
      ('EP-0120','ZZ Test Drywall','America/Chicago','${tester}'),
      ('EP-0121','ZZ Test Concrete','America/Chicago','${tester}'),
      ('EP-0122','ZZ Test Glass','America/Chicago','${tester}'),
      ('EP-0119','Test','America/Chicago','${tester}');
    insert into contacts(company_id,first_name,last_name,is_decision_maker,email)
      select id,'Pat','Owner',true,'pat@'||lower(replace(name,' ',''))||'.example' from companies where ref like 'EP-01%';
    insert into contacts(company_id,first_name,last_name,is_decision_maker) select id,'Dupe','',false from companies where ref='EP-0120';
    insert into deals(company_id,name,campaign,drawings_link,bid_due_date) select id,'QA job','estimating','https://example.com/qa',current_date+5 from companies where ref='EP-0120';
    insert into followups(company_id,channel,purpose,due_date) select id,'call','QA step',current_date+1 from companies where ref in ('EP-0121','EP-0122','EP-0119');
    insert into followups(company_id,deal_id,channel,purpose,due_date) select company_id,id,'call','QA job step',current_date+1 from deals where name='QA job';
    update deals set stage='price_sent',price_amount=1250,delivery_date=current_date+2,priced_by='QA',package_confirmed=true where name='QA job';
    update deals set stage='won',payment_terms='upfront' where name='QA job';
    insert into payments(deal_id,amount,received_at,method) select id,99999,current_date,'Other' from deals where name='QA job';
    insert into saved_views(user_id,entity,name,filters,columns) values ('${tester}','companies','QA all columns','{}','[]');
    commit;`);
}, 60000);
afterAll(async () => {
  await db?.close();
});
it("removes the three QA companies, their job, payment, contacts and saved view, and keeps the rest", async () => {
  const before = Number((await db.query<{ n: number }>("select count(*)::int n from companies")).rows[0].n);
  await db.exec(readFileSync("scripts/qa-cleanup.sql", "utf8"));
  const left = (sql: string) => db.query<{ n: number }>(sql).then((r) => Number(r.rows[0].n));
  expect(await left("select count(*)::int n from companies where ref in ('EP-0120','EP-0121','EP-0122')")).toBe(0);
  expect(await left("select count(*)::int n from companies where ref='EP-0119'")).toBe(1);
  expect(await left("select count(*)::int n from companies")).toBe(before - 3);
  expect(await left("select count(*)::int n from payments where amount=99999")).toBe(0);
  expect(await left("select count(*)::int n from contacts where first_name='Dupe'")).toBe(0);
  expect(await left("select count(*)::int n from saved_views where name='QA all columns'")).toBe(0);
});
it("changes nothing when it does not find exactly the three QA companies", async () => {
  await expect(db.exec(readFileSync("scripts/qa-cleanup.sql", "utf8"))).rejects.toThrow(/Nothing was changed/);
  await db.exec("rollback");
});
