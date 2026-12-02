-- Stage 6D, batch C: data checks (QA items 7, 8, 9, 10, 12, 19, 23, 36, 37) and decisions 59 and 62.

-- 1. Stage moves -------------------------------------------------------------------------------
-- * Payments: more than $0, not more than the open balance unless a manager says so, never dated
--   in the future (QA item 7).
-- * Won can carry "payment already received" (decision 62).
-- * Record plans for Design keeps the design answers and needs the project city and state
--   (QA item 9, decision 21).
-- * Not a fit with the reason Other needs a note (QA item 37).
create function crm_private.add_payment(did uuid, amount numeric, received date, method text, note text, override boolean)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
declare d deals; owed numeric;
begin
  select * into strict d from deals where id = did for update;
  if d.stage <> 'won' then raise exception 'Record payments on won jobs only'; end if;
  if coalesce(amount, 0) <= 0 then raise exception 'Enter the amount received. It must be more than $0.'; end if;
  if received > (now() at time zone 'Asia/Karachi')::date then raise exception 'A payment cannot be dated in the future. Pick today or an earlier day.'; end if;
  owed = greatest(0, coalesce(d.won_amount, d.price_amount, 0) - coalesce((select sum(p.amount) from payments p where p.deal_id = did), 0));
  if amount > owed and not (coalesce(override, false) and crm_private.is_manager()) then
    raise exception 'That is more than the % still owed on this job. Check the amount, or ask a manager to record it.', to_char(owed, 'FM$999,999,990.00');
  end if;
  insert into payments(deal_id, amount, received_at, method, note, recorded_by)
  values (did, amount, coalesce(received, shift_day(now())), coalesce(nullif(trim(method), ''), 'Other'), nullif(trim(note), ''), auth.uid());
end $$;
revoke all on function crm_private.add_payment(uuid, numeric, date, text, text, boolean) from public, anon, authenticated;

create or replace function stage_action(p jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  cid uuid = (p->>'company')::uuid;
  did uuid = nullif(p->>'deal', '')::uuid;
  kind text = p->>'kind';
  nxt jsonb = coalesce(p->'next', '{}'::jsonb);
  d deals;
  result uuid = cid;
  why text = nullif(trim(p->>'reason'), '');
begin
  if crm_private.my_role() is null or not crm_private.can_edit_company(cid) then raise exception 'This record is read-only'; end if;
  if kind in ('price', 'won', 'delivered', 'payment', 'lost') then
    select * into d from deals where id = did and company_id = cid and deleted_at is null for update;
    if not found then raise exception 'Refresh the record and try again'; end if;
  end if;
  case kind
  when 'lead' then
    perform move_lead_stage(cid, (p->>'stage')::lead_stage, p->>'job', nullif(p->>'expected', '')::date);
  when 'plans' then
    if nullif(trim(p->>'name'), '') is null then raise exception 'Name the job'; end if;
    if nullif(trim(p->>'drawings'), '') is null then raise exception 'Add the drawings link'; end if;
    if nullif(nxt->>'date', '') is null then raise exception 'Set the next step for this job'; end if;
    if p->>'campaign' = 'design' and (nullif(trim(p->>'project_city'), '') is null or nullif(trim(p->>'project_state'), '') is null) then
      raise exception 'Add the project city and state';
    end if;
    result = record_plans(cid, trim(p->>'name'), coalesce(nullif(p->>'campaign', ''), 'estimating')::campaign,
      trim(p->>'drawings'), nullif(p->>'bid_date', '')::date, nullif(p->>'decision_date', '')::date,
      coalesce(nullif(nxt->>'channel', ''), 'call')::channel,
      coalesce(nullif(trim(nxt->>'purpose'), ''), 'Review the plans and send a price'), (nxt->>'date')::date);
    if p->>'campaign' = 'design' then
      update deals set design_qualifiers = coalesce(p->'qualifiers', '{}'::jsonb),
        project_city = trim(p->>'project_city'), project_state = upper(trim(p->>'project_state'))
      where id = result;
    end if;
  when 'price' then
    if d.stage <> 'plans_received' then raise exception 'Only a job at Plans received can get a price'; end if;
    if coalesce(nullif(p->>'price', '')::numeric, 0) <= 0 then raise exception 'Price must be more than $0'; end if;
    update deals set stage = 'price_sent', price_amount = (p->>'price')::numeric,
      delivery_date = nullif(p->>'delivery', '')::date,
      priced_by = coalesce(nullif(trim(p->>'priced_by'), ''), priced_by),
      package_confirmed = coalesce((p->>'package_confirmed')::boolean, package_confirmed),
      project_city = coalesce(nullif(trim(p->>'project_city'), ''), project_city),
      project_state = coalesce(nullif(trim(p->>'project_state'), ''), project_state),
      scope_notes = coalesce(nullif(trim(p->>'scope_notes'), ''), scope_notes)
    where id = did;
  when 'won' then
    if d.stage <> 'price_sent' then raise exception 'Send the price first'; end if;
    if nullif(p->>'amount', '') is not null and (p->>'amount')::numeric <= 0 then raise exception 'The won amount must be more than $0'; end if;
    update deals set stage = 'won', payment_terms = (p->>'terms')::payment_terms,
      won_amount = coalesce(nullif(p->>'amount', '')::numeric, price_amount)
    where id = did;
    if coalesce(nullif(p->>'paid_amount', '')::numeric, 0) > 0 then
      perform crm_private.add_payment(did, (p->>'paid_amount')::numeric, nullif(p->>'paid_date', '')::date, p->>'paid_method', 'Received at win', false);
    end if;
  when 'delivered' then
    perform mark_delivered(did, nullif(p->>'date', '')::date);
  when 'payment' then
    perform crm_private.add_payment(did, nullif(p->>'amount', '')::numeric, nullif(p->>'date', '')::date, p->>'method', p->>'note', (p->>'override')::boolean);
  when 'lost' then
    if d.stage not in ('plans_received', 'price_sent') then raise exception 'Only an open job can be lost'; end if;
    update deals set stage = 'lost', lost_reason = why, lost_note = nullif(trim(p->>'note'), '')
    where id = did;
  when 'nurture' then
    if exists (select from deals x where x.company_id = cid and crm_private.needs_deal_step(x)) then
      raise exception 'Close the open jobs first';
    end if;
    update companies set lifecycle = 'nurture', nurture_reason = why where id = cid;
  when 'not_a_fit', 'do_not_contact' then
    if lower(coalesce(why, '')) = 'other' then
      if nullif(trim(p->>'note'), '') is null then raise exception 'Say why in the note'; end if;
      why = 'Other: ' || trim(p->>'note');
    end if;
    update companies set lifecycle = kind::company_lifecycle, not_a_fit_reason = why where id = cid;
  else
    raise exception 'Unknown stage action';
  end case;
  if kind in ('plans', 'price', 'won', 'delivered', 'payment', 'lost') then perform crm_private.settle_steps(cid, nxt); end if;
  return result;
end $$;

-- Delivered is something that has happened: today or earlier, in the client's own date (QA item 8).
create or replace function mark_delivered(deal uuid, day date default null) returns void
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare zone text;
begin
  select c.timezone into zone from deals d join companies c on c.id = d.company_id
    where d.id = deal and d.stage = 'won' and d.deleted_at is null;
  if not found then raise exception 'Only a won job can be delivered'; end if;
  if day > (now() at time zone zone)::date then raise exception 'Delivery cannot be in the future. Pick today or an earlier day.'; end if;
  update deals set delivered_at = case when day is null then now() else least(now(), (day + time '12:00') at time zone zone) end
    where id = deal and delivered_at is null;
  if not found then raise exception 'This job is already marked delivered'; end if;
end $$;

-- 2. New prospect: "Samples sent now?" needs the sets that went out (QA item 23). ------------------
create or replace function create_prospect(company_name text, first_name text, last_name text, email text, phone text,
  zone text, sent_samples boolean, sample_ids uuid[], next_channel channel, next_purpose text, next_date date)
returns uuid language plpgsql security invoker set search_path = pg_catalog, public as $$
declare company uuid; person uuid;
begin
 if nullif(trim(first_name), '') is null or coalesce(nullif(trim(email), ''), nullif(trim(phone), '')) is null then
   raise exception 'Enter a decision maker and an email or phone number';
 end if;
 if sent_samples and coalesce(cardinality(sample_ids), 0) = 0 then raise exception 'Pick the sample sets you sent'; end if;
 insert into companies(name, timezone, owner_id, phone_main) values (company_name, zone, auth.uid(), nullif(trim(phone), '')) returning id into company;
 insert into contacts(company_id, first_name, last_name, email, phone, is_decision_maker)
 values (company, first_name, last_name, nullif(lower(trim(email)), ''), nullif(trim(phone), ''), true) returning id into person;
 if sent_samples then
   insert into activities(company_id, contact_id, type, sample_set_ids) values (company, person, 'samples_sent', sample_ids);
 end if;
 insert into followups(company_id, channel, purpose, due_date) values (company, next_channel, next_purpose, next_date);
 return company;
end $$;

-- 3. A contact email already in the CRM names its contact, company and owner (QA item 19). ---------
create function crm_private.contact_email_guard() returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare other record;
begin
  if new.email is null or new.deleted_at is not null then return new; end if;
  new.email = nullif(lower(trim(new.email)), '');
  if new.email is null then return new; end if;
  select p.first_name, p.last_name, c.name company, coalesce(u.full_name, 'nobody (in the pool)') owner into other
  from contacts p join companies c on c.id = p.company_id left join users u on u.id = c.owner_id
  where lower(p.email) = new.email and p.id <> new.id and p.deleted_at is null limit 1;
  if found then
    raise exception 'This email belongs to % at %, owned by %.', trim(concat_ws(' ', other.first_name, other.last_name)), other.company, other.owner;
  end if;
  return new;
end $$;
create trigger contact_email_guard before insert or update of email on contacts for each row execute function crm_private.contact_email_guard();
revoke all on function crm_private.contact_email_guard() from public, anon, authenticated;

-- 4. Other BDEs' next steps: the date, never the purpose (decision 59, QA item 12). ----------------
-- Lists stop saying "No next step" for companies a BDE cannot open, and overdue counts include them.
create function crm_private.open_step(cid uuid, did uuid default null, any_job boolean default false)
returns table(channel text, purpose text, due date, due_at timestamptz, late boolean)
language sql stable security definer set search_path = pg_catalog, public as $$
 select case when crm_private.can_edit_company(cid) then f.channel::text end,
   case when crm_private.can_edit_company(cid) then f.purpose end,
   coalesce(f.due_date, shift_day(f.due_at)), f.due_at, overdue(f.due_date, f.due_at, now())
 from followups f
 where f.company_id = cid and f.status = 'open' and (any_job or f.deal_id is not distinct from did)
 order by coalesce(f.due_date, shift_day(f.due_at)), f.due_at limit 1
$$;
revoke all on function crm_private.open_step(uuid, uuid, boolean) from public, anon;
grant execute on function crm_private.open_step(uuid, uuid, boolean) to authenticated;

create or replace function company_list_rows(only_company uuid default null) returns setof jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
 select to_jsonb(row_data) from (
 select c.id, c.ref, c.name, c.website, c.phone_main, c.company_type, c.trades, c.city, c.state, c.timezone, c.calling_window,
  c.lifecycle, c.temperature, c.source, c.campaigns, c.owner_id, c.discovery, c.objections, c.objection_notes, c.created_at,
  c.samples_sent_at, c.last_touch_at, c.display_stage,
  coalesce(u.full_name, 'Pool') as owner,
  case when f.channel is not null then concat_ws(' / ', initcap(f.channel), f.purpose) end next_step, f.due, f.due_at, f.late,
  (select count(*) from deals d where d.company_id = c.id and d.deleted_at is null and d.stage in ('plans_received', 'price_sent')) open_deals,
  (select count(*) from deals d where d.company_id = c.id and d.deleted_at is null) jobs,
  case when crm_private.can_edit_company(c.id) then (select coalesce(sum(p.amount), 0) from payments p join deals d on d.id = p.deal_id where d.company_id = c.id and p.verified_at is not null) end paid
 from company_stages c left join users u on u.id = c.owner_id
 left join lateral crm_private.open_step(c.id, null, true) f on true
 where only_company is null or c.id = only_company) row_data
$$;

create or replace function pipeline_board(rep uuid default null) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
with month_start as (
  select date_trunc('month', now() at time zone 'Asia/Karachi')::date first_day
), leads as (
  select c.id, c.ref, c.name, c.lead_stage::text stage, c.lead_stage_at, c.owner_id, u.full_name owner,
    c.awaiting_job job, c.awaiting_expected_date expected, c.last_touch_at, c.timezone, c.lifecycle::text lifecycle,
    (select concat_ws(' ', first_name, last_name) from contacts where company_id = c.id and deleted_at is null order by is_decision_maker desc, first_name limit 1) contact,
    f.channel next_channel, f.purpose next_purpose, f.due, f.due_at, coalesce(f.late, false) late
  from companies c
  left join user_directory u on u.id = c.owner_id
  left join lateral crm_private.open_step(c.id, null) f on true
  where c.deleted_at is null and c.lifecycle not in ('nurture', 'not_a_fit', 'do_not_contact')
    and not exists (select from deals d where d.company_id = c.id and d.deleted_at is null
      and (d.stage in ('plans_received', 'price_sent') or (d.stage = 'won' and d.payment_status in ('awaiting', 'partly_paid'))))
    and (rep is null or c.owner_id = rep)
), jobs as (
  select d.id, d.ref, d.name, d.company_id, c.name company, d.owner_id, u.full_name owner, d.stage::text stage,
    d.campaign::text campaign, d.payment_status::text payment_status,
    deal_value(d) value, d.price_amount is null priced_estimate, weighted_value(d) weighted,
    d.bid_due_date, d.no_bid_date, d.decision_due_date, d.delivery_date, d.delivered_at, d.payment_terms::text terms,
    d.won_at, d.won_amount, d.amount_paid, d.lost_at, d.lost_reason, d.plans_received_at, d.price_sent_at,
    (d.bid_due_date - (now() at time zone c.timezone)::date) days_left,
    f.channel next_channel, f.purpose next_purpose, f.due, f.due_at, coalesce(f.late, false) late,
    exists (select from payments p where p.deal_id = d.id and p.verified_at is null) payment_pending,
    s.score, s.label score_label
  from deals d
  join companies c on c.id = d.company_id
  left join user_directory u on u.id = d.owner_id
  left join lateral crm_private.open_step(c.id, d.id) f on true
  left join deal_scores s on s.id = d.id
  cross join month_start m
  where d.deleted_at is null and c.deleted_at is null and (rep is null or d.owner_id = rep)
    and (d.stage in ('plans_received', 'price_sent')
      or (d.stage = 'won' and d.payment_status in ('awaiting', 'partly_paid'))
      or (d.stage = 'won' and d.payment_status = 'paid' and (d.updated_at at time zone 'Asia/Karachi')::date >= m.first_day)
      or (d.stage = 'lost' and (d.lost_at at time zone 'Asia/Karachi')::date >= m.first_day))
)
select jsonb_build_object(
  'leads', coalesce((select jsonb_agg(to_jsonb(l) order by l.late desc, l.due nulls last, l.name) from leads l), '[]'),
  'jobs', coalesce((select jsonb_agg(to_jsonb(j) order by j.late desc, j.due nulls last, j.name) from jobs j), '[]'),
  'month_start', (select first_day from month_start))
$$;

-- 5. Money on the timeline reads $99,999.00 (QA items 7 and 30), titles in sentence case ("Samples
-- sent", QA item 29). --------------------------------------------------------------------------
create function crm_private.sentence(t text) returns text language sql immutable as $$
 select upper(left(t, 1)) || lower(substr(t, 2))
$$;
grant execute on function crm_private.sentence(text) to authenticated;
create or replace function record_work(cid uuid) returns jsonb language sql stable security invoker set search_path = pg_catalog, public as $$
 select jsonb_build_object('tasks', coalesce((select jsonb_agg(to_jsonb(t) order by due, id) from (
 select f.id, f.deal_id, coalesce(d.name, 'Company follow-up') name, coalesce(f.due_date, shift_day(f.due_at)) due, f.due_at, f.channel, f.purpose, f.snooze_count, f.updated_at revision,
  cadence_plan(f.id) plan, d.bid_due_date, d.decision_due_date, d.stage, d.price_amount, d.delivery_date,
  case when d.bid_due_date is not null then d.bid_due_date - case extract(isodow from d.bid_due_date)::int when 1 then 3 when 7 then 2 else 1 end end bid_eve,
  exists (select from payments p where p.deal_id = f.deal_id and p.verified_at is null) pending_payment
 from followups f left join deals d on d.id = f.deal_id where f.company_id = cid and f.status = 'open') t), '[]'),
 'templates', log_templates(),
 'history', coalesce((select jsonb_agg(to_jsonb(e) order by e.at desc) from (
 select a.id, a.occurred_at as at, a.type::text kind,
  coalesce(a.subject, case when a.type = 'stage_change' then 'Moved to ' || crm_private.sentence(replace(a.meta->>'to_stage', '_', ' ')) end, crm_private.sentence(replace(a.type::text, '_', ' '))) title,
  a.body, a.outcome, a.duration_sec, a.source::text source, u.full_name author, d.name job, shift_day(a.occurred_at) as day, false pinned
 from activities a left join users u on u.id = a.user_id left join deals d on d.id = a.deal_id where a.company_id = cid
 union all select cm.id, cm.created_at, case when u.role in ('admin', 'manager') then 'redline' else 'note' end, case when u.role in ('admin', 'manager') then 'Redline' else 'Comment' end, cm.body, null, null, 'manual', u.full_name, d.name, shift_day(cm.created_at), cm.resolved_at is null and u.role in ('admin', 'manager')
 from comments cm left join users u on u.id = cm.author_id left join deals d on d.id = cm.deal_id where cm.company_id = cid
 union all select p.id, p.created_at, 'payment', 'Payment ' || case when p.verified_at is null then 'reported, waiting for a check' else 'checked' end,
  to_char(p.amount, 'FM$999,999,990.00') || coalesce(', ' || p.method, '') || ', received ' || to_char(p.received_at, 'Dy FMDD Mon'), null, null, 'manual', u.full_name, d.name, shift_day(p.created_at), false
 from payments p join deals d on d.id = p.deal_id left join users u on u.id = p.recorded_by where d.company_id = cid
 union all select ev.id, ev.at, 'system', 'Job reassigned', coalesce(u.full_name, 'Pool'), null, null, 'system', null, d.name, shift_day(ev.at), false from deal_events ev join deals d on d.id = ev.deal_id left join users u on u.id = ev.owner_after where d.company_id = cid and ev.kind = 'reassigned'
 ) e), '[]')) from companies where id = cid
$$;
