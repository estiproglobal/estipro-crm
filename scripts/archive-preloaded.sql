-- Archives the 118 companies preloaded from the follow-up sheet on 1 Dec (decision 49), so every BDE
-- starts with an empty CRM and adds their own companies (Ali's OK, 10 Dec, decision 71). The sheet had
-- already been dialed. Archived means hidden everywhere (deleted_at set), not erased: the rows, their
-- notes and the import log stay, and the duplicate guard no longer matches them, so a BDE can add the
-- same company fresh. Run once, as the database owner, after a manual backup:
--   psql "<database address>" -v ON_ERROR_STOP=1 -f scripts/archive-preloaded.sql
-- It stops without changing anything unless it finds exactly 118 live imported companies and none
-- of them has a job. Companies the BDEs added themselves are not touched.
begin;
create temp table pre on commit drop as
  select c.id from companies c
  where c.deleted_at is null
    and c.id in (select company_id from import_rows where result = 'created' and company_id is not null);
do $$
begin
  if (select count(*) from pre) <> 118 then
    raise exception 'Expected the 118 preloaded companies, found %. Nothing was changed.', (select count(*) from pre);
  end if;
  if exists (select from deals where company_id in (select id from pre) and deleted_at is null) then
    raise exception 'A preloaded company has a job. Nothing was changed.';
  end if;
end $$;
-- Notices point at a company only by link or payload (callback reminders).
delete from notifications n
  where exists (select 1 from pre c where coalesce(n.link, '') like '%' || c.id::text || '%'
                                     or coalesce(n.payload::text, '') like '%' || c.id::text || '%');
update cadence_runs set status = 'stopped' where company_id in (select id from pre) and status = 'active';
update followups set status = 'cancelled' where company_id in (select id from pre) and status = 'open';
update contacts set deleted_at = now() where company_id in (select id from pre) and deleted_at is null;
update companies set deleted_at = now() where id in (select id from pre);
insert into audit_log(action, entity, after)
  values ('ARCHIVE', 'companies', jsonb_build_object('reason', 'Preloaded sheet companies archived so each BDE starts fresh (decision 71)',
    'count', (select count(*) from pre)));
select (select count(*) from pre) as archived,
  (select count(*) from followups where company_id in (select id from pre) and status = 'open') as open_steps_left;
commit;
