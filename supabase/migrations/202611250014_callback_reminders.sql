create unique index one_callback_notice on notifications(user_id,(payload->>'delivery_key')) where type='callback';
create function shift_reminders() returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare rep uuid=auth.uid();moment timestamptz=now();created jsonb;
begin
 if crm_private.my_role() is null then raise exception 'Sign in again';end if;
 -- On wake-up, only emit the applicable phase. A due callback supersedes its ten-minute warning.
 with due as (select f.id,f.company_id,f.due_at,c.name,c.timezone,f.purpose,
 case when f.due_at<=moment then 'due' else 'soon' end phase
 from followups f join companies c on c.id=f.company_id where f.owner_id=rep and f.status='open' and f.channel='call'
 and f.due_at<=moment+interval '10 minutes' and shift_day(f.due_at)>=shift_day(moment) and f.due_at>moment-interval '1 day'
 and c.deleted_at is null and c.lifecycle not in ('not_a_fit','do_not_contact')
 and not exists(select from payments p where p.deal_id=f.deal_id and p.verified_at is null)),
 inserted as (insert into notifications(user_id,type,title,body,link,payload)
 select rep,'callback',case phase when 'due' then 'Callback due' else 'Upcoming callback' end,name||' / '||purpose,'/crm#today/'||id,
 jsonb_build_object('delivery_key',concat_ws('/',id,extract(epoch from due_at),phase),'task',id,'company',company_id,'time',due_at,'zone',timezone,'phase',phase)
 from due on conflict do nothing returning id,title,body,link,payload)
 select coalesce(jsonb_agg(to_jsonb(i)),'[]') into created from inserted i;
 update notifications n set read_at=moment where n.user_id=rep and n.type='callback' and n.read_at is null and not exists(
 select from followups f where f.id=(n.payload->>'task')::uuid and f.status='open' and f.owner_id=rep and f.due_at=(n.payload->>'time')::timestamptz and not exists(select from payments p where p.deal_id=f.deal_id and p.verified_at is null) and (n.payload->>'phase'='due' or f.due_at>moment));
 return jsonb_build_object('created',created,'notice',(select to_jsonb(n) from(select id,title,body,link,payload from notifications where user_id=rep and type='callback' and read_at is null order by (payload->>'phase'='due') desc,created_at,id limit 1) n),
 'next_check',(select min(alarm.at) from followups f join companies c on c.id=f.company_id
 cross join lateral (values(f.due_at-interval '10 minutes'),(f.due_at)) alarm(at)
 where f.owner_id=rep and f.status='open' and f.channel='call' and alarm.at>moment and alarm.at<moment+interval '1 hour'
 and c.deleted_at is null and c.lifecycle not in ('not_a_fit','do_not_contact')
 and not exists(select from payments p where p.deal_id=f.deal_id and p.verified_at is null)),
 'unread',(select count(*) from notifications where user_id=rep and read_at is null));
end $$;
create function read_shift_notice(notice uuid) returns void language sql security invoker set search_path=pg_catalog,public as $$
 update notifications set read_at=coalesce(read_at,now()) where user_id=auth.uid() and id=notice and type='callback'
$$;
revoke all on function shift_reminders(),read_shift_notice(uuid) from public,anon;
grant execute on function shift_reminders(),read_shift_notice(uuid) to authenticated;
do $$ declare rel text;begin
 if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables) then
 foreach rel in array array['followups','activities','notifications'] loop
 if not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=rel) then
 execute format('alter publication supabase_realtime add table public.%I',rel); end if;end loop;
 end if;
end $$;
insert into templates(name,channel,body,stage_tag) values('Contractor opening','call','{first_name}, this is {calling_name} with Estipro Global, how are you? I''m reaching out because we support contractors with things like quantity takeoff and cost estimating, shop drawings and PE stamps, CAD and 3D models. Are you guys bidding anything right now, or sitting on a job you just won that still needs drawings or a stamp?','lead');
