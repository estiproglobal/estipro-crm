-- Stage 6D, PLAN-6D section 0 step 4: remove the fake records from the 1 Dec QA run on the test
-- project (Ali's OK, decision 63). Run once, as the database owner, after a manual backup:
--   psql "<database address>" -v ON_ERROR_STOP=1 -f scripts/qa-cleanup.sql
-- It stops without changing anything unless it finds exactly the three QA companies, all owned by
-- the test account. EP-0119 "Test" is Ali's and is not touched.
begin;
create temp table qa_companies on commit drop as
  select c.id from companies c join users u on u.id = c.owner_id
  where c.ref in ('EP-0120', 'EP-0121', 'EP-0122') and lower(u.email) = 'adrianm@estiproglobal.com'
    and c.name like 'ZZ Test %';
create temp table qa_deals on commit drop as
  select d.id from deals d where d.company_id in (select id from qa_companies);
do $$
begin
  if (select count(*) from qa_companies) <> 3 then
    raise exception 'Expected the 3 QA companies owned by adrianm@, found %. Nothing was changed.', (select count(*) from qa_companies);
  end if;
end $$;
-- Children first, so every rule and trigger finds what it expects.
delete from payments where deal_id in (select id from qa_deals);
delete from followups where company_id in (select id from qa_companies);
delete from cadence_runs where company_id in (select id from qa_companies);
delete from deal_events where deal_id in (select id from qa_deals);
delete from comments where company_id in (select id from qa_companies);
update email_messages set company_id = null, contact_id = null, deal_id = null, activity_id = null
  where company_id in (select id from qa_companies) or deal_id in (select id from qa_deals);
update call_events set activity_id = null where activity_id in (select id from activities where company_id in (select id from qa_companies));
update inbound_leads set company_id = null, deal_id = null where company_id in (select id from qa_companies);
update import_rows set company_id = null where company_id in (select id from qa_companies);
delete from pool_claims where company_id in (select id from qa_companies);
delete from activities where company_id in (select id from qa_companies);
delete from deals where id in (select id from qa_deals);
delete from contacts where company_id in (select id from qa_companies);
delete from companies where id in (select id from qa_companies);
delete from saved_views v using users u where u.id = v.user_id and v.name = 'QA all columns' and lower(u.email) = 'adrianm@estiproglobal.com';
select 'Removed the QA companies EP-0120, EP-0121 and EP-0122, their jobs, payments and contacts, and the saved view.' as done;
commit;
