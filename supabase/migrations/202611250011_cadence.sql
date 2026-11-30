-- Step numbers start at zero and refer to the reminder currently on the record.
create unique index one_active_cadence on cadence_runs(company_id,coalesce(deal_id,'00000000-0000-0000-0000-000000000000'::uuid)) where status='active';
create function crm_private.bid_eve(bid date) returns date language sql immutable as $$
 select bid-case extract(isodow from bid)::int when 1 then 3 when 7 then 2 else 1 end
$$;
create function crm_private.cadence_step(run_id uuid,idx int) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare r record; entries jsonb; step jsonb; offset_n int; start_day date;
begin
 select cr.*,c.key,c.name,c.steps,co.timezone,d.bid_due_date into r from cadence_runs cr join cadences c on c.id=cr.cadence_id join companies co on co.id=cr.company_id left join deals d on d.id=cr.deal_id where cr.id=run_id;
 if not found or idx<0 then return null; end if;
 start_day=(r.started_at at time zone r.timezone)::date;
 select jsonb_agg(s||jsonb_build_object('date',target_day) order by target_day,i) into entries from (
 select s,i,next_weekday(start_day+(s->>'offset_days')::int) as target_day from jsonb_array_elements(r.steps) with ordinality a(s,i)
 union all select jsonb_build_object('channel','call','purpose','Check the decision before the bid','bid_eve',true),99,crm_private.bid_eve(r.bid_due_date) where r.key='price' and crm_private.bid_eve(r.bid_due_date)>=start_day
 ) ordered;
 step=entries->idx;
 if step is null and r.key in ('nurture','next') then
  offset_n=case when r.key='nurture' then (idx+1)*30 else 7+14*idx end;
  step=(case when r.key='nurture' then r.steps->(idx%2) else r.steps->1 end)||jsonb_build_object('date',next_weekday(start_day+offset_n),'offset_days',offset_n);
 end if;
 return step;
end $$;
create function crm_private.begin_cadence(cid uuid,did uuid,kind text,anchor timestamptz,replace_step boolean default true) returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare template uuid; run uuid; step jsonb;
begin
 perform 1 from companies where id=cid and deleted_at is null and lifecycle not in ('not_a_fit','do_not_contact') for update;
 if not found then return null;end if;
 select id into template from cadences where key=kind and is_active;
 if not found then return null;end if;
 update cadence_runs set status='stopped' where company_id=cid and deal_id is not distinct from did and status='active';
 insert into cadence_runs(cadence_id,company_id,deal_id,started_at,current_step) values(template,cid,did,anchor,0) returning id into run;
 step=crm_private.cadence_step(run,0);
 update followups set cadence_run_id=run,cadence_step=0,
 due_date=case when replace_step then (step->>'date')::date else due_date end,
 due_at=case when replace_step then null else due_at end,
 channel=case when replace_step then (step->>'channel')::channel else channel end,
 purpose=case when replace_step then step->>'purpose' else purpose end,
 template_id=(select id from templates where name=step->>'template_key' and is_active limit 1)
 where company_id=cid and deal_id is not distinct from did and status='open';
 return run;
end $$;
create function crm_private.attach_cadence() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare cr cadence_runs; step jsonb;
begin
 if new.status='open' and new.cadence_run_id is null then
  select * into cr from cadence_runs where company_id=new.company_id and deal_id is not distinct from new.deal_id and status='active';
  if found then new.cadence_run_id=cr.id;new.cadence_step=cr.current_step;step=crm_private.cadence_step(cr.id,cr.current_step);
   select id into new.template_id from templates where name=step->>'template_key' and is_active limit 1;
  end if;
 end if;
 return new;
end $$;
create trigger attach_cadence before insert on followups for each row execute function crm_private.attach_cadence();
create function crm_private.cadence_event() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare kind text;
begin
 if tg_table_name='activities' then
  if new.type='samples_sent' and not exists(select from deals d where d.company_id=new.company_id and crm_private.needs_deal_step(d)) then
   perform crm_private.begin_cadence(new.company_id,null,'samples',new.occurred_at);
  end if;
 elsif tg_table_name='companies' then
  if new.lifecycle='nurture' and old.lifecycle<>new.lifecycle and not exists(select from deals d where d.company_id=new.id and crm_private.needs_deal_step(d)) then perform crm_private.begin_cadence(new.id,null,'nurture',now());end if;
 else
  if tg_op='INSERT' or old.stage<>new.stage or old.payment_status is distinct from new.payment_status or old.design_qualifiers is distinct from new.design_qualifiers then
   if crm_private.needs_deal_step(new) then
    update cadence_runs set status='stopped' where company_id=new.company_id and deal_id is null and status='active';
    if new.stage='price_sent' and (tg_op='INSERT' or old.stage<>new.stage) then kind='price';
    elsif new.stage='won' and (tg_op='INSERT' or old.stage<>new.stage) then kind='payment';
    elsif new.stage='plans_received' and new.campaign='design' and lower(coalesce(new.design_qualifiers->>'city_comments','')) in ('true','yes') then kind='design';end if;
    if kind is not null then perform crm_private.begin_cadence(new.company_id,new.id,kind,now());end if;
   else
    update cadence_runs set status='finished' where deal_id=new.id and status='active';
    if not exists(select from deals d where d.company_id=new.company_id and crm_private.needs_deal_step(d)) then
     if new.stage='lost' then kind='lost';elsif new.stage='won' and new.payment_status='paid' then kind='next';end if;
     if kind is not null then perform crm_private.begin_cadence(new.company_id,null,kind,now());end if;
    end if;
   end if;
  end if;
 end if;
 return null;
end $$;
create trigger z_cadence after insert on activities for each row execute function crm_private.cadence_event();
create trigger z_cadence after update of lifecycle on companies for each row execute function crm_private.cadence_event();
create trigger z_cadence after insert or update of stage,payment_status,design_qualifiers on deals for each row execute function crm_private.cadence_event();
-- Preserve existing due dates when introducing the engine to an older workspace.
do $$ declare existing record;begin
 for existing in select f.company_id,f.deal_id,case when d.stage='price_sent' then 'price' when d.stage='won' then 'payment' when f.deal_id is null and c.lifecycle='samples_sent' then 'samples' when f.deal_id is null and c.lifecycle='nurture' then 'nurture' end kind,coalesce(d.price_sent_at,d.won_at,c.samples_sent_at,f.created_at) anchor from followups f join companies c on c.id=f.company_id left join deals d on d.id=f.deal_id where f.status='open' loop
 if existing.kind is not null then perform crm_private.begin_cadence(existing.company_id,existing.deal_id,existing.kind,existing.anchor,false);end if;end loop;end $$;
revoke all on function crm_private.cadence_event(),crm_private.attach_cadence(),crm_private.begin_cadence(uuid,uuid,text,timestamptz,boolean),crm_private.cadence_step(uuid,int),crm_private.bid_eve(date) from public,anon,authenticated;
