create function company_directory() returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
 select jsonb_build_object(
 'rows',coalesce((select jsonb_agg(to_jsonb(row_data) order by name) from (
 select c.id,c.ref,c.name,c.website,c.phone_main,c.company_type,c.trades,c.city,c.state,c.timezone,c.calling_window,c.lifecycle,c.temperature,c.source,c.campaigns,c.owner_id,c.discovery,c.objections,c.objection_notes,c.created_at,c.samples_sent_at,c.last_touch_at,c.display_stage,
 coalesce(u.full_name,'Pool') as owner,
 f.next_step,f.due,f.late,
 (select count(*) from deals d where d.company_id=c.id and d.stage in ('plans_received','price_sent')) open_deals,
 (select count(*) from deals d where d.company_id=c.id) jobs,
 case when crm_private.can_edit_company(c.id) then (select coalesce(sum(p.amount),0) from payments p join deals d on d.id=p.deal_id where d.company_id=c.id and p.verified_at is not null) end paid
 from company_stages c left join users u on u.id=c.owner_id left join lateral (
 select concat_ws(' / ',initcap(channel::text),purpose) next_step,coalesce(due_date,shift_day(due_at)) due,overdue(due_date,due_at,now()) late from followups where company_id=c.id and status='open' order by coalesce(due_date,shift_day(due_at)),due_at limit 1
 ) f on true) row_data),'[]'),
 'views',coalesce((select jsonb_agg(to_jsonb(v) order by name) from saved_views v where entity='companies'),'[]'),
 'staff',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',full_name) order by full_name) from users where is_active),'[]'),
 'samples',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from sample_sets where is_active),'[]'),
 'choices',coalesce((select jsonb_object_agg(category,items) from (select category,jsonb_agg(name order by name) items from picklist_items where is_active group by category) l),'{}')
 )
$$;
create function company_detail(company uuid) returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
 select jsonb_build_object('people',coalesce((select jsonb_agg(to_jsonb(p) order by is_decision_maker desc,first_name) from contacts p where p.company_id=company),'[]'),
 'deals',coalesce((select jsonb_agg(to_jsonb(d) order by stage='price_sent' desc,updated_at desc) from (select ref,name,stage,bid_due_date,price_amount,plans_received_at,price_sent_at,updated_at from deals where company_id=company) d),'[]'),
 'activities',coalesce((select jsonb_agg(to_jsonb(a) order by occurred_at desc) from (select id,type,coalesce(subject,case when type='stage_change' and meta->>'to_stage' is not null then 'Moved to '||replace(meta->>'to_stage','_',' ') end) subject,body,occurred_at,sample_set_ids from activities where company_id=company order by occurred_at desc limit 50) a),'[]'))
 from companies where id=company
$$;
create function company_change(action text,p jsonb) returns uuid language plpgsql security invoker set search_path=pg_catalog,public as $$
declare cid uuid=(p->>'company')::uuid; rid uuid=(p->>'id')::uuid; ids uuid[]; n integer;
begin
 if crm_private.my_role() is null then raise exception 'Sign in required'; end if;
 if action='create' then
  if nullif(trim(p->>'name'),'') is null or coalesce(trim(p->>'first'),'')='' or coalesce(trim(p->>'last'),'')='' or (p->>'date')::date is null then raise exception 'Enter the company, decision maker and next step'; end if;
  select array(select jsonb_array_elements_text(p->'samples')::uuid) into ids;
  if exists(select from unnest(ids) i where not exists(select from sample_sets where id=i and is_active)) then raise exception 'Choose an available sample set'; end if;
  if not exists(select from pg_timezone_names where name=p->>'zone') then raise exception 'Choose a time zone'; end if;
  cid=create_prospect(trim(p->>'name'),trim(p->>'first'),trim(p->>'last'),p->>'email',p->>'phone',p->>'zone',(p->>'sent')::boolean,ids,(p->>'channel')::channel,trim(p->>'purpose'),(p->>'date')::date);
  update companies set trades=array(select jsonb_array_elements_text(p->'trades')),city=nullif(trim(p->>'city'),''),state=nullif(p->>'state',''),company_type=nullif(p->>'type','')::company_type,source=nullif(p->>'source',''),campaigns=array(select jsonb_array_elements_text(p->'campaigns')::campaign) where id=cid;
  update contacts set title=nullif(trim(p->>'title'),'') where company_id=cid;
 elsif action='claim' then perform claim_company(cid);
 elsif action='ask' then perform request_company(cid);
 elsif action='view' then
  if coalesce(trim(p->>'name'),'')='' then raise exception 'Name this view'; end if;
  insert into saved_views(user_id,entity,name,filters,columns,sort) values(auth.uid(),'companies',trim(p->>'name'),p->'filters',p->'columns',p->'sort') returning id into cid;
 elsif action='contact' then
  if coalesce(trim(p->>'first'),'')='' or coalesce(nullif(trim(p->>'email'),''),nullif(trim(p->>'phone'),'')) is null then raise exception 'Enter a name and email or phone'; end if;
  if rid is null then
   insert into contacts(company_id,first_name,last_name,title,email,phone,is_decision_maker) values(cid,trim(p->>'first'),trim(p->>'last'),p->>'title',nullif(trim(p->>'email'),''),nullif(trim(p->>'phone'),''),(p->>'dm')::boolean);
  else
   update contacts set first_name=trim(p->>'first'),last_name=trim(p->>'last'),title=p->>'title',email=nullif(trim(p->>'email'),''),phone=nullif(trim(p->>'phone'),''),is_decision_maker=(p->>'dm')::boolean where id=rid and company_id=cid;
   if not found then raise exception 'Contact is read-only or unavailable'; end if;
  end if;
 elsif action='discovery' then
  update companies set discovery=p->'discovery',objections=array(select jsonb_array_elements_text(p->'objections')),objection_notes=p->>'notes' where id=cid;
  if not found then raise exception 'Company is read-only or unavailable'; end if;
 elsif action='facts' then
  update companies set name=trim(p->>'name'),city=p->>'city',state=p->>'state',timezone=p->>'zone',website=nullif(trim(p->>'website'),''),company_type=nullif(p->>'type','')::company_type,trades=array(select jsonb_array_elements_text(p->'trades')),source=nullif(p->>'source',''),temperature=(p->>'temperature')::temperature,campaigns=array(select jsonb_array_elements_text(p->'campaigns')::campaign) where id=cid and exists(select from pg_timezone_names where name=p->>'zone');
  if not found then raise exception 'Check the time zone and record permissions'; end if;
 elsif action in ('temperature','reassign','nurture','snooze') then
  for cid in select distinct value::uuid from jsonb_array_elements_text(p->'ids') order by 1 loop
   if not crm_private.can_edit_company(cid) then raise exception 'Select only editable companies'; end if;
   if action='temperature' then update companies set temperature=(p->>'value')::temperature where id=cid;
   elsif action='reassign' then
    if not crm_private.is_manager() then raise exception 'A manager must reassign'; end if;
    update companies set owner_id=nullif(p->>'value','')::uuid where id=cid;
   elsif action='nurture' then
    if nullif(trim(p->>'value'),'') is null then raise exception 'Enter a nurture reason'; end if;
    update companies set lifecycle='nurture',nurture_reason=trim(p->>'value') where id=cid;
   else
    update followups set due_date=(p->>'value')::date,due_at=null,snooze_count=snooze_count+1 where id=(select id from followups where company_id=cid and status='open' order by coalesce(due_date,shift_day(due_at)),id limit 1);
    if not found then raise exception 'No next step available to snooze'; end if;
   end if;
  end loop;
 else raise exception 'Unknown company action';
 end if;
 return cid;
end $$;
revoke all on function company_directory(),company_detail(uuid),company_change(text,jsonb) from public,anon;
grant execute on function company_directory(),company_detail(uuid),company_change(text,jsonb) to authenticated;
create function company_overview() returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
 select jsonb_build_object(
 'companies',(select count(*) from companies),'owned',(select count(*) from companies where owner_id=auth.uid()),
 'due',(select count(*) from today_queue where owner_id=auth.uid()),'overdue',(select count(*) from today_queue where owner_id=auth.uid() and is_overdue),
 'rows',coalesce((select jsonb_agg(to_jsonb(q)) from (select id,name,purpose,channel,is_overdue from today_queue where owner_id=auth.uid() order by is_overdue desc,due_shift limit 5) q),'[]'),
 'inbox',(select count(*) from notifications where user_id=auth.uid() and read_at is null),
 'notices',coalesce((select jsonb_agg(to_jsonb(n)) from (select title,body,link,id from notifications where user_id=auth.uid() and read_at is null order by created_at desc limit 30) n),'[]'))
$$;
revoke all on function company_overview() from public,anon;
grant execute on function company_overview() to authenticated;
