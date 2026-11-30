-- Stage 6B, part 1: lead stages on the company (decision 31), Delivered on won deals
-- (decision 33), softer price checks (decision 34) and the new cadences (decision 35).

-- 1. Lead stage columns -------------------------------------------------------------
create type lead_stage as enum ('new_lead', 'samples_sent', 'project_asked', 'awaiting_project');

alter table companies
  add column lead_stage lead_stage not null default 'new_lead',
  add column lead_stage_at timestamptz not null default now(),
  add column awaiting_job text,
  add column awaiting_expected_date date;

-- Existing records: clients wait for their next job, anyone who had samples is at Samples sent.
update companies set
  lead_stage = case
    when lifecycle = 'client' then 'project_asked'::lead_stage
    when lifecycle in ('samples_sent', 'nurture') or samples_sent_at is not null then 'samples_sent'::lead_stage
    else 'new_lead'::lead_stage end,
  lead_stage_at = coalesce(samples_sent_at, created_at);

alter table companies add constraint awaiting_details check (
  lead_stage <> 'awaiting_project'
  or (nullif(trim(awaiting_job), '') is not null and awaiting_expected_date is not null));

alter table deals add column delivered_at timestamptz;

grant insert(lead_stage, awaiting_job, awaiting_expected_date) on companies to authenticated;
grant update(lead_stage, awaiting_job, awaiting_expected_date) on companies to authenticated;
grant update(delivered_at) on deals to authenticated;

-- 2. Keep the lead stage consistent ----------------------------------------------------
-- New rows: a client starts at Project asked, a company with samples at Samples sent.
-- Changes: stamp the time, clear the awaiting details when leaving Awaiting project.
create function crm_private.lead_stage_stamp() returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if tg_op = 'INSERT' and new.lead_stage = 'new_lead' then
    new.lead_stage = case
      when new.lifecycle = 'client' then 'project_asked'::lead_stage
      when new.lifecycle in ('samples_sent', 'nurture') or new.samples_sent_at is not null then 'samples_sent'::lead_stage
      else 'new_lead'::lead_stage end;
  end if;
  if tg_op = 'INSERT' or new.lead_stage is distinct from old.lead_stage then
    new.lead_stage_at = now();
    if new.lead_stage <> 'awaiting_project' then
      new.awaiting_job = null;
      new.awaiting_expected_date = null;
    end if;
  end if;
  return new;
end $$;
create trigger lead_stage_stamp before insert or update of lead_stage on companies
  for each row execute function crm_private.lead_stage_stamp();

-- Samples logged on a new lead move it to Samples sent. Later stages are never moved back.
create function crm_private.lead_stage_samples() returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if new.type = 'samples_sent' then
    update companies set lead_stage = 'samples_sent' where id = new.company_id and lead_stage = 'new_lead';
  end if;
  return null;
end $$;
create trigger lead_stage_samples after insert on activities
  for each row execute function crm_private.lead_stage_samples();

-- Every lead stage change is written to the timeline and starts its cadence. The cadence
-- keeps the date already chosen for the open follow-up (the BDE picked it while logging).
create function crm_private.lead_stage_changes() returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare kind text; anchor timestamptz = now();
begin
  if tg_op = 'UPDATE' and new.lead_stage is not distinct from old.lead_stage then return null; end if;
  if tg_op = 'UPDATE' then
    insert into activities(company_id, type, source, direction, meta)
    values (new.id, 'stage_change', 'system', 'internal',
      jsonb_build_object('scope', 'lead', 'from_stage', old.lead_stage, 'to_stage', new.lead_stage,
        'awaiting_job', new.awaiting_job, 'awaiting_expected_date', new.awaiting_expected_date));
  end if;
  if exists (select from deals d where d.company_id = new.id and crm_private.needs_deal_step(d)) then return null; end if;
  kind = case new.lead_stage when 'new_lead' then 'new' when 'project_asked' then 'asked' when 'awaiting_project' then 'awaiting' end;
  if new.lead_stage = 'awaiting_project' then
    anchor = (new.awaiting_expected_date + time '12:00') at time zone new.timezone;
  end if;
  if kind is not null then perform crm_private.begin_cadence(new.id, null, kind, anchor, false); end if;
  return null;
end $$;
create trigger lead_stage_changes after insert or update of lead_stage on companies
  for each row execute function crm_private.lead_stage_changes();

-- When the last open job closes, the company waits for its next job again.
-- Named to run before z_cadence, which then starts the Lost recycle or Next plans cadence.
create function crm_private.lead_stage_after_job() returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if crm_private.needs_deal_step(old) and not crm_private.needs_deal_step(new)
    and not exists (select from deals d where d.company_id = new.company_id and d.id <> new.id and crm_private.needs_deal_step(d)) then
    update companies set lead_stage = 'project_asked' where id = new.company_id and lead_stage <> 'project_asked';
  end if;
  return null;
end $$;
create trigger lead_stage_after_job after update of stage, payment_status on deals
  for each row execute function crm_private.lead_stage_after_job();

-- 3. Actions the app calls ---------------------------------------------------------------
create function move_lead_stage(company uuid, target lead_stage, job text default null, expected date default null)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if crm_private.my_role() is null or not crm_private.can_edit_company(company) then raise exception 'This record is read-only'; end if;
  if exists (select from deals d where d.company_id = company and crm_private.needs_deal_step(d)) then
    raise exception 'This company has an open job. Move the job instead.';
  end if;
  if target = 'awaiting_project' and (nullif(trim(job), '') is null or expected is null) then
    raise exception 'Say which job they will send and when';
  end if;
  update companies set lead_stage = target,
    awaiting_job = case when target = 'awaiting_project' then trim(job) end,
    awaiting_expected_date = case when target = 'awaiting_project' then expected end
  where id = company and deleted_at is null and lifecycle not in ('not_a_fit', 'do_not_contact');
  if not found then raise exception 'This company is closed'; end if;
end $$;

-- Log, schedule and move the lead stage in one action (the composer's stage row).
create function submit_work_and_move(mode text, p jsonb) returns uuid
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare act uuid;
begin
  act = submit_work(mode, p);
  if nullif(p->>'lead_stage', '') is not null then
    perform move_lead_stage((p->>'company')::uuid, (p->>'lead_stage')::lead_stage,
      p->>'awaiting_job', nullif(p->>'awaiting_expected_date', '')::date);
  end if;
  return act;
end $$;

-- Mark the preview or file delivered. Payment chase starts from here for pay after preview.
create function mark_delivered(deal uuid, day date default null) returns void
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare zone text;
begin
  select c.timezone into zone from deals d join companies c on c.id = d.company_id
    where d.id = deal and d.stage = 'won' and d.deleted_at is null;
  if not found then raise exception 'Only a won job can be delivered'; end if;
  update deals set delivered_at = case when day is null then now() else (day + time '12:00') at time zone zone end
    where id = deal and delivered_at is null;
  if not found then raise exception 'This job is already marked delivered'; end if;
end $$;

revoke all on function move_lead_stage(uuid, lead_stage, text, date), submit_work_and_move(text, jsonb), mark_delivered(uuid, date) from public, anon;
grant execute on function move_lead_stage(uuid, lead_stage, text, date), submit_work_and_move(text, jsonb), mark_delivered(uuid, date) to authenticated;
revoke all on function crm_private.lead_stage_stamp(), crm_private.lead_stage_samples(), crm_private.lead_stage_changes(), crm_private.lead_stage_after_job() from public, anon, authenticated;

-- 4. Cadences ------------------------------------------------------------------------------
insert into cadences(key, name, trigger, steps) values
('new', 'New lead', 'new_lead', '[{"offset_days":1,"channel":"call","purpose":"Send samples or set the real next step"}]'),
('asked', 'Project asked', 'project_asked', '[{"offset_days":7,"channel":"call","purpose":"Ask what they are bidding next"},{"offset_days":14,"channel":"email","purpose":"Ask for the next set of plans","template_key":"Nurture (monthly)"}]'),
('awaiting', 'Awaiting project', 'awaiting_project', '[{"offset_days":1,"channel":"call","purpose":"Ask if the plans are out"},{"offset_days":3,"channel":"call","purpose":"Ask for the plans"},{"offset_days":5,"channel":"email","purpose":"Ask for the plans"},{"offset_days":8,"channel":"call","purpose":"Ask for the plans"},{"offset_days":10,"channel":"call","purpose":"Ask for the plans"},{"offset_days":12,"channel":"call","purpose":"Still coming, or back to Project asked?"}]'),
('delivery', 'Delivery check', 'won_pay_after_preview', '[{"offset_days":0,"channel":"call","purpose":"Confirm the preview went out, then mark it delivered"},{"offset_days":2,"channel":"call","purpose":"Check the preview arrived"}]');

-- Project asked repeats every week, call and email alternating, like Nurture does monthly.
create or replace function crm_private.cadence_step(run_id uuid, idx int) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare r record; entries jsonb; step jsonb; offset_n int; start_day date;
begin
 select cr.*, c.key, c.name, c.steps, co.timezone, d.bid_due_date into r from cadence_runs cr join cadences c on c.id = cr.cadence_id join companies co on co.id = cr.company_id left join deals d on d.id = cr.deal_id where cr.id = run_id;
 if not found or idx < 0 then return null; end if;
 start_day = (r.started_at at time zone r.timezone)::date;
 select jsonb_agg(s || jsonb_build_object('date', target_day) order by target_day, i) into entries from (
 select s, i, next_weekday(start_day + (s->>'offset_days')::int) as target_day from jsonb_array_elements(r.steps) with ordinality a(s, i)
 union all select jsonb_build_object('channel', 'call', 'purpose', 'Check the decision before the bid', 'bid_eve', true), 99, crm_private.bid_eve(r.bid_due_date) where r.key = 'price' and crm_private.bid_eve(r.bid_due_date) >= start_day
 ) ordered;
 step = entries->idx;
 if step is null and r.key in ('nurture', 'next', 'asked') then
  offset_n = case when r.key = 'nurture' then (idx + 1) * 30 when r.key = 'asked' then (idx + 1) * 7 else 7 + 14 * idx end;
  step = (case when r.key in ('nurture', 'asked') then r.steps->(idx % 2) else r.steps->1 end) || jsonb_build_object('date', next_weekday(start_day + offset_n), 'offset_days', offset_n);
 end if;
 return step;
end $$;

-- Won with pay after preview starts the Delivery check; Payment chase starts at Delivered.
create or replace function crm_private.cadence_event() returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare kind text; anchor timestamptz = now();
begin
 if tg_table_name = 'activities' then
  if new.type = 'samples_sent' and not exists(select from deals d where d.company_id = new.company_id and crm_private.needs_deal_step(d)) then
   perform crm_private.begin_cadence(new.company_id, null, 'samples', new.occurred_at);
  end if;
 elsif tg_table_name = 'companies' then
  if new.lifecycle = 'nurture' and old.lifecycle <> new.lifecycle and not exists(select from deals d where d.company_id = new.id and crm_private.needs_deal_step(d)) then perform crm_private.begin_cadence(new.id, null, 'nurture', now()); end if;
 else
  if tg_op = 'INSERT' or old.stage <> new.stage or old.payment_status is distinct from new.payment_status or old.design_qualifiers is distinct from new.design_qualifiers or old.delivered_at is distinct from new.delivered_at then
   if crm_private.needs_deal_step(new) then
    update cadence_runs set status = 'stopped' where company_id = new.company_id and deal_id is null and status = 'active';
    if new.stage = 'price_sent' and (tg_op = 'INSERT' or old.stage <> new.stage) then kind = 'price';
    elsif new.stage = 'won' and (tg_op = 'INSERT' or old.stage <> new.stage) then
     if new.payment_terms = 'pay_after_preview' and new.delivered_at is null then
      kind = 'delivery';
      anchor = greatest(now(), (coalesce(new.delivery_date, current_date) + time '12:00') at time zone (select timezone from companies where id = new.company_id));
     else kind = 'payment'; end if;
    elsif new.stage = 'won' and tg_op = 'UPDATE' and old.delivered_at is null and new.delivered_at is not null then kind = 'payment'; anchor = new.delivered_at;
    elsif new.stage = 'plans_received' and new.campaign = 'design' and lower(coalesce(new.design_qualifiers->>'city_comments', '')) in ('true', 'yes') then kind = 'design'; end if;
    if kind is not null then perform crm_private.begin_cadence(new.company_id, new.id, kind, anchor); end if;
   else
    update cadence_runs set status = 'finished' where deal_id = new.id and status = 'active';
    if not exists(select from deals d where d.company_id = new.company_id and crm_private.needs_deal_step(d)) then
     if new.stage = 'lost' then kind = 'lost'; elsif new.stage = 'won' and new.payment_status = 'paid' then kind = 'next'; end if;
     if kind is not null then perform crm_private.begin_cadence(new.company_id, null, kind, now()); end if;
    end if;
   end if;
  end if;
 end if;
 return null;
end $$;
drop trigger z_cadence on deals;
create trigger z_cadence after insert or update of stage, payment_status, design_qualifiers, delivered_at on deals for each row execute function crm_private.cadence_event();

-- 5. Price checks: price and delivery date block; "priced by" and "package confirmed"
-- become warnings in the stage dialog for the first month (decision 34).
create or replace function crm_private.deal_guard() returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare c companies;
begin
  select * into strict c from companies where id = new.company_id for update;
  if tg_op = 'INSERT' then
    if c.lifecycle in ('not_a_fit', 'do_not_contact') then raise exception 'Company is closed'; end if;
    new.owner_id = coalesce(new.owner_id, c.owner_id);
    if new.stage <> 'plans_received' then raise exception 'Start a deal when plans arrive'; end if;
  end if;
  if new.owner_id is distinct from c.owner_id and auth.uid() is not null and not crm_private.is_manager() and pg_trigger_depth() = 1 then raise exception 'Manager required to assign another owner'; end if;
  if not new.inbound_incomplete and (nullif(trim(new.drawings_link), '') is null or
    (new.campaign = 'estimating' and new.bid_due_date is null and not (new.no_bid_date and new.decision_due_date is not null))) then raise exception 'Provide drawings and the bid or decision date'; end if;
  if tg_op = 'UPDATE' and new.stage <> old.stage then
    if old.stage in ('won', 'lost') or (old.stage = 'price_sent' and new.stage = 'plans_received') then
      if auth.uid() is not null and not crm_private.is_manager() then raise exception 'Manager required to reopen'; end if;
      if exists(select from payments where deal_id = new.id) then raise exception 'Resolve the recorded payments before reopening'; end if;
      new.won_at = null; new.won_by = null; new.lost_at = null; new.delivered_at = null; new.payment_status = 'not_due';
    elsif new.stage = 'won' and old.stage <> 'price_sent' then raise exception 'Send the price first'; end if;
  end if;
  if new.delivered_at is not null and new.stage <> 'won' then raise exception 'Only a won job can be delivered'; end if;
  if new.stage in ('price_sent', 'won') then
    if new.inbound_incomplete or new.price_amount is null or new.delivery_date is null then raise exception 'Add the price and the delivery date'; end if;
    if new.campaign = 'design' and (nullif(trim(new.project_city), '') is null or nullif(trim(new.project_state), '') is null or nullif(trim(new.scope_notes), '') is null
      or exists(select from unnest(array['building', 'work', 'has', 'purpose', 'city_comments', 'needed_by']) k where nullif(trim(new.design_qualifiers->>k), '') is null)) then raise exception 'Complete all seven design qualifiers and scope notes'; end if;
    new.price_sent_at = coalesce(new.price_sent_at, now());
  end if;
  if new.stage = 'won' and (tg_op = 'INSERT' or old.stage <> 'won') then
    if new.payment_terms is null or new.owner_id is null then raise exception 'A won job needs terms and an owner'; end if;
    new.won_by = new.owner_id; new.won_at = now(); new.won_amount = coalesce(new.won_amount, new.price_amount); new.payment_status = 'awaiting';
  end if;
  if new.stage = 'lost' then
    if nullif(trim(new.lost_reason), '') is null or (lower(new.lost_reason) = 'other' and nullif(trim(new.lost_note), '') is null) then raise exception 'Give the loss reason'; end if;
    new.lost_at = coalesce(new.lost_at, now());
  end if;
  return new;
end $$;

-- 6. What stage a company shows ------------------------------------------------------------
-- Off-ramps win; else the furthest open job (won and unpaid counts); else the lead stage.
drop view company_stages;
create view company_stages with (security_invoker = true) as
 select c.*, case
   when c.lifecycle in ('nurture', 'not_a_fit', 'do_not_contact') then c.lifecycle::text
   else coalesce((select d.stage::text from deals d where d.company_id = c.id and d.deleted_at is null
       and (d.stage in ('plans_received', 'price_sent') or (d.stage = 'won' and d.payment_status in ('awaiting', 'partly_paid')))
       order by case d.stage when 'won' then 3 when 'price_sent' then 2 else 1 end desc limit 1),
     c.lead_stage::text) end display_stage
 from companies c where c.deleted_at is null;
grant select on company_stages to authenticated;
