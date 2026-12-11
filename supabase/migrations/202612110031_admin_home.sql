-- Stage 7B (PLAN-7): the admin home. One call returns every block of the Command center, in the
-- same way as Today (decision 64). Managers and admins only. Filters: campaign, BDE and period.
-- The formulas are DATA-MODEL section 8. Month and quarter are calendar ones in PKT; a custom period
-- takes its own two dates. "flags" raises the five lines shown for each Needs attention list.
create function admin_home(p jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  moment timestamptz = now();
  today date = shift_day(moment);
  pkt date = (moment at time zone 'Asia/Karachi')::date;
  camp campaign = nullif(p->>'campaign', '')::campaign;
  rep uuid = nullif(p->>'rep', '')::uuid;
  period text = coalesce(nullif(p->>'period', ''), 'month');
  d1 date; d2 date; prev1 date; prev2 date;
  cfg jsonb; result jsonb;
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
  -- The same stretch one period earlier, up to the same day, for "last period to this day".
  prev1 = case when period = 'custom' then d1 - (d2 - d1) else (d1 - (case when period = 'quarter' then interval '3 months' else interval '1 month' end))::date end;
  prev2 = greatest(prev1, least(prev1 + (least(pkt + 1, d2) - d1), d1));
  select values_json into cfg from settings;

  with reps as (
    -- Every active BDE, plus anyone else who owns a company or a job.
    select u.id, u.full_name name, coalesce(u.daily_targets, cfg->'team_daily_targets') targets
    from users u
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
    select d.*, c.name company, c.timezone, coalesce(d.won_by, d.owner_id) seller,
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
    -- Owed counts checked money only: a payment a BDE reported is not paid until an admin checks it.
    select m.*, greatest(0, coalesce(m.won_amount, 0) - coalesce((select sum(pay.amount) from payments pay where pay.deal_id = m.id and pay.verified_at is not null), 0)) owed
    from mine m where m.stage = 'won' and m.payment_status in ('awaiting', 'partly_paid')
  ), paid as (
    select j.seller, j.campaign, pay.amount from payments pay join jobs j on j.id = pay.deal_id
    where pay.verified_at is not null and pay.received_at >= d1 and pay.received_at < d2 and (rep is null or j.seller = rep)
  ), steps as (
    select f.*, coalesce(f.due_date, shift_day(f.due_at)) due_shift, overdue(f.due_date, f.due_at, moment) late
    from followups f join live c on c.id = f.company_id left join deals d on d.id = f.deal_id
    where not f.is_triage and (camp is null or d.id is null or d.campaign = camp)
      and (rep is null or f.owner_id = rep)
  ), open_steps as (
    -- A payment chase waiting for a check is paused, so it is not due and not overdue (R5).
    select * from steps s where status = 'open'
      and not exists (select from payments pay where pay.deal_id = s.deal_id and pay.verified_at is null)
  ), timing as (
    -- Follow-ups on time: done on or before their day, out of those done plus those overdue now.
    select owner_id,
      count(*) filter (where status = 'done' and shift_day(completed_at) <= due_shift) on_time,
      count(*) filter (where status = 'done' or (status = 'open' and late)) counted
    from steps where due_shift >= d1 and due_shift < d2 and status in ('open', 'done') group by owner_id
  ), acts as (
    select a.user_id, a.type::text kind, a.outcome::text outcome, a.occurred_at
    from activities a join co c on c.id = a.company_id
    where a.deleted_at is null and a.source::text <> 'system' and (rep is null or a.user_id = rep)
  ), shift_rows as (
    select r.id, r.name,
      (select count(*) from steps s where s.owner_id = r.id and s.status = 'done' and shift_day(s.completed_at) = today) done,
      (select count(*) from open_steps s where s.owner_id = r.id and s.due_shift <= today) still_due,
      (select count(*) from open_steps s where s.owner_id = r.id and s.late) overdue,
      (select count(*) from acts a where a.user_id = r.id and a.kind = 'call' and shift_day(a.occurred_at) = today) calls,
      (select count(*) from acts a where a.user_id = r.id and a.kind = 'call' and a.outcome = 'connected' and shift_day(a.occurred_at) = today) connected,
      (select count(*) from acts a where a.user_id = r.id and a.kind = 'samples_sent' and shift_day(a.occurred_at) = today) samples,
      (select count(*) from dialer_leads l where l.owner_id = r.id and shift_day(l.captured_at) = today) dialer,
      (select max(a.occurred_at) from acts a where a.user_id = r.id) last_log
    from reps r
  ), stage_rows as (
    select r.id, r.name,
      (select jsonb_object_agg(k.stage, k.n) from (
        select c.lead_stage::text stage, count(*) n from live c
        where c.owner_id = r.id and c.lifecycle <> 'nurture'
          and not exists (select from deals d where d.company_id = c.id and crm_private.needs_deal_step(d))
        group by 1) k) leads,
      (select count(*) from open_jobs j where j.owner_id = r.id and j.stage = 'plans_received') plans,
      (select count(*) from open_jobs j where j.owner_id = r.id and j.stage = 'price_sent') price,
      (select count(*) from unpaid j where j.owner_id = r.id) won_unpaid,
      (select coalesce(sum(deal_value(j::deals)), 0) from deals j where j.id in (select id from open_jobs o where o.owner_id = r.id)) open_value
    from reps r
  ), funnel_rows as (
    select r.id, r.name,
      (select count(*) from co c where c.owner_id = r.id and (c.samples_sent_at at time zone 'Asia/Karachi')::date >= d1 and (c.samples_sent_at at time zone 'Asia/Karachi')::date < d2) samples,
      (select count(*) from jobs j where j.owner_id = r.id and j.plans_day >= d1 and j.plans_day < d2) plans,
      (select count(*) from jobs j where j.owner_id = r.id and j.price_day >= d1 and j.price_day < d2) price,
      (select count(*) from jobs j where j.seller = r.id and j.stage = 'won' and j.won_day >= d1 and j.won_day < d2) won,
      (select coalesce(sum(amount), 0) from paid x where x.seller = r.id) paid,
      -- Commission is by calendar month on all checked money, whatever the campaign filter says.
      (select coalesce(sum(m.estimated_pkr), 0) from generate_series(d1::timestamp, (d2 - 1)::timestamp, interval '1 month') g
        cross join lateral monthly_commission(r.id, g::date) m) commission_pkr,
      (select m.checked from monthly_commission(r.id, d1) m) month_paid,
      coalesce((select t.on_time from timing t where t.owner_id = r.id), 0) on_time,
      coalesce((select t.counted from timing t where t.owner_id = r.id), 0) counted,
      (select count(*) from open_steps s where s.owner_id = r.id and s.late) overdue
    from reps r
  ), touch as (
    select j.id, coalesce((select max(a.occurred_at) from activities a where a.deal_id = j.id and a.deleted_at is null and a.source::text <> 'system'),
      j.price_sent_at, j.plans_received_at) last_touch
    from mine j where j.stage in ('plans_received', 'price_sent')
  ), attn as (
    select 'payments' kind, pay.id::text as key, j.company_id, j.name, u.full_name owner, pay.amount, null::date as day, null::int as days, pay.id as payment, pay.created_at as sort_at
      from payments pay join mine j on j.id = pay.deal_id left join users u on u.id = j.owner_id where pay.verified_at is null
    union all
    select 'bid_no_price', j.id::text, j.company_id, j.name, u.full_name, null, j.bid_due_date, null, null, j.bid_due_date::timestamptz
      from open_jobs j left join users u on u.id = j.owner_id
      where j.stage = 'plans_received' and j.bid_due_date - (moment at time zone j.timezone)::date between 0 and 5
    union all
    select 'price_not_chased', j.id::text, j.company_id, j.name, u.full_name, null, null, extract(day from moment - t.last_touch)::int, null, t.last_touch
      from open_jobs j join touch t on t.id = j.id left join users u on u.id = j.owner_id
      where j.stage = 'price_sent' and moment - t.last_touch >= interval '3 days'
    union all
    select 'won_unpaid', j.id::text, j.company_id, j.name, u.full_name, j.owed, null, extract(day from moment - j.won_at)::int, null, j.won_at
      from unpaid j left join users u on u.id = j.owner_id where moment - j.won_at >= interval '7 days'
    union all
    select 'awaiting_late', c.id::text, c.id, c.name, u.full_name, null, c.awaiting_expected_date, w.n, null, c.awaiting_expected_date::timestamptz
      from live c left join users u on u.id = c.owner_id
      cross join lateral (select count(*)::int n from generate_series(c.awaiting_expected_date + 1, pkt, interval '1 day') g where extract(isodow from g) < 6) w
      where c.lifecycle <> 'nurture' and c.lead_stage = 'awaiting_project' and c.awaiting_expected_date is not null and w.n >= 10
        and not exists (select from deals d where d.company_id = c.id and crm_private.needs_deal_step(d))
    union all
    select 'no_next_step', n.key, n.company_id, n.name, u.full_name, null, null, null, null, null
      from (
        select c.id::text key, c.id company_id, null::uuid deal_id, c.name, c.owner_id from live c
          where not exists (select from deals d where d.company_id = c.id and crm_private.needs_deal_step(d))
        union all
        select j.id::text, j.company_id, j.id, j.name, j.owner_id from mine j
          where j.stage in ('plans_received', 'price_sent') or (j.stage = 'won' and j.payment_status in ('awaiting', 'partly_paid'))
      ) n left join users u on u.id = n.owner_id
      where not exists (select from followups f where f.company_id = n.company_id and f.deal_id is not distinct from n.deal_id and f.status = 'open' and not f.is_triage)
    union all
    select 'job_idle', j.id::text, j.company_id, j.name, u.full_name, null, null, extract(day from moment - t.last_touch)::int, null, t.last_touch
      from open_jobs j join touch t on t.id = j.id left join users u on u.id = j.owner_id where moment - t.last_touch >= interval '14 days'
    union all
    select 'snoozed', s.id::text, s.company_id, coalesce(d.name, c.name), u.full_name, null, s.due_shift, s.snooze_count, null, s.due_shift::timestamptz
      from open_steps s join live c on c.id = s.company_id left join deals d on d.id = s.deal_id left join users u on u.id = s.owner_id
      where s.snooze_count >= coalesce((cfg->>'snooze_warning_count')::int, 3)
  ), closest as (
    select j.id, j.company_id, j.name, j.company, u.full_name owner, j.stage::text stage, deal_value(dd) value, j.price_amount is null estimate,
      j.bid_due_date, j.bid_due_date - (moment at time zone j.timezone)::date days_left,
      f.channel next_channel, f.purpose next_purpose, f.due next_due, f.due_at next_at, coalesce(f.late, false) next_late,
      t.last_touch, s.score
    from open_jobs j join deals dd on dd.id = j.id join deal_scores s on s.id = j.id join touch t on t.id = j.id
    left join users u on u.id = j.owner_id
    left join lateral crm_private.open_step(j.company_id, j.id) f on true
    order by s.score desc, j.bid_due_date nulls last, j.name limit 8
  )
  select jsonb_build_object(
    'at', moment, 'shift', today, 'today', pkt,
    'period', jsonb_build_object('key', period, 'from', d1, 'to', d2 - 1),
    'targets', cfg->'team_daily_targets',
    'reps', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name) order by u.full_name) from users u
      where (u.is_active and u.role = 'bde') or exists (select from companies c where c.owner_id = u.id and c.deleted_at is null)), '[]'),
    'strip', jsonb_build_object(
      'paid', (select coalesce(sum(amount), 0) from paid),
      'paid_estimating', (select coalesce(sum(amount), 0) from paid where campaign = 'estimating'),
      'paid_design', (select coalesce(sum(amount), 0) from paid where campaign = 'design'),
      -- The month's money target from Settings: the team's, or the campaign's when one is picked.
      -- Empty until an admin sets one (decision 93). A quarter or custom period has no target.
      -- With one BDE picked it is that BDE's own target (all campaigns only).
      'target', case when period in ('month', 'last_month') and rep is null then
        (select t.revenue_usd from targets t where t.month = d1 and t.user_id is null and t.campaign is not distinct from camp)
        when period in ('month', 'last_month') and camp is null then
        (select t.revenue_usd from targets t where t.month = d1 and t.user_id = rep and t.campaign is null) end,
      'unpaid', (select coalesce(sum(owed), 0) from unpaid),
      'unpaid_jobs', (select count(*) from unpaid),
      'unpaid_late', (select count(*) from unpaid where moment - won_at >= interval '7 days'),
      'weighted', (select coalesce(sum(weighted_value(d)), 0) from deals d where d.id in (select id from open_jobs)),
      'open_jobs', (select count(*) from open_jobs),
      'plans', (select count(*) from mine where plans_day >= d1 and plans_day < d2),
      'plans_before', (select count(*) from mine where plans_day >= prev1 and plans_day < prev2),
      'won', (select count(*) from jobs j where (rep is null or j.seller = rep) and j.stage = 'won' and j.won_day >= d1 and j.won_day < d2),
      'on_time', (select coalesce(sum(on_time), 0) from timing),
      'counted', (select coalesce(sum(counted), 0) from timing),
      'overdue', (select count(*) from open_steps where late)),
    'shift_rows', coalesce((select jsonb_agg(to_jsonb(x) order by x.name) from shift_rows x), '[]'),
    'stage_rows', coalesce((select jsonb_agg(to_jsonb(x) order by x.name) from stage_rows x), '[]'),
    'funnel_rows', coalesce((select jsonb_agg(to_jsonb(x) order by x.name) from funnel_rows x), '[]'),
    'commission_rule', (select to_jsonb(r) from (select mode, threshold_usd from commission_rules where effective_from < d2 order by effective_from desc, campaign nulls first limit 1) r),
    'attention', coalesce((select jsonb_object_agg(g.kind, g.body) from (
      select kind, jsonb_build_object('count', count(*),
        'rows', coalesce(jsonb_agg(to_jsonb(a) - 'kind' - 'sort_at' order by a.sort_at nulls last, a.name) filter (where a.place <= coalesce((p->>'flags')::int, 5)), '[]')) body
      from (select *, row_number() over (partition by kind order by sort_at nulls last, name) place from attn) a group by kind) g), '{}'),
    'closest', coalesce((select jsonb_agg(to_jsonb(c) order by c.score desc, c.bid_due_date nulls last, c.name) from closest c), '[]')
  ) into result;
  return result;
end $$;
revoke all on function admin_home(jsonb) from public, anon;
grant execute on function admin_home(jsonb) to authenticated;
