-- Stage 7B (PLAN-7): "every number opens the list of records behind it". admin_list returns the
-- records behind one number on the admin home. Each kind uses the same rule as admin_home
-- (migration 31); tests/unit/admin-home.test.ts checks that every list is as long as its number.
-- Also: admins get an Inbox notice when a BDE reports a payment, so they know to check it.
create function admin_list(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  moment timestamptz = now();
  today date = shift_day(moment);
  pkt date = (moment at time zone 'Asia/Karachi')::date;
  camp campaign = nullif(p->>'campaign', '')::campaign;
  rep uuid = nullif(p->>'rep', '')::uuid;
  period text = coalesce(nullif(p->>'period', ''), 'month');
  what text = p->>'kind';
  lead text = p->>'stage';
  d1 date; d2 date; result jsonb;
begin
  if not crm_private.is_manager() then raise exception 'Only an admin can do this'; end if;
  if period = 'last_month' then d1 = (date_trunc('month', pkt) - interval '1 month')::date; d2 = date_trunc('month', pkt)::date;
  elsif period = 'quarter' then d1 = date_trunc('quarter', pkt)::date; d2 = (d1 + interval '3 months')::date;
  elsif period = 'custom' then
    d1 = nullif(p->>'from', '')::date; d2 = nullif(p->>'to', '')::date + 1;
    if d1 is null or d2 is null or d2 <= d1 then raise exception 'Pick a start date and an end date'; end if;
  else d1 = date_trunc('month', pkt)::date; d2 = (d1 + interval '1 month')::date;
  end if;

  with co as (
    select c.* from companies c
    where c.deleted_at is null and (rep is null or c.owner_id = rep) and (camp is null or camp = any(c.campaigns))
  ), live as (
    select * from co where lifecycle not in ('not_a_fit', 'do_not_contact')
  ), jobs as (
    select d.*, c.name company, coalesce(d.won_by, d.owner_id) seller,
      (d.plans_received_at at time zone 'Asia/Karachi')::date plans_day,
      (d.price_sent_at at time zone 'Asia/Karachi')::date price_day,
      (d.won_at at time zone 'Asia/Karachi')::date won_day
    from deals d join companies c on c.id = d.company_id
    where d.deleted_at is null and c.deleted_at is null and c.lifecycle not in ('not_a_fit', 'do_not_contact')
      and (camp is null or d.campaign = camp)
  ), mine as (
    select * from jobs where rep is null or owner_id = rep
  ), open_jobs as (
    select * from mine where stage in ('plans_received', 'price_sent')
  ), unpaid as (
    select m.*, greatest(0, coalesce(m.won_amount, 0) - coalesce((select sum(pay.amount) from payments pay where pay.deal_id = m.id and pay.verified_at is not null), 0)) owed
    from mine m where m.stage = 'won' and m.payment_status in ('awaiting', 'partly_paid')
  ), steps as (
    select f.*, c.name company, d.name job, coalesce(f.due_date, shift_day(f.due_at)) due_shift, overdue(f.due_date, f.due_at, moment) late
    from followups f join live c on c.id = f.company_id left join deals d on d.id = f.deal_id
    where not f.is_triage and (camp is null or d.id is null or d.campaign = camp)
      and (rep is null or f.owner_id = rep)
  ), open_steps as (
    select * from steps s where status = 'open'
      and not exists (select from payments pay where pay.deal_id = s.deal_id and pay.verified_at is null)
  ), acts as (
    select a.id, a.company_id, c.name company, a.user_id, a.type::text kind, a.outcome::text outcome, a.occurred_at, a.body
    from activities a join co c on c.id = a.company_id
    where a.deleted_at is null and a.source::text <> 'system' and (rep is null or a.user_id = rep)
      and shift_day(a.occurred_at) = today
  ), found as (
    -- key, company_id, name, detail, owner_id, amount, day, sort
    select pay.id::text key, j.company_id, j.name, j.company detail, j.seller owner_id, pay.amount, pay.received_at as day, pay.received_at::text sort
      from payments pay join jobs j on j.id = pay.deal_id
      where what = 'paid' and pay.verified_at is not null and pay.received_at >= d1 and pay.received_at < d2 and (rep is null or j.seller = rep)
    union all
    select j.id::text, j.company_id, j.name, j.company, j.owner_id, j.owed, j.won_day, j.won_at::text from unpaid j where what = 'unpaid'
    union all
    select j.id::text, j.company_id, j.name, j.company || ', ' || replace(initcap(replace(j.stage::text, '_', ' ')), ' R', ' r'), j.owner_id,
        deal_value(dd), j.bid_due_date, j.stage::text || j.name
      from open_jobs j join deals dd on dd.id = j.id
      where what = 'open_jobs' or (what = 'now_plans' and j.stage = 'plans_received') or (what = 'now_price' and j.stage = 'price_sent')
    union all
    select j.id::text, j.company_id, j.name, j.company, j.owner_id, null, j.plans_day, j.plans_received_at::text
      from mine j where what = 'plans' and j.plans_day >= d1 and j.plans_day < d2
    union all
    select j.id::text, j.company_id, j.name, j.company, j.owner_id, j.price_amount, j.price_day, j.price_sent_at::text
      from mine j where what = 'price' and j.price_day >= d1 and j.price_day < d2
    union all
    select j.id::text, j.company_id, j.name, j.company, j.seller, j.won_amount, j.won_day, j.won_at::text
      from jobs j where what = 'won' and (rep is null or j.seller = rep) and j.stage = 'won' and j.won_day >= d1 and j.won_day < d2
    union all
    select c.id::text, c.id, c.name, concat_ws(', ', c.city, c.state), c.owner_id, null, (c.samples_sent_at at time zone 'Asia/Karachi')::date, c.samples_sent_at::text
      from co c where what = 'samples' and (c.samples_sent_at at time zone 'Asia/Karachi')::date >= d1 and (c.samples_sent_at at time zone 'Asia/Karachi')::date < d2
    union all
    select c.id::text, c.id, c.name, concat_ws(', ', c.city, c.state), c.owner_id, null, (c.lead_stage_at at time zone 'Asia/Karachi')::date, c.name
      from live c where what = 'lead' and c.lifecycle <> 'nurture' and c.lead_stage::text = lead
        and not exists (select from deals d where d.company_id = c.id and crm_private.needs_deal_step(d))
    union all
    select s.id::text, s.company_id, coalesce(s.job, s.company), initcap(s.channel::text) || ': ' || s.purpose, s.owner_id, null, s.due_shift, s.due_shift::text
      from open_steps s where (what = 'overdue' and s.late) or (what = 'shift_followups' and s.due_shift <= today)
    union all
    select s.id::text, s.company_id, coalesce(s.job, s.company), 'Done. ' || initcap(s.channel::text) || ': ' || s.purpose, s.owner_id, null, s.due_shift, 'z' || s.completed_at::text
      from steps s where what = 'shift_followups' and s.status = 'done' and shift_day(s.completed_at) = today
    union all
    select a.id::text, a.company_id, a.company, coalesce(initcap(replace(a.outcome, '_', ' ')), 'Call') || coalesce(': ' || left(a.body, 120), ''), a.user_id, null, today, a.occurred_at::text
      from acts a where (what = 'calls' and a.kind = 'call') or (what = 'connected' and a.kind = 'call' and a.outcome = 'connected')
    union all
    select a.id::text, a.company_id, a.company, left(a.body, 120), a.user_id, null, today, a.occurred_at::text
      from acts a where what = 'shift_samples' and a.kind = 'samples_sent'
    union all
    select l.id::text, l.company_id, coalesce(nullif(l.company_name, ''), nullif(l.contact_name, ''), 'Dialer lead'), concat_ws(', ', nullif(l.contact_name, ''), l.phone), l.owner_id, null, today, l.captured_at::text
      from dialer_leads l where what = 'dialer' and (rep is null or l.owner_id = rep) and shift_day(l.captured_at) = today
  )
  select coalesce(jsonb_agg(jsonb_build_object('key', f.key, 'company_id', f.company_id, 'name', f.name, 'detail', f.detail,
      'owner', u.full_name, 'amount', f.amount, 'day', f.day) order by f.sort, f.name), '[]')
    into result
  from (select * from found order by sort, name limit 500) f left join users u on u.id = f.owner_id;
  return result;
end $$;
revoke all on function admin_list(jsonb) from public, anon;
grant execute on function admin_list(jsonb) to authenticated;

-- When a BDE reports a payment, every admin gets a notice. The record has the Check button.
create function crm_private.payment_reported() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if new.verified_at is null then
    insert into notifications(user_id, type, title, body, link)
    select u.id, 'payment_reported', 'Payment to check',
      to_char(new.amount, 'FM$999,999,990.00') || ' on ' || d.name || ', ' || c.name || coalesce(', reported by ' || r.full_name, '') || '.',
      '/crm#companies/' || d.company_id
    from deals d join companies c on c.id = d.company_id left join users r on r.id = new.recorded_by, users u
    where d.id = new.deal_id and u.is_active and u.role in ('manager', 'admin') and u.id is distinct from new.recorded_by;
  end if;
  return new;
end $$;
create trigger payment_reported after insert on payments for each row execute function crm_private.payment_reported();
