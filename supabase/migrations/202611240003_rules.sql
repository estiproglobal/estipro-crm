create function shift_day(moment timestamptz) returns date language sql stable security definer set search_path=pg_catalog,public as $$
  select ((moment at time zone 'Asia/Karachi')-coalesce((select (values_json->>'shift_day_cutoff')::time from settings),time '06:00'))::date
$$;
create function callable_now(moment timestamptz, zone text, override_window jsonb default null) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select (w->'days') @> to_jsonb(extract(isodow from local_time)::int)
    and local_time::time >= (w->>'start')::time and local_time::time < (w->>'end')::time
  from (select moment at time zone zone local_time,coalesce(override_window,(select values_json->'calling_window' from settings)) w) s
$$;
create function next_weekday(day date) returns date language sql immutable as $$
  select day+case extract(isodow from day)::int when 6 then 2 when 7 then 1 else 0 end
$$;
create function overdue(day date, due timestamptz, moment timestamptz) returns boolean language sql stable as $$
  select case when due is null then day<shift_day(moment) else moment>=due+interval '60 minutes' end
$$;
create function weighted_value(d deals) returns numeric language sql stable security definer set search_path=pg_catalog,public as $$
  select case when d.deleted_at is null and d.stage in ('plans_received','price_sent') then
    round(coalesce(d.price_amount,d.expected_value,(values_json->'default_deal_value'->>d.campaign::text)::numeric)
    *(values_json->'stage_probability'->>d.stage::text)::numeric,2) else 0 end from settings
$$;
create function commission_pkr(paid numeric,threshold_usd numeric,base_pkr int,step_usd numeric,step_pkr int) returns int language sql immutable as $$
  select case when paid<threshold_usd then 0 else (base_pkr+floor((paid-threshold_usd)/step_usd)*step_pkr)::int end
$$;
create function crm_private.company_guard() returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
  if new.owner_id is null then new.pool_since=coalesce(new.pool_since,now()); else new.pool_since=null; end if;
  if not exists(select from pg_timezone_names where name=new.timezone) then raise exception 'Choose a valid time zone'; end if;
  if tg_op='UPDATE' and old.lifecycle in ('not_a_fit','do_not_contact') and new.lifecycle<>old.lifecycle and auth.uid() is not null and not crm_private.is_manager() then raise exception 'A manager must reopen this company'; end if;
  if new.lifecycle in ('not_a_fit','do_not_contact') and nullif(trim(new.not_a_fit_reason),'') is null then raise exception 'Enter a closure reason'; end if;
  if new.lifecycle='not_a_fit' and exists(select from deals where company_id=new.id and deleted_at is null and stage in ('plans_received','price_sent')) then raise exception 'Resolve the open jobs first'; end if;
  return new;
end $$;
create trigger company_guard before insert or update on companies for each row execute function crm_private.company_guard();

create function crm_private.deal_guard() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare c companies;
begin
  select * into strict c from companies where id=new.company_id for update;
  if tg_op='INSERT' then
    if c.lifecycle in ('not_a_fit','do_not_contact') then raise exception 'Company is closed'; end if;
    new.owner_id=coalesce(new.owner_id,c.owner_id);
    if new.stage<>'plans_received' then raise exception 'Start a deal when plans arrive'; end if;
  end if;
  if new.owner_id is distinct from c.owner_id and auth.uid() is not null and not crm_private.is_manager() and pg_trigger_depth()=1 then raise exception 'Manager required to assign another owner'; end if;
  if not new.inbound_incomplete and (nullif(trim(new.drawings_link),'') is null or
    (new.campaign='estimating' and new.bid_due_date is null and not (new.no_bid_date and new.decision_due_date is not null))) then raise exception 'Provide drawings and the bid or decision date'; end if;
  if tg_op='UPDATE' and new.stage<>old.stage then
    if old.stage in ('won','lost') or (old.stage='price_sent' and new.stage='plans_received') then
      if auth.uid() is not null and not crm_private.is_manager() then raise exception 'Manager required to reopen'; end if;
      if exists(select from payments where deal_id=new.id) then raise exception 'Resolve the recorded payments before reopening'; end if;
      new.won_at=null; new.won_by=null; new.lost_at=null; new.payment_status='not_due';
    elsif new.stage='won' and old.stage<>'price_sent' then raise exception 'Send the price first'; end if;
  end if;
  if new.stage in ('price_sent','won') then
    if new.inbound_incomplete or new.price_amount is null or new.delivery_date is null or nullif(trim(new.priced_by),'') is null then raise exception 'Complete the price, scope reviewer and delivery date'; end if;
    if new.campaign='estimating' and not new.package_confirmed then raise exception 'Confirm drawings, specs and addenda'; end if;
    if new.campaign='design' and (nullif(trim(new.project_city),'') is null or nullif(trim(new.project_state),'') is null or nullif(trim(new.scope_notes),'') is null
      or exists(select from unnest(array['building','work','has','purpose','city_comments','needed_by']) k where nullif(trim(new.design_qualifiers->>k),'') is null)) then raise exception 'Complete all seven design qualifiers and scope notes'; end if;
    new.price_sent_at=coalesce(new.price_sent_at,now());
  end if;
  if new.stage='won' and (tg_op='INSERT' or old.stage<>'won') then
    if new.payment_terms is null or new.owner_id is null then raise exception 'A won job needs terms and an owner'; end if;
    new.won_by=new.owner_id; new.won_at=now(); new.won_amount=coalesce(new.won_amount,new.price_amount); new.payment_status='awaiting';
  end if;
  if new.stage='lost' then
    if nullif(trim(new.lost_reason),'') is null or (lower(new.lost_reason)='other' and nullif(trim(new.lost_note),'') is null) then raise exception 'Give the loss reason'; end if;
    new.lost_at=coalesce(new.lost_at,now());
  end if;
  return new;
end $$;
create trigger deal_guard before insert or update on deals for each row execute function crm_private.deal_guard();

create function crm_private.needs_deal_step(d deals) returns boolean language sql immutable as $$
  select d.deleted_at is null and (d.stage in ('plans_received','price_sent') or (d.stage='won' and d.payment_status in ('awaiting','partly_paid')))
$$;
-- A pending payment keeps its job on the manager's verification list. Leave the rep's
-- follow-up in place with its due date, but omit it from the outbound calling queue.
create function crm_private.verify_steps() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare c companies; closed boolean; deal_steps int; company_steps int;
begin
  select * into c from companies where id=case when tg_table_name='companies' then coalesce(to_jsonb(new)->>'id',to_jsonb(old)->>'id')::uuid else coalesce(to_jsonb(new)->>'company_id',to_jsonb(old)->>'company_id')::uuid end for update;
  if not found then return null; end if;
  closed=c.deleted_at is not null or c.lifecycle in ('not_a_fit','do_not_contact');
  select count(*) into deal_steps from deals d where d.company_id=c.id and crm_private.needs_deal_step(d);
  select count(*) into company_steps from followups where company_id=c.id and status='open' and deal_id is null;
  if company_steps<>(case when not closed and deal_steps=0 then 1 else 0 end)
    or exists(select from deals d where d.company_id=c.id and (not closed and crm_private.needs_deal_step(d)) <>
      exists(select from followups f where f.deal_id=d.id and f.status='open'))
    or exists(select from followups f left join deals d on d.id=f.deal_id where f.company_id=c.id and f.status='open'
      and f.owner_id is distinct from case when f.deal_id is null then c.owner_id else d.owner_id end)
    then raise exception 'Save exactly one next step for each active record'; end if;
  return null;
end $$;
create constraint trigger next_step_required after insert or update or delete on companies deferrable initially deferred for each row execute function crm_private.verify_steps();
create constraint trigger next_step_required after insert or update or delete on deals deferrable initially deferred for each row execute function crm_private.verify_steps();
create constraint trigger next_step_required after insert or update or delete on followups deferrable initially deferred for each row execute function crm_private.verify_steps();
create function crm_private.followup_guard() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  perform 1 from companies where id=coalesce(new.company_id,old.company_id) for update;
  if tg_op='DELETE' then return old; end if;
  if new.status='open' then
    if new.deal_id is null then select owner_id into new.owner_id from companies where id=new.company_id;
    else select owner_id into new.owner_id from deals where id=new.deal_id; end if;
  end if;
  return new;
end $$;
create trigger followup_guard before insert or update or delete on followups for each row execute function crm_private.followup_guard();

create function crm_private.company_changes() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if new.owner_id is distinct from old.owner_id then
    update deals set owner_id=new.owner_id where company_id=new.id and crm_private.needs_deal_step(deals);
    update followups set owner_id=new.owner_id where company_id=new.id and deal_id is null and status='open';
  end if;
  if new.lifecycle in ('not_a_fit','do_not_contact') and new.lifecycle<>old.lifecycle then
    update followups set status='cancelled' where company_id=new.id and status='open';
    update cadence_runs set status='stopped' where company_id=new.id and status='active';
    if new.lifecycle='do_not_contact' and exists(select from deals where company_id=new.id and crm_private.needs_deal_step(deals)) then
      insert into notifications(user_id,type,title,payload) select id,'review','Review jobs on a closed company',jsonb_build_object('company_id',new.id) from users where is_active and role in ('manager','admin');
    end if;
  end if;
  return null;
end $$;
create trigger company_changes after update on companies for each row execute function crm_private.company_changes();
create function crm_private.deal_changes() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare event_kind text; before_value numeric=0; after_value numeric;
begin
  after_value=weighted_value(new);
  if tg_op='INSERT' then event_kind='created';
  else
    before_value=weighted_value(old);
    if new.stage<>old.stage then event_kind=case when new.stage in ('won','lost') then new.stage::text when old.stage in ('won','lost') then 'reopened' else 'stage' end;
    elsif new.owner_id is distinct from old.owner_id then event_kind='reassigned';
    elsif before_value<>after_value or new.campaign<>old.campaign then event_kind='value'; end if;
  end if;
  if event_kind is not null then
    insert into deal_events(deal_id,kind,from_stage,to_stage,weighted_before,weighted_after,owner_before,owner_after,campaign_before,campaign_after)
    values(new.id,event_kind,old.stage,new.stage,before_value,after_value,old.owner_id,new.owner_id,old.campaign,new.campaign);
  end if;
  if tg_op='INSERT' or new.stage<>old.stage then
    insert into activities(company_id,deal_id,type,source,direction,meta) values(new.company_id,new.id,'stage_change','system','internal',jsonb_build_object('from_stage',old.stage,'to_stage',new.stage));
    if new.stage='won' then update companies set lifecycle='client' where id=new.company_id and lifecycle not in ('do_not_contact','not_a_fit','client'); end if;
  end if;
  if new.owner_id is distinct from old.owner_id then update followups set owner_id=new.owner_id where deal_id=new.id and status='open'; end if;
  return null;
end $$;
create trigger deal_changes after insert or update on deals for each row execute function crm_private.deal_changes();
create function crm_private.activity_changes() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if new.source='manual' and (new.occurred_at<now()-interval '7 days' or new.occurred_at>now()+interval '1 minute') then raise exception 'Check the activity date'; end if;
  update companies set
    last_touch_at=case when new.source<>'system' then greatest(last_touch_at,new.occurred_at) else last_touch_at end,
    last_inbound_at=case when new.direction='inbound' or new.outcome='connected' then greatest(last_inbound_at,new.occurred_at) else last_inbound_at end,
    lifecycle=case when new.type='samples_sent' and lifecycle='lead' then 'samples_sent'::company_lifecycle else lifecycle end,
    samples_sent_at=case when new.type='samples_sent' then least(samples_sent_at,new.occurred_at) else samples_sent_at end
    where id=new.company_id;
  return null;
end $$;
create trigger activity_changes after insert on activities for each row execute function crm_private.activity_changes();
create function crm_private.payment_guard() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  perform 1 from deals where id=new.deal_id and stage='won' for update;
  if not found then raise exception 'Record payments on won jobs only'; end if;
  if tg_op='UPDATE' and auth.uid() is not null then
    if not crm_private.is_manager() then raise exception 'Verification requires a manager'; end if;
    new.verified_by=auth.uid(); new.verified_at=now();
  end if;
  return new;
end $$;
create trigger payment_guard before insert or update on payments for each row execute function crm_private.payment_guard();
create function crm_private.payment_total() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare d deals; reported numeric; checked numeric;
begin
  select * into strict d from deals where id=coalesce(new.deal_id,old.deal_id) for update;
  select coalesce(sum(amount),0),coalesce(sum(amount) filter(where verified_at is not null),0) into reported,checked from payments where deal_id=d.id;
  update deals set amount_paid=reported,payment_status=case when checked>=won_amount then 'paid' when checked>0 then 'partly_paid' else 'awaiting' end::payment_status where id=d.id;
  if checked>=d.won_amount then
    update followups set status='done',completed_at=now() where deal_id=d.id and status='open';
    if exists(select from companies where id=d.company_id and lifecycle in ('lead','samples_sent','client','nurture'))
      and not exists(select from deals where company_id=d.company_id and crm_private.needs_deal_step(deals)) then
      insert into followups(company_id,channel,purpose,due_date) values(d.company_id,'email','Ask about the next plans',next_weekday(shift_day(now())+7)) on conflict do nothing;
    end if;
  end if;
  return null;
end $$;
create trigger payment_total after insert or update or delete on payments for each row execute function crm_private.payment_total();
