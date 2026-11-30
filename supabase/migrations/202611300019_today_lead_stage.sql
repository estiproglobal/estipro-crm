-- Stage 6B, part 3: Today's queue shows the lead stage (decision 31) and whether a won job was delivered,
-- so each row can say what the call is for. Same function as 202611250013 otherwise.
create or replace function today_dashboard() returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare rep uuid=auth.uid();moment timestamptz=now();day_key date=shift_day(moment);
 month_start date=date_trunc('month',moment at time zone 'Asia/Karachi')::date;
 month_end date=(month_start+interval '1 month')::date;result jsonb;
begin
 if crm_private.my_role() is null then raise exception 'Sign in again';end if;
 with active_companies as (select * from companies where deleted_at is null and lifecycle not in ('not_a_fit','do_not_contact')),
 tasks as (
 select f.id,f.company_id,f.deal_id,c.name,c.city,c.state,c.timezone,c.temperature,coalesce(c.calling_window,s.values_json->'calling_window') calling_window,c.campaigns,
 d.campaign deal_campaign,coalesce(d.stage::text,case when c.lifecycle in ('nurture','not_a_fit','do_not_contact') then c.lifecycle::text else c.lead_stage::text end) stage,d.delivered_at,d.payment_terms::text payment_terms,d.name job,d.price_amount,d.bid_due_date,
 coalesce(nullif(trim(concat_ws(' ',person.first_name,person.last_name)),''),'No contact') contact_name,person.title,
 f.channel,f.purpose,f.due_at,f.due_date,f.status,f.completed_at,f.is_triage,coalesce(f.due_date,shift_day(f.due_at)) due_shift,
 ca.name cadence,f.cadence_step
 from followups f join active_companies c on c.id=f.company_id cross join settings s left join deals d on d.id=f.deal_id
 left join cadence_runs cr on cr.id=f.cadence_run_id left join cadences ca on ca.id=cr.cadence_id
 left join lateral(select p.first_name,p.last_name,p.title from contacts p where p.company_id=c.id and p.deleted_at is null order by (p.id=d.primary_contact_id) desc nulls last,p.is_decision_maker desc nulls last,p.created_at,p.id limit 1) person on true
 where f.owner_id=rep and (f.status='done' and shift_day(f.completed_at)=day_key or f.status='open' and coalesce(f.due_date,shift_day(f.due_at))<=day_key and not exists(select from payments p where p.deal_id=f.deal_id and p.verified_at is null))
 ), month_entries as (select d.campaign,p.* from payments p join deals d on d.id=p.deal_id where d.won_by=rep and p.received_at>=month_start and p.received_at<month_end),
 scopes as (
 select distinct on (campaign) campaign,mode,threshold_usd,step_usd,step_pkr,base_pkr from commission_rules
 where effective_from<month_end order by campaign,effective_from desc
 ), lines as (
 select s.*,coalesce((select sum(p.amount) from month_entries p where p.verified_at is not null and (s.campaign is null or p.campaign=s.campaign)),0) paid
 from scopes s where mode=(select mode from commission_rules where effective_from<month_end order by effective_from desc limit 1) and ((mode='combined')=(campaign is null))
 ), needs as (
 select c.id company_id,null::uuid deal_id,c.name from active_companies c where c.owner_id=rep and not exists(select from deals d where d.company_id=c.id and crm_private.needs_deal_step(d))
 union all select c.id,d.id,c.name||' / '||d.name from deals d join active_companies c on c.id=d.company_id where d.owner_id=rep and crm_private.needs_deal_step(d)
 )
 select jsonb_build_object('at',moment,'shift',day_key,'cutoff',s.values_json->>'shift_day_cutoff','window',s.values_json->'calling_window',
 'rows',coalesce((select jsonb_agg(to_jsonb(t) order by due_shift,name,id) from tasks t),'[]'),
 'samples_target',coalesce((u.daily_targets->>'samples')::int,(s.values_json->'team_daily_targets'->>'samples')::int),
 'calls',(select count(*) from activities where user_id=rep and deleted_at is null and type='call' and shift_day(occurred_at)=day_key),
 'connected',(select count(*) from activities where user_id=rep and deleted_at is null and type='call' and outcome='connected' and shift_day(occurred_at)=day_key),
 'samples',(select count(*) from activities where user_id=rep and deleted_at is null and type='samples_sent' and shift_day(occurred_at)=day_key),
 'plans',(select count(*) from deals d where owner_id=rep and deleted_at is null and (plans_received_at at time zone 'Asia/Karachi')::date>=month_start and (plans_received_at at time zone 'Asia/Karachi')::date<month_end),
 'week_plans',(select count(*) from deals where owner_id=rep and deleted_at is null and shift_day(plans_received_at) between date_trunc('week',day_key)::date and day_key),
 'bids',coalesce((select jsonb_agg(to_jsonb(b) order by days_left,job) from (select c.id company_id,c.name,d.id,d.name job,d.stage,d.bid_due_date,d.bid_due_date-(moment at time zone c.timezone)::date days_left
 from deals d join active_companies c on c.id=d.company_id where d.owner_id=rep and d.deleted_at is null and d.stage in ('plans_received','price_sent') and d.bid_due_date-(moment at time zone c.timezone)::date between 0 and 7) b),'[]'),
 'untagged',coalesce((select jsonb_agg(to_jsonb(x) order by occurred desc) from (
 select a.id,a.company_id,c.name,a.occurred_at occurred,a.duration_sec,false unmatched from activities a join active_companies c on c.id=a.company_id where a.user_id=rep and c.owner_id=rep and a.type='call' and a.source='mightycall' and a.outcome is null and a.deleted_at is null
 union all select e.id,null,e.remote_phone,e.received_at,null,true from call_events e where e.owner_id=rep and e.activity_id is null and e.remote_phone is not null) x),'[]'),
 'needs',coalesce((select jsonb_agg(to_jsonb(n) order by name) from needs n where not exists(select from followups f where f.company_id=n.company_id and f.deal_id is not distinct from n.deal_id and f.status='open' and not f.is_triage)),'[]'),
 'month',(select to_jsonb(m) from monthly_commission(rep,month_start) m),
 'rules',coalesce((select jsonb_agg(to_jsonb(l)) from lines l),'[]'),
 'outstanding',(select coalesce(sum(greatest(0,d.won_amount-d.amount_paid)),0) from deals d where d.won_by=rep and d.stage='won' and d.deleted_at is null and d.payment_status in ('awaiting','partly_paid') and (d.won_at at time zone 'Asia/Karachi')::date>=month_start and (d.won_at at time zone 'Asia/Karachi')::date<month_end))
 into result from settings s cross join users u where u.id=rep;
 return result;
end $$;
-- Triage replaces exactly the placeholder the rep saw, or creates a genuinely missing reminder.
