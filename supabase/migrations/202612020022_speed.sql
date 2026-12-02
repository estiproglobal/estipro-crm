-- Stage 6D, batch A (QA items 1, 2, 22, 31): reads that the screen makes in parallel, straight
-- from the browser. A company record opens by fetching that one company instead of the whole
-- list, search shows a contact's company, and the overview carries the open job count.

-- One row per company in the shape the Companies list and the record header use.
create function company_list_rows(only_company uuid default null) returns setof jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
 select to_jsonb(row_data) from (
 select c.id, c.ref, c.name, c.website, c.phone_main, c.company_type, c.trades, c.city, c.state, c.timezone, c.calling_window,
  c.lifecycle, c.temperature, c.source, c.campaigns, c.owner_id, c.discovery, c.objections, c.objection_notes, c.created_at,
  c.samples_sent_at, c.last_touch_at, c.display_stage,
  coalesce(u.full_name, 'Pool') as owner,
  f.next_step, f.due, f.due_at, f.late,
  (select count(*) from deals d where d.company_id = c.id and d.deleted_at is null and d.stage in ('plans_received', 'price_sent')) open_deals,
  (select count(*) from deals d where d.company_id = c.id and d.deleted_at is null) jobs,
  case when crm_private.can_edit_company(c.id) then (select coalesce(sum(p.amount), 0) from payments p join deals d on d.id = p.deal_id where d.company_id = c.id and p.verified_at is not null) end paid
 from company_stages c left join users u on u.id = c.owner_id left join lateral (
  select concat_ws(' / ', initcap(channel::text), purpose) next_step, coalesce(due_date, shift_day(due_at)) due, due_at, overdue(due_date, due_at, now()) late
  from followups where company_id = c.id and status = 'open' order by coalesce(due_date, shift_day(due_at)), due_at limit 1
 ) f on true
 where only_company is null or c.id = only_company) row_data
$$;

create or replace function company_base_directory() returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
 select jsonb_build_object(
  'rows', coalesce((select jsonb_agg(r order by r->>'name') from company_list_rows() r), '[]'),
  'views', coalesce((select jsonb_agg(to_jsonb(v) order by name) from saved_views v where entity = 'companies'), '[]'),
  'staff', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', full_name) order by full_name) from users where is_active), '[]'),
  'samples', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name) from sample_sets where is_active), '[]'),
  'choices', coalesce((select jsonb_object_agg(category, items) from (select category, jsonb_agg(name order by name) items from picklist_items where is_active group by category) l), '{}'))
$$;

-- Everything the record and the New prospect panel need except the list itself. Small, so the
-- screen keeps it for the whole visit.
create function company_directory_meta() returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
 select jsonb_build_object(
  'rows', '[]'::jsonb,
  'views', coalesce((select jsonb_agg(to_jsonb(v) order by name) from saved_views v where entity = 'companies'), '[]'),
  'staff', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', full_name) order by full_name) from users where is_active), '[]'),
  'samples', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name) from sample_sets where is_active), '[]'),
  'choices', coalesce((select jsonb_object_agg(category, items) from (select category, jsonb_agg(name order by name) items from picklist_items where is_active group by category) l), '{}'),
  'cadences', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'name', name) order by name) from cadences where is_active), '[]'))
$$;

-- One company: its header row and the whole record in a single call.
create function company_page(company uuid) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
 select jsonb_build_object('row', r, 'detail', company_detail(company)) from company_list_rows(company) r
$$;

-- The overview also counts open jobs, so the server page needs one call instead of seven.
create or replace function company_overview() returns jsonb language sql stable security invoker set search_path = pg_catalog, public as $$
 select jsonb_build_object(
 'companies', (select count(*) from companies where deleted_at is null), 'owned', (select count(*) from companies where owner_id = auth.uid() and deleted_at is null),
 'deals', (select count(*) from deals where deleted_at is null and stage in ('plans_received', 'price_sent')),
 'due', (select count(*) from today_queue where owner_id = auth.uid()), 'overdue', (select count(*) from today_queue where owner_id = auth.uid() and is_overdue),
 'rows', coalesce((select jsonb_agg(to_jsonb(q)) from (select id, name, purpose, channel, is_overdue from today_queue where owner_id = auth.uid() order by is_overdue desc, due_shift limit 5) q), '[]'),
 'inbox', (select count(*) from notifications where user_id = auth.uid() and read_at is null),
 'notices', coalesce((select jsonb_agg(to_jsonb(n)) from (select title, body, link, id from notifications where user_id = auth.uid() and read_at is null order by created_at desc limit 30) n), '[]'))
$$;

-- Search (QA item 31): companies first, every hit names its company, contacts open their company.
drop function workspace_search(text);
create function workspace_search(term text) returns table(id uuid, kind text, label text, ref text, owner text, stage text, company_id uuid, company text)
language sql stable security invoker set search_path = pg_catalog, public as $$
 with q as (select left(lower(trim(term)), 160) t, regexp_replace(term, '[^0-9]', '', 'g') digits), records as (
  select c.id, 'Company' kind, c.name label, c.ref, c.owner_id, c.display_stage stage, c.id company_id, c.name company,
   concat_ws(' ', c.ref, c.name, c.domain, c.website) names, c.phone_main phones
  from company_stages c
  union all select p.id, 'Contact', concat_ws(' ', p.first_name, p.last_name), c.ref, c.owner_id, c.display_stage, c.id, c.name,
   concat_ws(' ', p.first_name, p.last_name, p.email, array_to_string(p.extra_emails, ' '), c.name), concat_ws(' ', p.phone, p.mobile)
  from contacts p join company_stages c on c.id = p.company_id where p.deleted_at is null
  union all select d.id, 'Deal', d.name, d.ref, d.owner_id, d.stage::text, c.id, c.name, concat_ws(' ', d.name, d.ref, c.name), ''
  from deals d join companies c on c.id = d.company_id where d.deleted_at is null and c.deleted_at is null)
 select r.id, r.kind, r.label, r.ref, coalesce(u.full_name, 'Pool'), replace(r.stage, '_', ' '), r.company_id, r.company
 from records r left join users u on u.id = r.owner_id cross join q
 where length(q.t) > 0 and (strpos(lower(r.names), q.t) > 0 or (q.t ~ '^[0-9() +.-]+$' and length(q.digits) >= 3 and strpos(regexp_replace(r.phones, '[^0-9]', '', 'g'), q.digits) > 0))
 order by (lower(r.ref) = q.t) desc, case r.kind when 'Company' then 0 when 'Deal' then 1 else 2 end, r.label, r.id limit 20
$$;

revoke all on function company_list_rows(uuid), company_directory_meta(), company_page(uuid), workspace_search(text) from public, anon;
grant execute on function company_list_rows(uuid), company_directory_meta(), company_page(uuid), workspace_search(text) to authenticated;
