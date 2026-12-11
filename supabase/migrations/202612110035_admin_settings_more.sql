-- Stage 7C part 2 (PLAN-7): the rest of Settings. Templates and call scripts, follow-up timings,
-- a money target for one BDE, the invite check, export, and the last backup line.

-- Templates and follow-up timings are now edited by admins, so changes go to the audit log.
create trigger audit_changes after insert or update or delete on templates for each row execute function crm_private.audit();
create trigger audit_changes after insert or update or delete on cadences for each row execute function crm_private.audit();

-- The nightly backup job writes one row here when it has finished. Nobody reads it directly.
create table backup_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  at timestamptz not null default now()
);
alter table backup_log enable row level security;
revoke all on backup_log from public, anon, authenticated;

-- The call script for a follow-up now also reads the lead stage (decision 89), so Samples sent,
-- Project asked and Awaiting project can have their own script. Order: the job's stage, else
-- Nurture, else the lead stage; then a script for any stage.
create or replace function shift_item(task uuid) returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
 select jsonb_build_object('company',to_jsonb(c),'detail',company_detail(c.id),
 'samples',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from sample_sets where is_active),'[]'),
 'script',(select t.body from templates t where t.channel='call' and t.is_active
   and (t.stage_tag is null or t.stage_tag=coalesce(d.stage::text,case when c.lifecycle='nurture' then 'nurture' else c.lead_stage::text end))
   order by (t.stage_tag is not null) desc,t.name limit 1))
 from followups f join company_stages c on c.id=f.company_id left join deals d on d.id=f.deal_id where f.id=task and f.owner_id=auth.uid() and f.status='open'
 and c.lifecycle not in ('do_not_contact','not_a_fit') and not exists(select from payments p where p.deal_id=f.deal_id and p.verified_at is null)
$$;

create function settings_more() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  month_start date = date_trunc('month', now() at time zone 'Asia/Karachi')::date;
begin
  if not crm_private.is_manager() then raise exception 'Only an admin can do this'; end if;
  return jsonb_build_object(
    'templates', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'channel', t.channel, 'stage_tag', t.stage_tag,
        'subject', t.subject, 'body', t.body, 'is_active', coalesce(t.is_active, true),
        'in_timing', exists (select from cadences c, jsonb_array_elements(c.steps) s where s->>'template_key' = t.name))
      order by (t.channel = 'call') desc, t.name) from templates t where t.owner_id is null), '[]'),
    'cadences', coalesce((select jsonb_agg(jsonb_build_object('key', c.key, 'name', c.name,
        'steps', (select jsonb_agg(jsonb_build_object('offset_days', (s->>'offset_days')::int, 'channel', s->>'channel', 'purpose', s->>'purpose') order by i)
          from jsonb_array_elements(c.steps) with ordinality a(s, i)))
      order by c.name) from cadences c where c.is_active), '[]'),
    'rep_targets', coalesce((select jsonb_object_agg(t.user_id, t.revenue_usd) from targets t
      where t.month = month_start and t.user_id is not null and t.campaign is null), '{}'),
    'last_backup', (select max(at) from backup_log));
end $$;
revoke all on function settings_more() from public, anon;
grant execute on function settings_more() to authenticated;

create function settings_more_action(p jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  kind text = p->>'kind';
  txt text; msg text; chan text; tag text; rid uuid; day date; amount numeric;
  c cadences; idx int; days int; n int;
begin
  if not crm_private.is_manager() then raise exception 'Only an admin can do this'; end if;

  if kind = 'template' then
    -- A message template or a call script. A call script is a template on the call channel;
    -- its stage says when Follow-up mode shows it. Nothing is deleted, only switched off.
    txt = btrim(coalesce(p->>'name', ''));
    msg = btrim(coalesce(p->>'body', ''));
    chan = p->>'channel';
    tag = nullif(p->>'stage_tag', '');
    if msg = '' then raise exception 'Write the text first'; end if;
    if length(msg) > 6000 then raise exception 'Keep the text under 6,000 characters'; end if;
    if msg ~ '[–—]' or coalesce(p->>'subject', '') ~ '[–—]' then
      raise exception 'Take out the long dashes. Use a comma, a colon or a full stop.';
    end if;
    if chan not in ('call', 'email', 'text') then raise exception 'Pick call, email or text'; end if;
    if tag is not null and tag not in ('new_lead', 'samples_sent', 'project_asked', 'awaiting_project', 'nurture', 'plans_received', 'price_sent', 'won') then
      raise exception 'Unknown stage';
    end if;
    if nullif(p->>'id', '') is null then
      if txt = '' then raise exception 'Name is needed'; end if;
      if length(txt) > 80 then raise exception 'Keep the name under 80 characters'; end if;
      if exists (select from templates where lower(name) = lower(txt) and owner_id is null) then raise exception 'A template with that name exists'; end if;
      insert into templates(name, channel, stage_tag, subject, body)
      values (txt, chan::channel, tag, nullif(btrim(coalesce(p->>'subject', '')), ''), msg) returning id into rid;
    else
      -- The name stays: follow-up timings find their template by name.
      update templates set stage_tag = tag, subject = nullif(btrim(coalesce(p->>'subject', '')), ''), body = msg,
        is_active = coalesce((p->>'is_active')::boolean, is_active)
        where id = (p->>'id')::uuid and owner_id is null returning id into rid;
      if rid is null then raise exception 'Template not found'; end if;
    end if;
    return rid;

  elsif kind = 'cadence_step' then
    -- Only the day and the channel of an existing step change (decision 95). Steps stay in order.
    select * into c from cadences where key = p->>'key' for update;
    if not found then raise exception 'Timing not found'; end if;
    idx = (p->>'index')::int;
    n = jsonb_array_length(c.steps);
    if idx is null or idx < 0 or idx >= n then raise exception 'Step not found'; end if;
    if coalesce(p->>'offset_days', '') !~ '^\d{1,3}$' then raise exception 'Type the day as a whole number from 0 to 365'; end if;
    days = (p->>'offset_days')::int;
    if days > 365 then raise exception 'Type the day as a whole number from 0 to 365'; end if;
    if p->>'channel' not in ('call', 'email', 'text') then raise exception 'Pick call, email or text'; end if;
    if idx > 0 and days < (c.steps->(idx - 1)->>'offset_days')::int then raise exception 'This step cannot come before the step above it'; end if;
    if idx < n - 1 and days > (c.steps->(idx + 1)->>'offset_days')::int then raise exception 'This step cannot come after the step below it'; end if;
    update cadences set steps = jsonb_set(jsonb_set(steps, array[idx::text, 'offset_days'], to_jsonb(days)), array[idx::text, 'channel'], to_jsonb(p->>'channel'))
      where id = c.id;
    return c.id;

  elsif kind = 'rep_target' then
    -- This month's money target for one BDE. Empty clears it.
    day = date_trunc('month', (now() at time zone 'Asia/Karachi')::date)::date;
    if not exists (select from users where id = (p->>'user')::uuid) then raise exception 'Person not found'; end if;
    amount = nullif(btrim(coalesce(p->>'amount', '')), '')::numeric;
    if amount < 0 or amount > 9999999 then raise exception 'Type a target between 0 and 9,999,999'; end if;
    delete from targets where month = day and user_id = (p->>'user')::uuid and campaign is null;
    if amount is not null then
      insert into targets(month, user_id, revenue_usd) values (day, (p->>'user')::uuid, amount) returning id into rid;
    end if;
    return coalesce(rid, (p->>'user')::uuid);
  end if;
  raise exception 'Unknown settings action';
end $$;
revoke all on function settings_more_action(jsonb) from public, anon;
grant execute on function settings_more_action(jsonb) to authenticated;

-- Before an invite creates a sign-in, the server asks this as the admin who clicked.
create function invite_check(address text) returns text
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare a text = lower(btrim(coalesce(address, '')));
begin
  if not crm_private.is_manager() then raise exception 'Only an admin can do this'; end if;
  if a !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(a) > 254 then raise exception 'Check the email address'; end if;
  if not allowed_login_email(a) then raise exception 'Only company email addresses can sign in'; end if;
  if exists (select from users where lower(email) = a) then raise exception 'This person already has an account'; end if;
  return a;
end $$;
revoke all on function invite_check(text) from public, anon;
grant execute on function invite_check(text) to authenticated;

-- Export for admins. Every export is written to the audit log with who, what and how many rows.
create function export_rows(what text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare found_rows jsonb;
begin
  if not crm_private.is_manager() then raise exception 'Only an admin can do this'; end if;
  if what = 'companies' then
    select jsonb_agg(to_jsonb(r) order by r.ref) into found_rows from (
      select c.ref, c.name, replace(c.display_stage, '_', ' ') stage, coalesce(u.full_name, 'Pool') owner, c.phone_main phone, c.website,
        c.city, c.state, c.timezone, c.company_type "type", array_to_string(c.trades, ', ') trades, c.source,
        (c.created_at at time zone 'Asia/Karachi')::date added
      from company_stages c left join users u on u.id = c.owner_id) r;
  elsif what = 'contacts' then
    select jsonb_agg(to_jsonb(r) order by r.company, r.last_name) into found_rows from (
      select c.ref company_ref, c.name company, p.first_name, p.last_name, p.title, p.email, p.phone, p.mobile
      from contacts p join companies c on c.id = p.company_id where p.deleted_at is null and c.deleted_at is null) r;
  elsif what = 'jobs' then
    select jsonb_agg(to_jsonb(r) order by r.ref) into found_rows from (
      select d.ref, d.name, c.name company, replace(d.stage::text, '_', ' ') stage, d.campaign, coalesce(u.full_name, 'Pool') owner,
        d.price_amount price, d.amount_paid paid_reported, replace(coalesce(d.payment_status::text, ''), '_', ' ') payment,
        d.bid_due_date bid_due, (d.created_at at time zone 'Asia/Karachi')::date added
      from deals d join companies c on c.id = d.company_id left join users u on u.id = d.owner_id where d.deleted_at is null) r;
  elsif what = 'payments' then
    select jsonb_agg(to_jsonb(r) order by r.paid_on, r.job) into found_rows from (
      select pay.received_at paid_on, pay.amount, pay.method, d.ref job_ref, d.name job, c.name company, coalesce(u.full_name, 'Pool') owner,
        case when pay.verified_at is null then 'no' else 'yes' end checked
      from payments pay join deals d on d.id = pay.deal_id join companies c on c.id = d.company_id left join users u on u.id = d.owner_id) r;
  elsif what = 'followups' then
    select jsonb_agg(to_jsonb(r) order by r.due, r.company) into found_rows from (
      select coalesce(f.due_date, shift_day(f.due_at)) due, c.name company, d.name job, f.channel, f.purpose, coalesce(u.full_name, 'Pool') owner
      from followups f join companies c on c.id = f.company_id left join deals d on d.id = f.deal_id left join users u on u.id = f.owner_id
      where f.status = 'open' and c.deleted_at is null) r;
  else
    raise exception 'Unknown export';
  end if;
  found_rows = coalesce(found_rows, '[]');
  insert into audit_log(actor_id, action, entity, after) values (auth.uid(), 'export', what, jsonb_build_object('rows', jsonb_array_length(found_rows)));
  return found_rows;
end $$;
revoke all on function export_rows(text) from public, anon;
grant execute on function export_rows(text) to authenticated;
