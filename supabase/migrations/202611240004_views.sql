create view company_stages with (security_invoker=true) as
 select c.*, coalesce((select d.stage::text from deals d where d.company_id=c.id and d.deleted_at is null and d.stage in ('plans_received','price_sent') order by d.stage desc limit 1),c.lifecycle::text) display_stage from companies c where c.deleted_at is null;

create view today_queue with (security_invoker=true) as
 select f.*, c.name, c.timezone, c.temperature, c.lifecycle,
   overdue(f.due_date,f.due_at,now()) is_overdue,
   f.due_at is not null and now()>=f.due_at+interval '15 minutes' is_late,
   callable_now(now(),c.timezone,c.calling_window) is_callable,
   coalesce(f.due_date,shift_day(f.due_at)) due_shift
 from followups f join companies c on c.id=f.company_id
 where f.status='open' and c.deleted_at is null and c.lifecycle not in ('do_not_contact','not_a_fit')
 and coalesce(f.due_date,shift_day(f.due_at))<=shift_day(now())
 and not exists(select from payments p where p.deal_id=f.deal_id and p.verified_at is null);

create view deal_scores with (security_invoker=true) as
 with differences as (
   select d.id,d.stage,c.temperature,c.lifecycle,
    d.bid_due_date-(now() at time zone c.timezone)::date days_left,
    now()-coalesce(touch.last_touch,d.plans_received_at) idle,
    now()-touch.last_inbound since_inbound,
    exists(select from followups f where f.deal_id=d.id and f.status='open' and overdue(f.due_date,f.due_at,now())) late
   from deals d join companies c on c.id=d.company_id
   left join lateral (select max(occurred_at) last_touch,
     max(occurred_at) filter(where outcome='connected' or direction='inbound') last_inbound
     from activities a where a.deal_id=d.id and a.deleted_at is null and a.source<>'system') touch on true
   where d.stage in ('plans_received','price_sent') and d.deleted_at is null
 ), signals as (
   select id,case when stage='price_sent' then 50 else 30 end base,
    case when since_inbound<=interval '3 days' then 15 when since_inbound<=interval '7 days' then 8 else 0 end reply,
    case when idle>=interval '14 days' then -20 when idle>=interval '7 days' then -10 else 0 end inactivity,
    case when days_left<0 then -25 when stage='price_sent' and days_left<=3 then 15 when stage='price_sent' and days_left<=7 then 8 else 0 end bid,
    case when lifecycle='client' then 10 else 0 end repeat_client,
    case temperature when 'hot' then 8 when 'cold' then -8 else 0 end heat,
    case when late then -10 else 0 end overdue_points from differences
 ), scores as (
   select id,least(100,greatest(0,base+reply+inactivity+bid+repeat_client+heat+overdue_points)) score,to_jsonb(s)-'id' reasons from signals s
 )
 select *,case when score>=70 then 'High' when score>=45 then 'Medium' else 'Low' end label from scores;

create view pipeline_movement with (security_invoker=true) as
 select deal_id,at,case kind when 'created' then 'New' when 'lost' then 'Lost' when 'won' then 'Won' when 'reopened' then 'Reopened' else 'Re-priced' end category,
  weighted_after-weighted_before change,owner_before,owner_after,campaign_before,campaign_after,weighted_before,weighted_after from deal_events;
create function crm_private.take_snapshot() returns void language sql security definer set search_path=pg_catalog,public as $$
 insert into pipeline_snapshots(snapshot_date,owner_id,campaign,stage,deal_count,value,weighted_value)
 select shift_day(now()),d.owner_id,d.campaign,d.stage,count(*),sum(coalesce(d.price_amount,d.expected_value,(s.values_json->'default_deal_value'->>d.campaign::text)::numeric)),sum(weighted_value(d))
 from deals d cross join settings s where d.deleted_at is null and d.stage in ('price_sent','plans_received')
 group by d.owner_id,d.campaign,d.stage on conflict do nothing
$$;
create function monthly_commission(rep uuid, period_start date) returns table(checked numeric,pending numeric,estimated_pkr int) language sql stable security definer set search_path=pg_catalog,public as $$
 with entries as (
  select d.campaign,p.amount,p.verified_at from payments p join deals d on d.id=p.deal_id
   where d.won_by=rep and p.received_at>=date_trunc('month',period_start)::date and p.received_at<date_trunc('month',period_start)+interval '1 month'
 ), rule_mode as (
  select mode from commission_rules where effective_from < date_trunc('month',period_start)+interval '1 month' order by effective_from desc limit 1
 ), groups as (
  select case when (select mode from rule_mode)='per_campaign' then campaign end scope,
   sum(amount) filter(where verified_at is not null) cleared,sum(amount) filter(where verified_at is null) waiting from entries group by 1
 )
 select coalesce(sum(cleared),0),coalesce(sum(waiting),0),coalesce(sum(commission_pkr(coalesce(cleared,0),r.threshold_usd,r.base_pkr,r.step_usd,r.step_pkr)),0)::int from groups g
 left join lateral(select * from commission_rules where campaign is not distinct from g.scope and effective_from<date_trunc('month',period_start)+interval '1 month' order by effective_from desc limit 1) r on true
 having crm_private.my_role() is not null and (rep=auth.uid() or crm_private.is_manager())
$$;
-- Lock and complete the specific outstanding task. A stale retry never logs twice.
create function log_and_schedule(task uuid, kind activity_type, result text, notes text, next_channel channel, next_purpose text, next_date date, next_time timestamptz default null)
returns uuid language plpgsql security invoker set search_path=pg_catalog,public as $$
declare f followups; touch uuid;
begin
  select * into strict f from followups where id=task and status='open' for update;
  if exists(select from payments where deal_id=f.deal_id and verified_at is null) then raise exception 'Payment verification is pending'; end if;
  if num_nonnulls(next_date,next_time)<>1 or nullif(trim(next_purpose),'') is null then raise exception 'Choose the next step'; end if;
  if kind='call' and (result is null or result not in (select unnest(enum_range(null::call_outcome))::text)) then raise exception 'Choose a call outcome'; end if;
  insert into activities(company_id,deal_id,type,outcome,body) values(f.company_id,f.deal_id,kind,result,notes) returning id into touch;
  update followups set status='done',completed_at=now(),completed_by=auth.uid(),completed_activity_id=touch where id=f.id;
  insert into followups(company_id,deal_id,owner_id,channel,purpose,due_date,due_at) values(f.company_id,f.deal_id,f.owner_id,next_channel,next_purpose,next_date,next_time);
  return touch;
end $$;
revoke all on function monthly_commission(uuid,date),log_and_schedule(uuid,activity_type,text,text,channel,text,date,timestamptz) from public,anon;
grant execute on function monthly_commission(uuid,date),log_and_schedule(uuid,activity_type,text,text,channel,text,date,timestamptz) to authenticated;
grant select on company_stages,today_queue,deal_scores,pipeline_movement to authenticated;
revoke all on all functions in schema crm_private from public,anon,authenticated;
grant execute on function crm_private.my_role(),crm_private.is_manager(),crm_private.can_edit_company(uuid) to authenticated;
grant usage on schema crm_private to service_role;
grant execute on function crm_private.take_snapshot() to service_role;
