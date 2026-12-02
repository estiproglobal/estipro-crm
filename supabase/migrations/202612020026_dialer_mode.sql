-- Stage 6D: Dialer mode (decisions 52 to 55, 63; PRODUCT-SPEC section 4; DATA-MODEL dialer_leads).
-- Quick captures from predictive-dialer calls, before a company exists. A capture needs a phone or
-- an email; everything else can wait. It becomes a company through the normal New prospect path.

create type dialer_lead_status as enum ('open', 'converted', 'dropped');

create table dialer_leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  owner_id uuid not null default auth.uid() references users(id),
  contact_name text check (length(contact_name) <= 120),
  company_name text check (length(company_name) <= 160),
  phone text check (length(phone) <= 40),
  -- Digits for matching: the last ten, so "+1 (602) 555-0147" and "602.555.0147" match.
  phone_digits text generated always as (nullif(right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 10), '')) stored,
  email text check (length(email) <= 254),
  note text check (length(note) <= 200),
  captured_at timestamptz not null default now(),
  status dialer_lead_status not null default 'open',
  company_id uuid references companies(id),
  converted_at timestamptz,
  dropped_at timestamptz,
  drop_reason text check (length(drop_reason) <= 300),
  constraint dialer_phone_or_email check (coalesce(phone_digits, '') <> '' or coalesce(email, '') <> ''),
  constraint dialer_drop_reason check (status <> 'dropped' or nullif(trim(drop_reason), '') is not null),
  constraint dialer_converted_company check (status <> 'converted' or company_id is not null)
);
create index dialer_leads_owner on dialer_leads(owner_id, status, captured_at desc);
create index dialer_leads_phone on dialer_leads(phone_digits) where phone_digits is not null;
create index dialer_leads_email on dialer_leads(lower(email)) where email is not null;

-- Tidy what was typed: trimmed, empty means none, email in lower case.
create function crm_private.dialer_tidy() returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  new.contact_name = nullif(trim(new.contact_name), '');
  new.company_name = nullif(trim(new.company_name), '');
  new.phone = nullif(trim(new.phone), '');
  new.email = nullif(lower(trim(new.email)), '');
  new.note = nullif(trim(new.note), '');
  if tg_op = 'UPDATE' then new.updated_at = now(); end if;
  return new;
end $$;
create trigger dialer_tidy before insert or update on dialer_leads for each row execute function crm_private.dialer_tidy();
revoke all on function crm_private.dialer_tidy() from public, anon, authenticated;

-- Row security: a BDE inserts, reads and updates only their own; managers and admin read and
-- update all; only admin deletes.
alter table dialer_leads enable row level security;
revoke all on dialer_leads from public, anon, authenticated;
grant select, insert, delete on dialer_leads to authenticated;
grant update(contact_name, company_name, phone, email, note, status, company_id, converted_at, dropped_at, drop_reason) on dialer_leads to authenticated;
create policy dialer_leads_select on dialer_leads for select to authenticated
  using (crm_private.my_role() is not null and (crm_private.is_manager() or owner_id = auth.uid()));
create policy dialer_leads_insert on dialer_leads for insert to authenticated
  with check (crm_private.my_role() is not null and owner_id = auth.uid());
create policy dialer_leads_update on dialer_leads for update to authenticated
  using (crm_private.my_role() is not null and (crm_private.is_manager() or owner_id = auth.uid()))
  with check (crm_private.my_role() is not null and (crm_private.is_manager() or owner_id = auth.uid()));
create policy dialer_leads_delete on dialer_leads for delete to authenticated
  using (crm_private.my_role() = 'admin');

-- The reminder age (decision 54).
update settings set values_json = values_json || '{"dialer_reminder_days": 2}'::jsonb
  where not (values_json ? 'dialer_reminder_days');

create function crm_private.dialer_days() returns int language sql stable security definer set search_path = pg_catalog, public as $$
  select coalesce((select (values_json->>'dialer_reminder_days')::int from settings), 2)
$$;
grant execute on function crm_private.dialer_days() to authenticated;

-- 1. Capture, edit, drop, reopen, undo --------------------------------------------------------
create function dialer_capture(p jsonb) returns jsonb
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare row_data dialer_leads;
begin
  if crm_private.my_role() is null then raise exception 'Sign in again'; end if;
  if coalesce(nullif(regexp_replace(coalesce(p->>'phone', ''), '[^0-9]', '', 'g'), ''), nullif(trim(p->>'email'), '')) is null then
    raise exception 'Type a phone number or an email';
  end if;
  if nullif(trim(p->>'email'), '') is not null and trim(p->>'email') !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then
    raise exception 'Check the email address';
  end if;
  if length(coalesce(p->>'note', '')) > 200 then raise exception 'Keep the note to 200 characters'; end if;
  insert into dialer_leads(contact_name, company_name, phone, email, note)
  values (p->>'name', p->>'company', p->>'phone', p->>'email', p->>'note') returning * into row_data;
  return to_jsonb(row_data);
end $$;

create function dialer_update(p jsonb) returns void
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare lead uuid = (p->>'id')::uuid; action text = coalesce(p->>'action', 'edit');
begin
  if crm_private.my_role() is null then raise exception 'Sign in again'; end if;
  if action = 'edit' then
    if coalesce(nullif(regexp_replace(coalesce(p->>'phone', ''), '[^0-9]', '', 'g'), ''), nullif(trim(p->>'email'), '')) is null then
      raise exception 'Type a phone number or an email';
    end if;
    update dialer_leads set contact_name = p->>'name', company_name = p->>'company', phone = p->>'phone', email = p->>'email', note = p->>'note'
    where id = lead and status = 'open';
  elsif action = 'drop' then
    if nullif(trim(p->>'reason'), '') is null then raise exception 'Pick a reason'; end if;
    if p->>'reason' = 'Other' and nullif(trim(p->>'note'), '') is null then raise exception 'Say why in the note'; end if;
    update dialer_leads set status = 'dropped', dropped_at = now(),
      drop_reason = case when p->>'reason' = 'Other' then 'Other: ' || trim(p->>'note') else trim(p->>'reason') end,
      company_id = case when p->>'reason' = 'Already in the CRM' then nullif(p->>'company_id', '')::uuid end
    where id = lead and status = 'open';
  elsif action = 'reopen' then
    update dialer_leads set status = 'open', dropped_at = null, drop_reason = null, company_id = null
    where id = lead and status = 'dropped';
  else raise exception 'Unknown dialer action'; end if;
  if not found then raise exception 'This capture changed. Refresh the list.'; end if;
end $$;

-- Undo right after a capture (8 seconds on screen; a minute here for slow connections).
create function dialer_undo(lead uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  delete from dialer_leads where id = lead and owner_id = auth.uid() and status = 'open' and created_at > now() - interval '1 minute';
  if not found then raise exception 'This capture can no longer be undone. Drop it instead.'; end if;
end $$;

-- 2. The list ------------------------------------------------------------------------------------
create function dialer_list(everyone boolean default false) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
 select jsonb_build_object(
  'days', crm_private.dialer_days(),
  'shift', shift_day(now()),
  'rows', coalesce((select jsonb_agg(to_jsonb(r) order by r.captured_at desc) from (
    select d.id, d.owner_id, u.full_name owner, d.contact_name, d.company_name, d.phone, d.phone_digits, d.email, d.note,
      d.captured_at, shift_day(d.captured_at) shift, d.status, d.company_id, c.ref company_ref, c.name converted_name,
      d.converted_at, d.dropped_at, d.drop_reason
    from dialer_leads d left join users u on u.id = d.owner_id left join companies c on c.id = d.company_id
    where (everyone and crm_private.is_manager()) or d.owner_id = auth.uid()
    order by d.captured_at desc limit 500) r), '[]'))
$$;

-- 3. Match warnings while typing (never blocks a capture) -----------------------------------------
-- Companies already in the CRM (same rules as New prospect), and other open captures with the same
-- phone or email: only who captured it and when, never the details.
create function dialer_matches(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare digits text = nullif(right(regexp_replace(coalesce(p->>'phone', ''), '[^0-9]', '', 'g'), 10), '');
 mail text = nullif(lower(trim(p->>'email')), ''); lead uuid = nullif(p->>'id', '')::uuid;
begin
  if crm_private.my_role() is null then return '{}'::jsonb; end if;
  return jsonb_build_object(
    'crm', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'ref', c.ref, 'owner', m.owner,
        'mine', m.owner_id = auth.uid(), 'reason', m.reason, 'due', s.due) order by m.blocking desc, m.name)
      from prospect_matches(jsonb_build_object('name', p->>'company', 'email', mail, 'phone', case when length(coalesce(digits, '')) >= 7 then p->>'phone' end)) m
      join companies c on c.id = m.id left join lateral crm_private.open_step(m.id, null, true) s on true
      where m.blocking), '[]'),
    'captures', coalesce((select jsonb_agg(jsonb_build_object('who', u.full_name, 'mine', d.owner_id = auth.uid(), 'at', d.captured_at) order by d.captured_at desc)
      from dialer_leads d join users u on u.id = d.owner_id
      where d.status = 'open' and d.id is distinct from lead
        and ((digits is not null and length(digits) >= 7 and d.phone_digits = digits) or (mail is not null and lower(d.email) = mail))), '[]'));
end $$;

-- 4. Create prospect from a capture ---------------------------------------------------------------
-- The normal New prospect rules apply (company_change 'create'). The company then records when the
-- first contact happened and where it came from, and its timeline starts with the capture.
create function dialer_convert(lead uuid, p jsonb) returns uuid
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare d dialer_leads; cid uuid;
begin
  if crm_private.my_role() is null then raise exception 'Sign in again'; end if;
  select * into d from dialer_leads where id = lead for update;
  if not found then raise exception 'This capture is not available'; end if;
  if d.status <> 'open' then raise exception 'This capture was already sorted. Refresh the list.'; end if;
  cid = company_change('create', p || jsonb_build_object('source', coalesce(nullif(p->>'source', ''), 'Cold call, predictive dialer')));
  perform crm_private.dialer_stamp(cid, d.id);
  update dialer_leads set status = 'converted', company_id = cid, converted_at = now() where id = lead;
  return cid;
end $$;

create function crm_private.dialer_stamp(cid uuid, lead uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare d dialer_leads;
begin
  select * into strict d from dialer_leads where id = lead;
  if not crm_private.can_edit_company(cid) or not (d.owner_id = auth.uid() or crm_private.is_manager()) then
    raise exception 'This record is read-only';
  end if;
  update companies set first_contacted_at = least(coalesce(first_contacted_at, d.captured_at), d.captured_at) where id = cid;
  insert into activities(company_id, user_id, type, source, direction, subject, body, occurred_at, meta)
  values (cid, d.owner_id, 'system', 'system', 'internal',
    'Captured in Dialer mode, ' || to_char(d.captured_at at time zone 'Asia/Karachi', 'Dy FMDD Mon, FMHH12:MI AM') || ' PKT',
    d.note, d.captured_at, jsonb_build_object('dialer_lead', d.id));
end $$;
revoke all on function crm_private.dialer_stamp(uuid, uuid) from public, anon;
grant execute on function crm_private.dialer_stamp(uuid, uuid) to authenticated;

-- 5. Today's rail and the sidebar count (decision 54) ----------------------------------------------
create function crm_private.dialer_tally() returns jsonb
language sql stable security definer set search_path = pg_catalog, public as $$
 select jsonb_build_object('open', count(*), 'old', count(*) filter (where shift_day(now()) - shift_day(captured_at) >= crm_private.dialer_days()),
   'oldest', min(captured_at), 'days', crm_private.dialer_days(),
   'items', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', coalesce(x.contact_name, x.phone, x.email), 'company', x.company_name,
       'note', x.note, 'captured_at', x.captured_at) order by x.captured_at)
     from (select * from dialer_leads where owner_id = auth.uid() and status = 'open' order by captured_at limit 3) x), '[]'))
 from dialer_leads where owner_id = auth.uid() and status = 'open'
$$;
revoke all on function crm_private.dialer_tally() from public, anon;
grant execute on function crm_private.dialer_tally() to authenticated;

alter function today_dashboard() rename to today_counted_dashboard;
create function today_dashboard() returns jsonb language sql stable security definer set search_path = pg_catalog, public as $$
 select today_counted_dashboard() || jsonb_build_object('dialer', crm_private.dialer_tally())
$$;
revoke all on function today_counted_dashboard(), today_dashboard() from public, anon;
grant execute on function today_dashboard() to authenticated;

alter function company_overview() rename to company_base_overview;
create function company_overview() returns jsonb language sql stable security invoker set search_path = pg_catalog, public as $$
 select company_base_overview() || jsonb_build_object('dialer', (select jsonb_build_object('open', t->'open', 'old', t->'old') from crm_private.dialer_tally() t))
$$;
revoke all on function company_base_overview(), company_overview() from public, anon;
grant execute on function company_base_overview(), company_overview() to authenticated;

-- 6. Search finds captures by name, company, phone digits and email -------------------------------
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
  from deals d join companies c on c.id = d.company_id where d.deleted_at is null and c.deleted_at is null
  union all select l.id, 'Dialer lead', coalesce(l.contact_name, l.phone, l.email), '', l.owner_id, l.status::text, l.company_id, l.company_name,
   concat_ws(' ', l.contact_name, l.company_name, l.email), l.phone
  from dialer_leads l)
 select r.id, r.kind, r.label, r.ref, coalesce(u.full_name, 'Pool'), replace(r.stage, '_', ' '), r.company_id, r.company
 from records r left join users u on u.id = r.owner_id cross join q
 where length(q.t) > 0 and (strpos(lower(r.names), q.t) > 0 or (q.t ~ '^[0-9() +.-]+$' and length(q.digits) >= 3 and strpos(regexp_replace(coalesce(r.phones, ''), '[^0-9]', '', 'g'), q.digits) > 0))
 order by (lower(r.ref) = q.t) desc, case r.kind when 'Company' then 0 when 'Deal' then 1 when 'Contact' then 2 else 3 end, r.label, r.id limit 20
$$;

revoke all on function dialer_capture(jsonb), dialer_update(jsonb), dialer_undo(uuid), dialer_list(boolean), dialer_matches(jsonb),
  dialer_convert(uuid, jsonb), workspace_search(text) from public, anon;
grant execute on function dialer_capture(jsonb), dialer_update(jsonb), dialer_undo(uuid), dialer_list(boolean), dialer_matches(jsonb),
  dialer_convert(uuid, jsonb), workspace_search(text) to authenticated;

-- 7. Live updates reach the Dialer mode list and the sidebar count. -----------------------------
do $$ begin
 if exists (select from pg_publication where pubname = 'supabase_realtime' and not puballtables)
   and not exists (select from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'dialer_leads') then
   alter publication supabase_realtime add table public.dialer_leads;
 end if;
end $$;
