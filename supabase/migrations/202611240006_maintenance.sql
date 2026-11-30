-- A pooled company's next step is transferred, with its original due date, under one lock.
create table public.pool_claims (
 id uuid primary key default gen_random_uuid(),company_id uuid not null references public.companies,
 user_id uuid not null references public.users,created_at timestamptz not null default now()
);
alter table public.pool_claims enable row level security;
revoke all on public.pool_claims from authenticated,anon,public;
create function claim_company(company uuid) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare rep uuid=auth.uid(); c companies; cap int;
begin
 if crm_private.my_role() is distinct from 'bde' then raise exception 'An active rep must claim this company'; end if;
 perform 1 from users where id=rep for update;
 select * into strict c from companies where id=company for update;
 if c.owner_id is not null or c.deleted_at is not null or c.lifecycle in ('not_a_fit','do_not_contact') then raise exception 'Company is unavailable'; end if;
 select (values_json->>'pool_claims_per_day')::int into cap from settings;
 if (select count(*) from pool_claims where user_id=rep and shift_day(created_at)=shift_day(now()))>=cap then raise exception 'Daily claim limit reached'; end if;
 update companies set owner_id=rep,pool_since=null where id=company;
 insert into pool_claims(company_id,user_id) values(company,rep);
end $$;
revoke all on function claim_company(uuid) from public,anon;
grant execute on function claim_company(uuid) to authenticated;

-- Safe to run repeatedly. Deferred constraints also protect every normal transaction.
create function crm_private.repair_next_steps() returns int language plpgsql security definer set search_path=pg_catalog,public as $$
declare c companies; d deals; fixed int=0; n int;
begin
 for c in select * from companies where deleted_at is null and lifecycle not in ('not_a_fit','do_not_contact') order by id for update loop
   n=0;
   if not exists(select from deals where company_id=c.id and crm_private.needs_deal_step(deals)) then
     insert into followups(company_id,channel,due_date,purpose,is_triage)
       values(c.id,'call',shift_day(now()),'Set the next step',true) on conflict do nothing;
     get diagnostics n=row_count;
   else
     for d in select * from deals where company_id=c.id and crm_private.needs_deal_step(deals) and not exists
       (select from followups where deal_id=deals.id and status='open') loop
       insert into followups(company_id,deal_id,channel,due_date,purpose,is_triage)
       values(c.id,d.id,'call',shift_day(now()),'Set the next step',true);
       n=n+1;
     end loop;
   end if;
   if n>0 then
     insert into notifications(user_id,type,title,payload) select id,'next_step','Review the next step',jsonb_build_object('company_id',c.id)
       from users where is_active and (role in ('manager','admin') or id=c.owner_id);
     fixed=fixed+n;
   end if;
 end loop;
 return fixed;
end $$;
revoke all on function crm_private.repair_next_steps() from public,anon,authenticated;
grant execute on function crm_private.repair_next_steps() to service_role;

-- Keep the movement ledger accurate when an admin changes probabilities or the default job value.
create function crm_private.revalue_settings() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if new.values_json->'stage_probability' is distinct from old.values_json->'stage_probability' or
    new.values_json->'default_deal_value' is distinct from old.values_json->'default_deal_value' then
   insert into deal_events(deal_id,kind,from_stage,to_stage,weighted_before,weighted_after,owner_before,owner_after,campaign_before,campaign_after)
   select d.id,'value',d.stage,d.stage, round(coalesce(d.price_amount,d.expected_value,
    (old.values_json->'default_deal_value'->>d.campaign::text)::numeric)*(old.values_json->'stage_probability'->>d.stage::text)::numeric,2),
    weighted_value(d),d.owner_id,d.owner_id,d.campaign,d.campaign from deals d where d.deleted_at is null and d.stage in ('plans_received','price_sent');
 end if;
 return null;
end $$;
create trigger revalue after update on settings for each row execute function crm_private.revalue_settings();
revoke all on function crm_private.revalue_settings() from public,anon,authenticated;

create function crm_private.audit_activity_edit() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if tg_op='DELETE' then
   insert into audit_log(actor_id,action,entity,entity_id,before) values(auth.uid(),'DELETE','activities',old.id,to_jsonb(old));
   return old;
 end if;
 new.edited_at=now(); return new;
end $$;
create trigger activity_edit before update or delete on activities for each row execute function crm_private.audit_activity_edit();
grant delete on activities to authenticated;
create policy activity_admin_delete on activities for delete to authenticated using(crm_private.my_role()='admin');
-- Browser roles cannot read mailbox credentials or the secret portion of settings.
revoke select on settings from authenticated;
create function readable_settings() returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
  select case when crm_private.my_role()='admin' then values_json
   when crm_private.is_manager() then values_json - array['wallboard_token','extra_allowed_emails'] end from settings
$$;
revoke all on function readable_settings() from public,anon;
grant execute on function readable_settings() to authenticated;
-- Manager and admin access to profiles uses an explicit role check. BDE directory access stays limited to basic fields.
create function staff_profiles() returns setof users language sql stable security definer set search_path=pg_catalog,public as $$
 select * from users where crm_private.is_manager() or (id=auth.uid() and is_active)
$$;
revoke all on function staff_profiles() from public,anon;
grant execute on function staff_profiles() to authenticated;
grant update(full_name,calling_name,role,campaigns,is_active,theme,density,daily_targets,inbound_enabled,mightycall_user_key,deactivated_at) on users to authenticated;
create policy user_admin_update on users for update to authenticated using(crm_private.my_role()='admin') with check(crm_private.my_role()='admin');

