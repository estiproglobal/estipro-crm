-- Removes every record of the test account adrianm@ from the live CRM, so Ali's all-team views show
-- only real work (Ali's OK, 10 Dec, decision 72): EP-0119 "Test" and the 3 Dec re-check companies
-- EP-0123 to EP-0125 ("ZZ Recheck ..."), with their jobs, the fake $625 payment, contacts, timeline
-- and notices. Supersedes scripts/recheck-cleanup.sql, which was never run. Fake data, so it is
-- deleted, not archived: archived jobs and payments would still count in totals.
-- Run once, as the database owner, after a manual backup:
--   psql "<database address>" -v ON_ERROR_STOP=1 -f scripts/test-records-cleanup.sql
-- It stops without changing anything unless it finds exactly these four companies, all owned by adrianm@.
begin;
create temp table rc_companies on commit drop as
  select c.id from companies c join users u on u.id = c.owner_id
  where lower(u.email) = 'adrianm@estiproglobal.com' and c.deleted_at is null
    and ((c.ref = 'EP-0119' and c.name = 'Test')
      or (c.ref in ('EP-0123', 'EP-0124', 'EP-0125') and c.name like 'ZZ Recheck %'));
create temp table rc_deals on commit drop as
  select d.id from deals d where d.company_id in (select id from rc_companies);
create temp table rc_followups on commit drop as
  select f.id from followups f where f.company_id in (select id from rc_companies);
do $$
begin
  if (select count(*) from rc_companies) <> 4 then
    raise exception 'Expected the 4 test companies owned by adrianm@, found %. Nothing was changed.', (select count(*) from rc_companies);
  end if;
  if exists (select from companies c join users u on u.id = c.owner_id
             where lower(u.email) = 'adrianm@estiproglobal.com' and c.deleted_at is null
               and c.id not in (select id from rc_companies)) then
    raise exception 'adrianm@ owns a company that is not one of the four. Nothing was changed.';
  end if;
end $$;
-- Notices point at a record only by link or payload (callback reminders, the payment to check).
delete from notifications n
  where exists (select 1 from rc_companies c where coalesce(n.link, '') like '%' || c.id::text || '%'
                                              or coalesce(n.payload::text, '') like '%' || c.id::text || '%')
     or exists (select 1 from rc_deals d where coalesce(n.link, '') like '%' || d.id::text || '%'
                                          or coalesce(n.payload::text, '') like '%' || d.id::text || '%')
     or exists (select 1 from rc_followups f where coalesce(n.payload::text, '') like '%' || f.id::text || '%');
delete from crm_private.log_receipts where task in (select id from rc_followups);
-- Children first, so every rule and trigger finds what it expects.
delete from payments where deal_id in (select id from rc_deals);
delete from followups where company_id in (select id from rc_companies);
delete from cadence_runs where company_id in (select id from rc_companies);
delete from deal_events where deal_id in (select id from rc_deals);
delete from comments where company_id in (select id from rc_companies);
update email_messages set company_id = null, contact_id = null, deal_id = null, activity_id = null
  where company_id in (select id from rc_companies) or deal_id in (select id from rc_deals);
update call_events set activity_id = null where activity_id in (select id from activities where company_id in (select id from rc_companies));
update inbound_leads set company_id = null, deal_id = null where company_id in (select id from rc_companies);
update import_rows set company_id = null where company_id in (select id from rc_companies);
update dialer_leads set company_id = null where company_id in (select id from rc_companies);
delete from pool_claims where company_id in (select id from rc_companies);
delete from activities where company_id in (select id from rc_companies);
delete from deals where id in (select id from rc_deals);
delete from contacts where company_id in (select id from rc_companies);
delete from companies where id in (select id from rc_companies);
select 'Removed the test companies EP-0119, EP-0123, EP-0124 and EP-0125, their jobs, payment, contacts and notices.' as done;
commit;
