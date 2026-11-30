-- Read one signed-in rep's shift, including payments credited to that rep after reassignment.
alter table call_events add column owner_id uuid references users, add column remote_phone text;
create index open_callback_times on followups(owner_id,due_at) where status='open' and due_at is not null;
create index unfiled_calls on call_events(owner_id,received_at) where activity_id is null and remote_phone is not null;
create function today_dashboard() returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare rep uuid=auth.uid();moment timestamptz=now();day_key date=shift_day(moment);
 month_start date=date_trunc('month',moment at time zone 'Asia/Karachi')::date;
 month_end date=(month_start+interval '1 month')::date;result jsonb;
begin
 if crm_private.my_role() is null then raise exception 'Sign in again';end if;
 with active_companies as (select * from companies where deleted_at is null and lifecycle not in ('not_a_fit','do_not_contact')),
 tasks as (
 select f.id,f.company_id,f.deal_id,c.name,c.city,c.state,c.timezone,c.temperature,coalesce(c.calling_window,s.values_json->'calling_window') calling_window,c.campaigns,
 d.campaign deal_campaign,coalesce(d.stage::text,c.lifecycle::text) stage,d.name job,d.price_amount,d.bid_due_date,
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
create function set_triage_step(p jsonb) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare c companies;d deals;f followups;job uuid=(p->>'deal')::uuid;day_key date=(p->>'date')::date;via channel=(p->>'channel')::channel;why text=trim(p->>'purpose');
begin
 if crm_private.my_role() is null then raise exception 'Sign in again';end if;
 select * into strict c from companies where id=(p->>'company')::uuid and deleted_at is null and lifecycle not in ('not_a_fit','do_not_contact') for update;
 if job is null then
  if c.owner_id is distinct from auth.uid() or exists(select from deals j where j.company_id=c.id and crm_private.needs_deal_step(j)) then raise exception 'Choose your own active record';end if;
 else
  select * into strict d from deals where id=job and company_id=c.id and owner_id=auth.uid() and crm_private.needs_deal_step(deals) for update;
 end if;
 if day_key is null or day_key<shift_day(now()) or via is null or nullif(why,'') is null then raise exception 'Choose a date, channel and purpose';end if;
 select * into f from followups where company_id=c.id and deal_id is not distinct from job and status='open' for update;
 if not found then insert into followups(company_id,deal_id,channel,purpose,due_date) values(c.id,job,via,why,day_key);
 elsif f.is_triage then update followups set is_triage=false,channel=via,purpose=why,due_at=null,due_date=day_key where id=f.id;
 else raise exception 'A follow-up is already scheduled';end if;
end $$;
create function tag_shift_call(p jsonb) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare rep uuid=auth.uid();cid uuid=(p->>'company')::uuid;key uuid=(p->>'id')::uuid;result call_outcome=(p->>'outcome')::call_outcome;e call_events;aid uuid;
begin
 if crm_private.my_role() is null or result is null then raise exception 'Choose a call outcome';end if;
 perform 1 from companies where id=cid and owner_id=rep and deleted_at is null for update;
 if not found then raise exception 'Choose one of your companies';end if;
 if (p->>'unmatched')::boolean then
  select * into strict e from call_events where id=key and owner_id=rep and remote_phone is not null for update;
  if e.activity_id is not null then raise exception 'This call was already filed';end if;
  insert into activities(company_id,user_id,type,source,occurred_at,outcome,external_id) values(cid,rep,'call','mightycall',e.received_at,result::text,coalesce(e.call_id,e.id::text)) returning id into aid;
  update call_events set activity_id=aid,processed_at=now() where id=e.id;
 else
  update activities set outcome=result::text where id=key and company_id=cid and user_id=rep and type='call' and source='mightycall' and outcome is null and deleted_at is null;
  if not found then raise exception 'This call is already tagged or unavailable';end if;
 end if;
end $$;
revoke all on function today_dashboard(),set_triage_step(jsonb),tag_shift_call(jsonb) from public,anon;
grant execute on function today_dashboard(),set_triage_step(jsonb),tag_shift_call(jsonb) to authenticated;
create function shift_item(task uuid) returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
 select jsonb_build_object('company',to_jsonb(c),'detail',company_detail(c.id),
 'samples',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from sample_sets where is_active),'[]'),
 'script',(select body from templates where channel='call' and is_active and (stage_tag=coalesce(d.stage::text,c.lifecycle::text) or stage_tag is null) order by (stage_tag is not null) desc,name limit 1))
 from followups f join company_stages c on c.id=f.company_id left join deals d on d.id=f.deal_id where f.id=task and f.owner_id=auth.uid() and f.status='open'
 and c.lifecycle not in ('do_not_contact','not_a_fit') and not exists(select from payments p where p.deal_id=f.deal_id and p.verified_at is null)
$$;
revoke all on function shift_item(uuid) from public,anon;
grant execute on function shift_item(uuid) to authenticated;
