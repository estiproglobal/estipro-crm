-- Stage 6D, batch D: screen fixes that need the database (QA items 17, 34, 38, 43, 44; decision 60).

-- 1. The timeline says when a company moved to Nurture, Not a fit or Do not contact, and why, and
--    when a preview was delivered (QA item 17). --------------------------------------------------
create function crm_private.lifecycle_entry() returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if new.lifecycle is not distinct from old.lifecycle or new.lifecycle not in ('nurture', 'not_a_fit', 'do_not_contact') then return null; end if;
  insert into activities(company_id, type, source, direction, subject, body, meta)
  values (new.id, 'stage_change', 'system', 'internal',
    case new.lifecycle when 'nurture' then 'Moved to Nurture' when 'not_a_fit' then 'Closed as not a fit' else 'Marked do not contact' end,
    case when new.lifecycle = 'nurture' then new.nurture_reason else new.not_a_fit_reason end,
    jsonb_build_object('scope', 'lifecycle', 'from_stage', old.lifecycle, 'to_stage', new.lifecycle));
  return null;
end $$;
create trigger lifecycle_entry after update of lifecycle on companies for each row execute function crm_private.lifecycle_entry();

create function crm_private.delivered_entry() returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if old.delivered_at is null and new.delivered_at is not null then
    insert into activities(company_id, deal_id, type, source, direction, subject, occurred_at, meta)
    values (new.company_id, new.id, 'stage_change', 'system', 'internal', 'Delivered', least(now(), new.delivered_at),
      jsonb_build_object('from_stage', 'won', 'to_stage', 'delivered'));
  end if;
  return null;
end $$;
create trigger delivered_entry after update of delivered_at on deals for each row execute function crm_private.delivered_entry();
revoke all on function crm_private.lifecycle_entry(), crm_private.delivered_entry() from public, anon, authenticated;

-- 2. Saved views can be renamed and deleted by the person who saved them (QA item 34). ------------
create function saved_view_change(action text, view_id uuid, view_name text default null) returns void
language plpgsql security invoker set search_path = pg_catalog, public as $$
begin
  if crm_private.my_role() is null then raise exception 'Sign in required'; end if;
  if action = 'rename' then
    if nullif(trim(view_name), '') is null then raise exception 'Name this view'; end if;
    update saved_views set name = trim(view_name) where id = view_id and user_id = auth.uid();
  elsif action = 'delete' then
    delete from saved_views where id = view_id and user_id = auth.uid();
  else raise exception 'Unknown view action'; end if;
  if not found then raise exception 'Only the person who saved a view can change it'; end if;
end $$;
revoke all on function saved_view_change(text, uuid, text) from public, anon;
grant execute on function saved_view_change(text, uuid, text) to authenticated;

-- 3. Only an admin changes a calling name, the name clients see (decision 60). ---------------------
create or replace function personal_settings(calling text, appearance text, spacing text) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
 if crm_private.my_role() is null then raise exception 'Sign in required'; end if;
 if calling is not null and length(trim(calling)) not between 1 and 80 then raise exception 'Enter a calling name'; end if;
 if calling is not null and trim(calling) is distinct from (select calling_name from users where id = auth.uid())
   and crm_private.my_role() <> 'admin' then
   raise exception 'Only an admin can change a calling name';
 end if;
 if appearance is not null and appearance not in ('night', 'paper') then raise exception 'Unknown theme'; end if;
 if spacing is not null and spacing not in ('compact', 'comfortable') then raise exception 'Unknown density'; end if;
 update users set calling_name = coalesce(trim(calling), calling_name), theme = coalesce(appearance, theme), density = coalesce(spacing, density)
 where id = auth.uid() and is_active;
end $$;

-- 4. A duplicate company names the record it matches (QA item 38). --------------------------------
create or replace function crm_private.refresh_identity(company uuid) returns void language plpgsql security definer set search_path = pg_catalog, public as $$
declare other record;
begin
 perform 1 from companies where id = company for update;
 delete from crm_private.company_identity where company_id = company;
 insert into crm_private.company_identity(company_id, kind, value)
 select distinct company, k, v from crm_private.identity_keys(company) where nullif(v, '') is not null;
exception when unique_violation then
 select c.name, c.ref into other from crm_private.company_identity i join companies c on c.id = i.company_id
 where i.company_id <> company and (i.kind, i.value) in (select k, v from crm_private.identity_keys(company)) limit 1;
 raise exception 'This matches % (%), already in the CRM. Open that record instead.', coalesce(other.name, 'a company'), coalesce(other.ref, 'see search');
end $$;
create function crm_private.identity_keys(company uuid) returns table(k text, v text)
language sql stable security definer set search_path = pg_catalog, public as $$
 with c as (select * from companies where id = company and deleted_at is null),
 p as (select p.* from contacts p join c on c.id = p.company_id where p.deleted_at is null),
 emails as (select lower(trim(unnest(array_prepend(email, extra_emails)))) v from p)
 select 'name', name_normalized from c union select 'email', v from emails
 union select 'phone', crm_private.phone_key(phone_main) from c
 union select 'phone', crm_private.phone_key(unnest(array[phone, mobile])) from p
 union select 'domain', coalesce(crm_private.work_domain(website), crm_private.work_domain(domain),
   (select crm_private.work_domain(email) from p where crm_private.work_domain(email) is not null order by created_at, id limit 1)) from c
$$;
revoke all on function crm_private.identity_keys(uuid), crm_private.refresh_identity(uuid) from public, anon, authenticated;

-- 5. The ladder's New lead date is the first contact, not the import day (QA item 44). -------------
create or replace function company_stage_detail(company uuid) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object('stage', jsonb_build_object(
  'lead_stage', c.lead_stage, 'lead_stage_at', c.lead_stage_at, 'lifecycle', c.lifecycle,
  'awaiting_job', c.awaiting_job, 'awaiting_expected_date', c.awaiting_expected_date,
  'reached', jsonb_build_object(
    'new_lead', least(c.first_contacted_at, c.samples_sent_at, c.created_at),
    'samples_sent', c.samples_sent_at,
    'project_asked', (select max(occurred_at) from activities a where a.company_id = c.id and a.type = 'stage_change' and a.meta->>'scope' = 'lead' and a.meta->>'to_stage' = 'project_asked'),
    'awaiting_project', (select max(occurred_at) from activities a where a.company_id = c.id and a.type = 'stage_change' and a.meta->>'scope' = 'lead' and a.meta->>'to_stage' = 'awaiting_project')),
  'jobs', coalesce((select jsonb_agg(to_jsonb(j) order by j.plans_received_at desc) from (
    select d.id, d.ref, d.name, d.stage, d.campaign, d.price_amount, d.expected_value, d.bid_due_date, d.no_bid_date,
      d.decision_due_date, d.delivery_date, d.payment_terms, d.payment_status, d.won_amount, d.amount_paid,
      d.delivered_at, d.won_at, d.lost_at, d.lost_reason, d.plans_received_at, d.price_sent_at, d.priced_by,
      d.package_confirmed, d.project_city, d.project_state, d.scope_notes, d.drawings_link, d.design_qualifiers
    from deals d where d.company_id = c.id and d.deleted_at is null) j), '[]')))
from companies c where c.id = company
$$;
