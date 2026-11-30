-- Stage 6B, part 2: one action for every stage move on a record, and the Pipeline data.

-- After a job closes (won and paid, lost) its follow-up ends. When no open job is left,
-- the company needs its own next step, which the stage dialog supplies.
create function crm_private.settle_steps(cid uuid, nxt jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  update followups f set status = 'cancelled' from deals d
    where f.deal_id = d.id and d.company_id = cid and f.status = 'open' and not crm_private.needs_deal_step(d);
  if exists (select from companies where id = cid and deleted_at is null and lifecycle not in ('not_a_fit', 'do_not_contact'))
    and not exists (select from deals d where d.company_id = cid and crm_private.needs_deal_step(d))
    and not exists (select from followups where company_id = cid and deal_id is null and status = 'open') then
    if nullif(nxt->>'date', '') is null or nullif(trim(nxt->>'purpose'), '') is null then
      raise exception 'Set the next step for this company';
    end if;
    insert into followups(company_id, channel, purpose, due_date)
    values (cid, coalesce(nullif(nxt->>'channel', ''), 'call')::channel, trim(nxt->>'purpose'), (nxt->>'date')::date);
  end if;
end $$;
revoke all on function crm_private.settle_steps(uuid, jsonb) from public, anon, authenticated;

-- p: {company, deal?, kind, ...fields, next?: {channel, purpose, date}}
-- kinds: lead, plans, price, won, delivered, payment, lost, nurture, not_a_fit, do_not_contact
create function stage_action(p jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  cid uuid = (p->>'company')::uuid;
  did uuid = nullif(p->>'deal', '')::uuid;
  kind text = p->>'kind';
  nxt jsonb = coalesce(p->'next', '{}'::jsonb);
  d deals;
  result uuid = cid;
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
    result = record_plans(cid, trim(p->>'name'), coalesce(nullif(p->>'campaign', ''), 'estimating')::campaign,
      trim(p->>'drawings'), nullif(p->>'bid_date', '')::date, nullif(p->>'decision_date', '')::date,
      coalesce(nullif(nxt->>'channel', ''), 'call')::channel,
      coalesce(nullif(trim(nxt->>'purpose'), ''), 'Review the plans and send a price'), (nxt->>'date')::date);
  when 'price' then
    if d.stage <> 'plans_received' then raise exception 'Only a job at Plans received can get a price'; end if;
    if nullif(p->>'price', '') is null then raise exception 'Add the price'; end if;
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
    update deals set stage = 'won', payment_terms = (p->>'terms')::payment_terms,
      won_amount = coalesce(nullif(p->>'amount', '')::numeric, price_amount)
    where id = did;
  when 'delivered' then
    perform mark_delivered(did, nullif(p->>'date', '')::date);
  when 'payment' then
    if d.stage <> 'won' then raise exception 'Record payments on won jobs only'; end if;
    if coalesce(nullif(p->>'amount', '')::numeric, 0) <= 0 then raise exception 'Enter the amount received'; end if;
    insert into payments(deal_id, amount, received_at, method, note, recorded_by)
    values (did, (p->>'amount')::numeric, coalesce(nullif(p->>'date', '')::date, shift_day(now())),
      coalesce(nullif(trim(p->>'method'), ''), 'Other'), nullif(trim(p->>'note'), ''), auth.uid());
  when 'lost' then
    if d.stage not in ('plans_received', 'price_sent') then raise exception 'Only an open job can be lost'; end if;
    update deals set stage = 'lost', lost_reason = nullif(trim(p->>'reason'), ''), lost_note = nullif(trim(p->>'note'), '')
    where id = did;
  when 'nurture' then
    if exists (select from deals x where x.company_id = cid and crm_private.needs_deal_step(x)) then
      raise exception 'Close the open jobs first';
    end if;
    update companies set lifecycle = 'nurture', nurture_reason = nullif(trim(p->>'reason'), '') where id = cid;
  when 'not_a_fit', 'do_not_contact' then
    update companies set lifecycle = kind::company_lifecycle, not_a_fit_reason = nullif(trim(p->>'reason'), '') where id = cid;
  else
    raise exception 'Unknown stage action';
  end case;
  if kind in ('plans', 'price', 'won', 'delivered', 'payment', 'lost') then perform crm_private.settle_steps(cid, nxt); end if;
  return result;
end $$;
revoke all on function stage_action(jsonb) from public, anon;
grant execute on function stage_action(jsonb) to authenticated;

-- A job's value: the price, else the BDE's estimate, else the default for its campaign.
-- Definer like weighted_value, because BDEs cannot read settings directly.
create function deal_value(d deals) returns numeric language sql stable security definer set search_path = pg_catalog, public as $$
  select coalesce(d.price_amount, d.expected_value, (values_json->'default_deal_value'->>d.campaign::text)::numeric) from settings
$$;
-- Pipeline page and Deals list. rep null means everyone the caller can see.
create function pipeline_board(rep uuid default null) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
with month_start as (
  select date_trunc('month', now() at time zone 'Asia/Karachi')::date first_day
), leads as (
  select c.id, c.ref, c.name, c.lead_stage::text stage, c.lead_stage_at, c.owner_id, u.full_name owner,
    c.awaiting_job job, c.awaiting_expected_date expected, c.last_touch_at, c.timezone, c.lifecycle::text lifecycle,
    (select concat_ws(' ', first_name, last_name) from contacts where company_id = c.id and deleted_at is null order by is_decision_maker desc, first_name limit 1) contact,
    f.channel::text next_channel, f.purpose next_purpose, coalesce(f.due_date, shift_day(f.due_at)) due, f.due_at,
    coalesce(overdue(f.due_date, f.due_at, now()), false) late
  from companies c
  left join user_directory u on u.id = c.owner_id
  left join lateral (select * from followups where company_id = c.id and deal_id is null and status = 'open' limit 1) f on true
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
    f.channel::text next_channel, f.purpose next_purpose, coalesce(f.due_date, shift_day(f.due_at)) due, f.due_at,
    coalesce(overdue(f.due_date, f.due_at, now()), false) late,
    s.score, s.label score_label
  from deals d
  join companies c on c.id = d.company_id
  left join user_directory u on u.id = d.owner_id
  left join lateral (select * from followups where deal_id = d.id and status = 'open' limit 1) f on true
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
revoke all on function pipeline_board(uuid) from public, anon;
grant execute on function pipeline_board(uuid) to authenticated;

-- The record page's stage ladder: the lead stage with the date each stop was reached,
-- and every job with the fields its stage dialogs need.
create function company_stage_detail(company uuid) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object('stage', jsonb_build_object(
  'lead_stage', c.lead_stage, 'lead_stage_at', c.lead_stage_at, 'lifecycle', c.lifecycle,
  'awaiting_job', c.awaiting_job, 'awaiting_expected_date', c.awaiting_expected_date,
  'reached', jsonb_build_object(
    'new_lead', c.created_at,
    'samples_sent', c.samples_sent_at,
    'project_asked', (select max(occurred_at) from activities a where a.company_id = c.id and a.type = 'stage_change' and a.meta->>'scope' = 'lead' and a.meta->>'to_stage' = 'project_asked'),
    'awaiting_project', (select max(occurred_at) from activities a where a.company_id = c.id and a.type = 'stage_change' and a.meta->>'scope' = 'lead' and a.meta->>'to_stage' = 'awaiting_project')),
  'jobs', coalesce((select jsonb_agg(to_jsonb(j) order by j.plans_received_at desc) from (
    select d.id, d.ref, d.name, d.stage, d.campaign, d.price_amount, d.expected_value, d.bid_due_date, d.no_bid_date,
      d.decision_due_date, d.delivery_date, d.payment_terms, d.payment_status, d.won_amount, d.amount_paid,
      d.delivered_at, d.won_at, d.lost_at, d.lost_reason, d.plans_received_at, d.price_sent_at, d.priced_by,
      d.package_confirmed, d.project_city, d.project_state, d.scope_notes, d.drawings_link
    from deals d where d.company_id = c.id and d.deleted_at is null) j), '[]')))
from companies c where c.id = company
$$;
revoke all on function company_stage_detail(uuid) from public, anon;
grant execute on function company_stage_detail(uuid) to authenticated;
create or replace function company_detail(company uuid) returns jsonb language sql stable security invoker set search_path = pg_catalog, public as $$
 select company_base_detail(company) || record_work(company) || company_stage_detail(company)
$$;
