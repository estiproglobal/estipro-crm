import { gzipSync } from "node:zlib";
import fs from "node:fs";
import path from "node:path";
import { build } from "vite";
import { database, key } from "../tests/database/fixture.ts";
const db = await database();
const people = {};
for (const [role, n] of [
  ["bde", 1],
  ["manager", 3],
]) {
  await db.exec(
    "begin;set local role authenticated;set local request.jwt.claim.sub='" +
      key(n) +
      "'",
  );
  const select = async (sql) => (await db.query(sql)).rows;
  const count = async (sql) => Number((await select(sql))[0].n);
  const profile = (
    await select(
      "select id,email,calling_name,full_name,theme,density,role from staff_profiles() where id=auth.uid()",
    )
  )[0];
  const rows = await select(
    "select id,name,purpose,channel,is_overdue from today_queue where owner_id=auth.uid() order by is_overdue desc",
  );
  const jobs = await select(
    "select d.id,d.name,d.ref,d.stage,c.name company from deals d join companies c on c.id=d.company_id where d.stage in ('plans_received','price_sent') order by d.ref",
  );
  people[role] = {
    profile,
    rows,
    jobs,
    due: rows.length,
    overdue: rows.filter((r) => r.is_overdue).length,
    inbox: 0,
    owned: await count(
      "select count(*) n from companies where owner_id=auth.uid()",
    ),
    companies: await count("select count(*) n from companies"),
    deals: jobs.length,
    dataError: false,
  };
  await db.exec("rollback");
}
const records = (
  await db.query(`select c.id,'Company' kind,c.name label,c.ref,u.full_name owner,c.display_stage stage,c.id company_id,concat_ws(' ',c.name,c.ref,c.phone_main,c.domain) terms from company_stages c left join users u on u.id=c.owner_id
 union all select d.id,'Deal',d.name,d.ref,u.full_name,d.stage::text,c.id,concat_ws(' ',d.name,d.ref,c.name) from deals d join companies c on c.id=d.company_id left join users u on d.owner_id=u.id
 union all select p.id,'Contact',concat_ws(' ',p.first_name,p.last_name),c.ref,u.full_name,c.display_stage,c.id,concat_ws(' ',p.first_name,p.last_name,p.email,p.phone,c.name) from contacts p join company_stages c on c.id=p.company_id left join users u on c.owner_id=u.id`)
).rows.map((r) => ({ ...r, stage: r.stage.replaceAll("_", " ") }));
// Extra fictional rows exercise the pool and empty lifecycle views.
await db.exec(`begin;
update companies set city='Nashville',company_type='subcontractor',trades=array['Drywall','Acoustical ceilings'],source='Cold call, MightyCall',campaigns=array['estimating']::campaign[],discovery='{"bidding_mode":"Competitive bids","estimating_setup":"In-house team","bids_per_month":"8 to 10","software":"Bluebeam"}' where ref='EP-0001';
update contacts set title='Owner',phone='+1 615 555 0142' where email='riley@example.com';
insert into contacts(company_id,first_name,last_name,title,email,phone) select id,'Casey','Lane','Office manager','casey@example.com','+1 615 555 0198' from companies where ref='EP-0001';
insert into activities(company_id,type,source,occurred_at,sample_set_ids,subject) select c.id,'samples_sent','import',now()-interval '5 days',array[s.id],'Drywall sample set sent' from companies c cross join lateral (select id from sample_sets where name ilike '%drywall%' limit 1) s where c.ref='EP-0001';
insert into activities(company_id,type,source,occurred_at,subject,body) select id,'call','import',now()-interval '2 days','Call connected','Riley confirmed the scope and asked for the Harbor Point price.' from companies where ref='EP-0001';
insert into comments(company_id,author_id,body) select id,'30000000-0000-4000-8000-000000000003','Confirm the bid deadline with Riley before the next call.' from companies where ref='EP-0001';
insert into companies(name,timezone,city,state,company_type,trades,source,owner_id) values ('Fieldstone Concrete','America/Denver','Denver','CO','subcontractor',array['Concrete'],'Referral',null);
insert into followups(company_id,channel,purpose,due_date) select id,'call','Introduce estimating services',current_date+1 from companies where name='Fieldstone Concrete';
commit;`);
await db.exec(fs.readFileSync("design/qa/stage-5/shift-demo.sql","utf8"));
// Stage 6D: fictional Dialer mode captures for the demo and the training screenshots.
await db.exec(fs.readFileSync("design/qa/stage-6d/dialer-demo.sql","utf8"));
const archive = await db.dumpDataDir("gzip");
const dbFiles = {
  seed: Buffer.from(await archive.arrayBuffer()).toString("base64"),
  // The newest migration names the saved demo database, so a new build never reuses old rules.
  version: fs.readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort().at(-1).replace(/\.sql$/, ""),
};
for (const file of ["pglite.wasm", "pglite.data", "pg_trgm.tar.gz"])
  dbFiles[file] = file.endsWith(".gz")
    ? fs
        .readFileSync("node_modules/@electric-sql/pglite/dist/" + file)
        .toString("base64")
    : gzipSync(
        fs.readFileSync("node_modules/@electric-sql/pglite/dist/" + file),
      ).toString("base64");
await db.close();
const embed = (file, mime) =>
  "data:" + mime + ";base64," + fs.readFileSync(file).toString("base64");
const css = fs
  .readdirSync(".next/static/chunks")
  .filter((f) => f.endsWith(".css"))
  .map((f) => fs.readFileSync(".next/static/chunks/" + f, "utf8"))
  .join("\n")
  .replace(
    /url\(\.\.\/media\/([^)]*)\)/g,
    (_, file) =>
      "url(" + embed(".next/static/media/" + file, "font/woff2") + ")",
  );
const htmlTag = fs
  .readFileSync(".next/server/app/dev/styleguide.html", "utf8")
  .match(/<html\b[^>]*>/)[0];
const logos = Object.fromEntries(
  ["primary", "reverse"].map((k) => [
    k,
    embed("public/brand/estipro-logo-" + k + ".svg", "image/svg+xml"),
  ]),
);
const result = await build({
  configFile: false,
  logLevel: "warn",
  plugins: [
    {
      name: "offline-brand",
      enforce: "pre",
      transform(source, id) {
        if (id.includes("/@electric-sql/pglite/"))
          return source.replace(
            /new URL\("(?:\.\/)?(?:pglite\.wasm|initdb\.wasm|pglite\.data)",import\.meta\.url\)/g,
            'new URL("about:blank")',
          );
        if (id.endsWith("/Brand.tsx"))
          return source.replace(
            /src=\{[^}]+\}/,
            "src={(" + JSON.stringify(logos) + ")[k]}",
          );
      },
    },
  ],
  define: {
    "import.meta.url": "window.location.href",
    "process.env.NODE_ENV": '"production"',
  },
  build: {
    write: false,
    lib: {
      entry: "design/qa/stage-2/preview.tsx",
      name: "StageTwo",
      formats: ["iife"],
    },
  },
});
const code = result[0].output
  .find((o) => o.type === "chunk")
  .code.replaceAll("</script", "<\\/script");
const content =
  "<!doctype html>" +
  htmlTag +
  '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Estipro CRM | Local preview</title><style>' +
  css +
  '.previewBar{background:var(--paper-2);color:var(--ink-2);border-bottom:1px solid var(--rule-strong);padding:4px 14px;display:flex;align-items:center;gap:14px}.previewBar label{display:flex;align-items:center;gap:5px}.previewBar select{height:26px}.crmShell aside{height:calc(100vh - 35px)}.crmShell.layout{min-height:calc(100vh - 35px)}</style></head><body><div id="root"></div><script>window.stageTwo=' +
  JSON.stringify({ people, records, dbFiles }).replaceAll("<", "\\u003c") +
  "</script><script>" +
  code +
  "</script></body></html>";
fs.writeFileSync(path.resolve("Estipro CRM Preview.html"), content);
