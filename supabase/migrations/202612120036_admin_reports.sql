-- Stage 7D (PLAN-7, decision 106): Reports v1. One call returns the six reports for the admin
-- portal, with the same filters and the same counting rules as the admin home (admin_home):
-- campaign, BDE and period. Managers and admins only.
create function admin_reports(p jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  moment timestamptz = now();
  pkt date = (moment at time zone 'Asia/Karachi')::date;
  camp campaign = nullif(p->>'campaign', '')::campaign;
  rep uuid = nullif(p->>'rep', '')::uuid;
  period text = coalesce(nullif(p->>'period', ''), 'month');
  d1 date; d2 date;
  result jsonb;
begin
  if not crm_private.is_manager() then raise exception 'Only an admin can do this'; end if;
  if period = 'last_month' then d1 = (date_trunc('month', pkt) - interval '1 month')::date; d2 = date_trunc('month', pkt)::date;
  elsif period = 'quarter' then d1 = date_trunc('quarter', pkt)::date; d2 = (d1 + interval '3 months')::date;
  elsif period = 'custom' then
    d1 = nullif(p->>'from', '')::date; d2 = nullif(p->>'to', '')::date + 1;
    if d1 is null or d2 is null or d2 <= d1 then raise exception 'Pick a start date and an end date'; end if;
    if d2 - d1 > 366 then raise exception 'Pick a period of one year or less'; end if;
  else period = 'month'; d1 = date_trunc('month', pkt)::date; d2 = (d1 + interval '1 month')::date;
  end if;

  with reps as (
    select u.id, u.full_name name from users u
    where (rep is null or u.id = rep)
      and ((u.is_active and u.role = 'bde')
        or exists (select from companies c where c.owner_id = u.id and c.deleted_at is null)
        or exists (select from deals d where d.owner_id = u.id and d.deleted_at is null))
  ), co as (
    select c.* from companies c
    where c.deleted_at is null and (rep is null or c.owner_id = rep) and (camp is null or camp = any(c.campaigns))
  ), live as (
    select * from co where lifecycle not in ('not_a_fit', 'do_not_contact')
  ), jobs as (
    select d.*, coalesce(d.won_by, d.owner_id) seller, c.samples_sent_at,
      (d.plans_received_at at time zone 'Asia/Karachi')::date plans_day,
      (d.price_sent_at at time zone 'Asia/Karachi')::date price_day,
      (d.won_at at time zone 'Asia/Karachi')::date won_day,
      (d.lost_at at time zone 'Asia/Karachi')::date lost_day
    from deals d join companies c on c.id = d.company_id
    where d.deleted_at is null and c.deleted_at is null and (camp is null or d.campaign = camp)
  ), mine as (
    select * from jobs where rep is null or owner_id = rep
  ), pay as (
    -- Checked money only, by the day it was received, credited to the seller.
    select j.seller, j.campaign, x.amount, x.received_at from payments x join jobs j on j.id = x.deal_id
    where x.verified_at is not null and (rep is null or j.seller = rep)
  ), paid as (
    select * from pay where received_at >= d1 and received_at < d2
  ), unpaid as (
    select m.*, greatest(0, coalesce(m.won_amount, 0) - coalesce((select sum(x.amount) from payments x where x.deal_id = m.id and x.verified_at is not null), 0)) owed,
      (pkt - m.won_day) waited
    from mine m where m.stage = 'won' and m.payment_status in ('awaiting', 'partly_paid')
  ), steps as (
    select f.*, coalesce(f.due_date, shift_day(f.due_at)) due_shift, overdue(f.due_date, f.due_at, moment) late
    from followups f join live c on c.id = f.company_id left join deals d on d.id = f.deal_id
    where not f.is_triage and (camp is null or d.id is null or d.campaign = camp) and (rep is null or f.owner_id = rep)
  ), acts as (
    select a.user_id, a.type::text kind, a.outcome::text outcome, a.occurred_at, shift_day(a.occurred_at) as day
    from activities a join co c on c.id = a.company_id
    where a.deleted_at is null and a.source::text <> 'system' and (rep is null or a.user_id = rep)
      and shift_day(a.occurred_at) >= d1 and shift_day(a.occurred_at) < d2
  ), funnel as (
    select r.id, r.name,
      (select count(*) from co c where c.owner_id = r.id and (c.created_at at time zone 'Asia/Karachi')::date >= d1 and (c.created_at at time zone 'Asia/Karachi')::date < d2) added,
      (select count(*) from co c where c.owner_id = r.id and (c.samples_sent_at at time zone 'Asia/Karachi')::date >= d1 and (c.samples_sent_at at time zone 'Asia/Karachi')::date < d2) samples,
      (select count(*) from jobs j where j.owner_id = r.id and j.plans_day >= d1 and j.plans_day < d2) plans,
      (select count(*) from jobs j where j.owner_id = r.id and j.price_day >= d1 and j.price_day < d2) price,
      (select count(*) from jobs j where j.seller = r.id and j.stage = 'won' and j.won_day >= d1 and j.won_day < d2) won,
      (select coalesce(sum(amount), 0) from paid x where x.seller = r.id) paid
    from reps r
  ), activity as (
    select r.id, r.name, a.day,
      count(*) filter (where a.kind = 'call') calls,
      count(*) filter (where a.kind = 'call' and a.outcome = 'connected') connected,
      count(*) filter (where a.kind = 'email') emails,
      count(*) filter (where a.kind = 'text') texts,
      count(*) filter (where a.kind = 'samples_sent') samples
    from reps r join acts a on a.user_id = r.id group by r.id, r.name, a.day
  ), hours as (
    select extract(hour from a.occurred_at at time zone 'Asia/Karachi')::int as hour,
      count(*) calls, count(*) filter (where a.outcome = 'connected') connected
    from acts a where a.kind = 'call' group by 1
  ), discipline as (
    -- On time: done on or before its day, out of those done plus those overdue now (as on the home).
    select r.id, r.name,
      (select count(*) from steps s where s.owner_id = r.id and s.status = 'done' and s.due_shift >= d1 and s.due_shift < d2) done,
      (select count(*) from steps s where s.owner_id = r.id and s.status = 'done' and s.due_shift >= d1 and s.due_shift < d2 and shift_day(s.completed_at) <= s.due_shift) on_time,
      (select count(*) from steps s where s.owner_id = r.id and s.due_shift >= d1 and s.due_shift < d2 and (s.status = 'done' or (s.status = 'open' and s.late))) counted,
      (select count(*) from steps s where s.owner_id = r.id and s.status = 'open' and s.late
        and not exists (select from payments x where x.deal_id = s.deal_id and x.verified_at is null)) overdue,
      (select coalesce(sum(s.snooze_count), 0) from steps s where s.owner_id = r.id and s.due_shift >= d1 and s.due_shift < d2) snoozes
    from reps r
  ), spans as (
    -- Days between milestones, for jobs that reached the later one in the period.
    select 'samples_to_plans' as step, 1 as ord, extract(epoch from j.plans_received_at - j.samples_sent_at) / 86400 as days
      from mine j where j.plans_day >= d1 and j.plans_day < d2 and j.samples_sent_at is not null and j.plans_received_at >= j.samples_sent_at
    union all
    select 'plans_to_price', 2, extract(epoch from j.price_sent_at - j.plans_received_at) / 86400
      from mine j where j.price_day >= d1 and j.price_day < d2 and j.plans_received_at is not null and j.price_sent_at >= j.plans_received_at
    union all
    select 'price_to_decision', 3, extract(epoch from coalesce(j.won_at, j.lost_at) - j.price_sent_at) / 86400
      from mine j where j.stage in ('won', 'lost') and coalesce(j.won_day, j.lost_day) >= d1 and coalesce(j.won_day, j.lost_day) < d2
        and j.price_sent_at is not null and coalesce(j.won_at, j.lost_at) >= j.price_sent_at
  ), closed as (
    -- A closed company has no closing date of its own: the day of its last stage change stands in.
    select c.lifecycle::text kind, coalesce(nullif(btrim(c.not_a_fit_reason), ''), 'No reason given') reason
    from co c
    where c.lifecycle in ('not_a_fit', 'do_not_contact')
      and (coalesce((select max(a.occurred_at) from activities a where a.company_id = c.id and a.type = 'stage_change'), c.updated_at) at time zone 'Asia/Karachi')::date >= d1
      and (coalesce((select max(a.occurred_at) from activities a where a.company_id = c.id and a.type = 'stage_change'), c.updated_at) at time zone 'Asia/Karachi')::date < d2
  )
  select jsonb_build_object(
    'at', moment,
    'period', jsonb_build_object('key', period, 'from', d1, 'to', d2 - 1),
    'reps', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name) order by u.full_name) from users u
      where (u.is_active and u.role = 'bde') or exists (select from companies c where c.owner_id = u.id and c.deleted_at is null)), '[]'),
    'funnel', coalesce((select jsonb_agg(to_jsonb(f) order by f.name) from funnel f), '[]'),
    'activity', coalesce((select jsonb_agg(to_jsonb(a) order by a.day desc, a.name) from activity a), '[]'),
    'hours', coalesce((select jsonb_agg(to_jsonb(x) order by x.hour) from hours x), '[]'),
    'discipline', coalesce((select jsonb_agg(to_jsonb(d) order by d.name) from discipline d), '[]'),
    'money', jsonb_build_object(
      'by_rep', coalesce((select jsonb_agg(to_jsonb(x) order by x.name) from (
        select r.id, r.name, coalesce(sum(p2.amount), 0) paid,
          coalesce(sum(p2.amount) filter (where p2.campaign = 'estimating'), 0) estimating,
          coalesce(sum(p2.amount) filter (where p2.campaign = 'design'), 0) design
        from reps r left join paid p2 on p2.seller = r.id group by r.id, r.name) x), '[]'),
      -- The last six calendar months, whatever the period, so a trend is visible.
      'by_month', (select jsonb_agg(jsonb_build_object('month', g::date,
          'paid', (select coalesce(sum(x.amount), 0) from pay x where x.received_at >= g::date and x.received_at < (g + interval '1 month')::date)) order by g)
        from generate_series(date_trunc('month', pkt) - interval '5 months', date_trunc('month', pkt), interval '1 month') g),
      'aging', (select jsonb_agg(jsonb_build_object('bucket', b.label,
          'jobs', (select count(*) from unpaid u where u.waited between b.lo and b.hi),
          'owed', (select coalesce(sum(u.owed), 0) from unpaid u where u.waited between b.lo and b.hi)) order by b.lo)
        from (values ('0 to 7 days', 0, 7), ('8 to 14 days', 8, 14), ('15 to 30 days', 15, 30), ('Over 30 days', 31, 100000)) b(label, lo, hi))),
    'time_in_stage', (select jsonb_agg(jsonb_build_object('step', k.step,
        'jobs', (select count(*) from spans s where s.step = k.step),
        'median_days', (select round((percentile_cont(0.5) within group (order by s.days))::numeric, 1) from spans s where s.step = k.step)) order by k.ord)
      from (values ('samples_to_plans', 1), ('plans_to_price', 2), ('price_to_decision', 3)) k(step, ord)),
    'lost', coalesce((select jsonb_agg(to_jsonb(x) order by x.jobs desc, x.reason) from (
      select coalesce(nullif(btrim(j.lost_reason), ''), 'No reason given') reason, count(*) jobs, coalesce(sum(deal_value(d)), 0) value
      from mine j join deals d on d.id = j.id where j.stage = 'lost' and j.lost_day >= d1 and j.lost_day < d2 group by 1) x), '[]'),
    'closed', coalesce((select jsonb_agg(to_jsonb(x) order by x.companies desc, x.reason) from (
      select kind, reason, count(*) companies from closed group by 1, 2) x), '[]'))
  into result;
  return result;
end $$;
revoke all on function admin_reports(jsonb) from public, anon;
grant execute on function admin_reports(jsonb) to authenticated;

-- A report exported as a spreadsheet file is written to the audit log (hard rule 7).
create function report_export_log(what text, row_count int) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if not crm_private.is_manager() then raise exception 'Only an admin can do this'; end if;
  if what not in ('funnel', 'activity', 'discipline', 'money', 'time_in_stage', 'loss') then raise exception 'Unknown report'; end if;
  insert into audit_log(actor_id, action, entity, after) values (auth.uid(), 'export', 'report_' || what, jsonb_build_object('rows', greatest(0, coalesce(row_count, 0))));
end $$;
revoke all on function report_export_log(text, int) from public, anon;
grant execute on function report_export_log(text, int) to authenticated;
