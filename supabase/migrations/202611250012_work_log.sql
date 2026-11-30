create function cadence_plan(task uuid) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare f followups;r record;step jsonb;upcoming jsonb;steps jsonb;zone text;today date;
begin
 select * into f from followups where id=task and status='open';
 if not found or crm_private.my_role() is null or not crm_private.can_edit_company(f.company_id) then return null;end if;
 select timezone into zone from companies where id=f.company_id;today=(now() at time zone zone)::date;
 select cr.*,c.key,c.name,c.steps definition into r from cadence_runs cr join cadences c on cr.cadence_id=c.id where cr.id=f.cadence_run_id and cr.status='active';
 if found then
  select coalesce(jsonb_agg(s||jsonb_build_object('index',i) order by i),'[]') into steps from
  (select i,crm_private.cadence_step(r.id,i) s from generate_series(greatest(0,r.current_step-4),greatest(jsonb_array_length(r.definition),r.current_step+2)) i) seq where s is not null;
  upcoming=crm_private.cadence_step(r.id,r.current_step+1);
  if upcoming is null and r.key in ('lost','samples') then upcoming=jsonb_build_object('date',next_weekday(today+30),'channel','call','purpose','Ask about upcoming bids');end if;
  step=jsonb_build_object('name',r.name,'key',r.key,'index',r.current_step,'steps',steps);
 else step='{}';end if;
 return step||jsonb_build_object('suggestion',coalesce(upcoming,jsonb_build_object('channel',f.channel,'purpose',f.purpose,'date',next_weekday(today+1))),'tomorrow',today+1);
end $$;
create function log_templates() returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'channel',channel,'subject',subject,'body',body) order by name),'[]') from templates where is_active
$$;
create function record_work(cid uuid) returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
 select jsonb_build_object('tasks',coalesce((select jsonb_agg(to_jsonb(t) order by due,id) from (
 select f.id,f.deal_id,coalesce(d.name,'Company follow-up') name,coalesce(f.due_date,shift_day(f.due_at)) due,f.due_at,f.channel,f.purpose,f.snooze_count,f.updated_at revision,cadence_plan(f.id) plan,d.bid_due_date,d.decision_due_date,d.stage,d.price_amount,d.delivery_date,case when d.bid_due_date is not null then d.bid_due_date-case extract(isodow from d.bid_due_date)::int when 1 then 3 when 7 then 2 else 1 end end bid_eve,
 exists(select from payments p where p.deal_id=f.deal_id and p.verified_at is null) pending_payment
 from followups f left join deals d on d.id=f.deal_id where f.company_id=cid and f.status='open') t),'[]'),
 'templates',log_templates(),
 'history',coalesce((select jsonb_agg(to_jsonb(e) order by e.at desc) from (
 select a.id,a.occurred_at as at,a.type::text kind,coalesce(a.subject,case when a.type='stage_change' then 'Moved to '||replace(a.meta->>'to_stage','_',' ') end,initcap(replace(a.type::text,'_',' '))) title,a.body,a.outcome,a.duration_sec,a.source::text source,u.full_name author,d.name job,shift_day(a.occurred_at) as day,false pinned
 from activities a left join users u on u.id=a.user_id left join deals d on d.id=a.deal_id where a.company_id=cid
 union all select cm.id,cm.created_at,case when u.role in ('admin','manager') then 'redline' else 'note' end,case when u.role in ('admin','manager') then 'Redline' else 'Comment' end,cm.body,null,null,'manual',u.full_name,d.name,shift_day(cm.created_at),cm.resolved_at is null and u.role in ('admin','manager')
 from comments cm left join users u on u.id=cm.author_id left join deals d on d.id=cm.deal_id where cm.company_id=cid
 union all select p.id,p.created_at,'payment','Payment '||case when p.verified_at is null then 'reported' else 'verified' end,'$'||p.amount::text,null,null,'manual',u.full_name,d.name,shift_day(p.created_at),false from payments p join deals d on d.id=p.deal_id left join users u on u.id=p.recorded_by where d.company_id=cid
 union all select ev.id,ev.at,'system','Deal reassigned',coalesce(u.full_name,'Pool'),null,null,'system',null,d.name,shift_day(ev.at),false from deal_events ev join deals d on d.id=ev.deal_id left join users u on u.id=ev.owner_after where d.company_id=cid and ev.kind='reassigned'
 ) e),'[]')) from companies where id=cid
$$;
create table crm_private.log_receipts(token uuid primary key,author uuid not null,task uuid not null,activity uuid);
create function submit_work(mode text,p jsonb) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare f followups;c companies;d deals;cr cadence_runs;ck text;idx int;run uuid;next_tpl uuid;
cid uuid=(p->>'company')::uuid;tid uuid=(p->>'task')::uuid;request_token uuid=(p->>'token')::uuid;person uuid=(p->>'contact')::uuid;
act uuid;day date=(p->>'date')::date;ch channel=(p->>'channel')::channel;purpose text=trim(p->>'purpose');kind activity_type=(p->>'type')::activity_type;
outcome call_outcome=(p->>'outcome')::call_outcome;stamp timestamptz;local_stamp timestamp;sets uuid[];prior crm_private.log_receipts;suggestion jsonb;new_decision date=(p->>'decision')::date;
begin
 if crm_private.my_role() is null or not crm_private.can_edit_company(cid) then raise exception 'This record is read-only';end if;
 select * into strict c from companies where id=cid and deleted_at is null for update;
 if c.lifecycle in ('not_a_fit','do_not_contact') then raise exception 'This company is closed';end if;
 if request_token is null then raise exception 'Refresh the record and try again';end if;
 select * into prior from crm_private.log_receipts where log_receipts.token=request_token;
 if found then if prior.task=tid and prior.author=auth.uid() then return prior.activity; end if;raise exception 'Refresh this record';end if;
 select * into f from followups where id=tid and company_id=cid and status='open' for update;
 if not found or f.updated_at is distinct from (p->>'revision')::timestamptz then raise exception 'This follow-up changed. Refresh the record before logging.';end if;
 if exists(select from payments where deal_id=f.deal_id and verified_at is null) then raise exception 'Wait for payment verification before following up';end if;
 if f.deal_id is not null then select * into strict d from deals where id=f.deal_id;end if;
 if day is null then raise exception 'Choose the next follow-up date';end if;
 if nullif(p->>'time','') is not null then
  local_stamp=day+(p->>'time')::time;stamp=local_stamp at time zone c.timezone;
  if stamp at time zone c.timezone<>local_stamp then raise exception 'This local time falls in the daylight saving change';end if;
 end if;
 if (stamp is not null and stamp<=now()) or (stamp is null and day<shift_day(now())) then raise exception 'Choose a future follow-up';end if;
 if mode='snooze' then
  update followups set due_date=case when stamp is null then day end,due_at=stamp,snooze_count=snooze_count+1 where id=f.id;
 elsif mode='log' then
  if kind is null or kind not in ('call','email','text','note','meeting','samples_sent') or ch is null or nullif(purpose,'') is null then raise exception 'Choose an activity, next channel and purpose';end if;
  if kind='call' and outcome is null then raise exception 'Pick a call outcome';end if;
  if kind in ('note','text','email','meeting') and nullif(trim(p->>'body'),'') is null then raise exception 'Enter the activity details';end if;
  if person is not null and not exists(select from contacts where id=person and company_id=cid and deleted_at is null) then raise exception 'Choose a contact at this company';end if;
  select array(select jsonb_array_elements_text(p->'samples')::uuid) into sets;
  if kind='samples_sent' and (cardinality(sets)=0 or exists(select from unnest(sets) s where not exists(select from sample_sets where id=s and is_active))) then raise exception 'Choose the sample sets that were sent';end if;
  if d.stage='price_sent' and d.bid_due_date<(now() at time zone c.timezone)::date and coalesce(d.decision_due_date,d.bid_due_date)<(now() at time zone c.timezone)::date then
   if new_decision is null or new_decision<(now() at time zone c.timezone)::date then raise exception 'Set a new decision date for this past bid';end if;
   update deals set decision_due_date=new_decision where id=d.id;
  end if;
  insert into activities(company_id,deal_id,contact_id,type,direction,outcome,subject,body,duration_sec,sample_set_ids)
  values(cid,case when kind<>'samples_sent' then f.deal_id end,person,kind,case when kind='note' then 'internal'::activity_direction else 'outbound' end,case when kind='call' then outcome::text end,nullif(trim(p->>'subject'),''),nullif(trim(p->>'body'),''),(p->>'duration')::int,case when kind='samples_sent' then sets end) returning id into act;
  update followups set status='done',completed_at=now(),completed_by=auth.uid(),completed_activity_id=act where id=tid;
  select * into cr from cadence_runs where id=f.cadence_run_id and status='active' for update;
  if found and not(kind='samples_sent' and f.deal_id is null) then
   select key into ck from cadences where id=cr.cadence_id;idx=cr.current_step+1;suggestion=crm_private.cadence_step(cr.id,idx);
   if suggestion is null then
    update cadence_runs set status='finished' where id=cr.id;
    if ck in ('samples','lost') then update companies set lifecycle='nurture',nurture_reason=coalesce(nurture_reason,'Completed follow-up cadence') where id=cid;end if;
    if ck='payment' then insert into notifications(user_id,type,title,body,link) select manager_id,'payment_chase','Payment follow-up needs review',c.name,'/crm#companies/'||cid from users where id=c.owner_id and manager_id is not null;end if;
   else run=cr.id;update cadence_runs set current_step=idx where id=run;
    select id into next_tpl from templates where name=suggestion->>'template_key' and is_active limit 1;
   end if;
  end if;
  insert into followups(company_id,deal_id,channel,purpose,due_date,due_at,cadence_run_id,cadence_step,template_id)
  values(cid,f.deal_id,ch,purpose,case when stamp is null then day end,stamp,run,case when run is not null then idx end,next_tpl);
 else raise exception 'Unknown logging action';end if;
 insert into crm_private.log_receipts values(request_token,auth.uid(),tid,act);
 return act;
end $$;
create function crm_private.warn_snooze() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare cap int;
begin
 select coalesce((values_json->>'snooze_warning_count')::int,3) into cap from settings;
 if new.snooze_count>=cap and old.snooze_count<cap then insert into notifications(user_id,type,title,body,link) select manager_id,'snooze_review','Repeatedly snoozed follow-up',new.purpose,'/crm#companies/'||new.company_id from users where id=new.owner_id and manager_id is not null;end if;
 return null;
end $$;
create trigger warn_snooze after update of snooze_count on followups for each row execute function crm_private.warn_snooze();
revoke all on function crm_private.warn_snooze(),cadence_plan(uuid),record_work(uuid),log_templates(),submit_work(text,jsonb) from public,anon;
grant execute on function cadence_plan(uuid),record_work(uuid),log_templates(),submit_work(text,jsonb) to authenticated;
alter function company_detail(uuid) rename to company_base_detail;
create function company_detail(company uuid) returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
 select company_base_detail(company)||record_work(company)
$$;
revoke all on function company_detail(uuid) from public,anon;
grant execute on function company_detail(uuid) to authenticated;
create function start_selected_cadence(p jsonb) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare cid uuid;f record;matched boolean;k text=p->>'value';
begin
 if not coalesce(crm_private.is_manager(),false) then raise exception 'A manager must start a shared cadence';end if;
 if not exists(select from cadences where key=k and is_active) then raise exception 'Choose an active cadence';end if;
 for cid in select distinct value::uuid from jsonb_array_elements_text(p->'ids') order by 1 loop
  perform 1 from companies where id=cid and deleted_at is null and lifecycle not in ('not_a_fit','do_not_contact') for update;
  if not found then raise exception 'Choose open companies';end if;
  matched=false;
  for f in select fu.deal_id from followups fu left join deals d on d.id=fu.deal_id where fu.company_id=cid and fu.status='open' and
   ((fu.deal_id is null and k in ('samples','nurture','lost','next')) or (k='price' and d.stage='price_sent') or (k='design' and d.campaign='design' and d.stage='plans_received') or (k='payment' and d.stage='won')) loop
   perform crm_private.begin_cadence(cid,f.deal_id,k,now());matched=true;
  end loop;
  if not matched then raise exception 'A selected company has no follow-up that fits this cadence';end if;
 end loop;
end $$;
alter function company_directory() rename to company_base_directory;
create function company_directory() returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
 select company_base_directory()||jsonb_build_object('cadences',coalesce((select jsonb_agg(jsonb_build_object('key',key,'name',name) order by name) from cadences where is_active),'[]'))
$$;
create function crm_private.owner_entry() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 insert into activities(company_id,type,source,direction,subject,body) values(new.id,'system','system','internal','Company reassigned',coalesce((select full_name from users where id=new.owner_id),'Pool'));return null;
end $$;
create trigger owner_entry after update of owner_id on companies for each row when (old.owner_id is distinct from new.owner_id) execute function crm_private.owner_entry();
revoke all on function company_directory(),start_selected_cadence(jsonb),crm_private.owner_entry() from public,anon;
grant execute on function company_directory(),start_selected_cadence(jsonb) to authenticated;
