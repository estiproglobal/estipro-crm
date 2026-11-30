-- All capture paths share the same identity rules, including direct imports.
create function crm_private.phone_key(v text) returns text language sql immutable as $$
 with digits as (select regexp_replace(v,'[^0-9]','','g') n)
 select nullif(case when length(n)=10 then '1'||n when n like '00%' then substr(n,3) else n end,'') from digits
$$;
create function crm_private.work_domain(v text) returns text language sql stable security definer set search_path=pg_catalog,public as $$
 with domain as (select split_part(regexp_replace(lower(trim(v)),'^(.*@|https?://)?(www[.])?','','i'),'/',1) d)
 select d from domain where d like '%.%' and not exists(select from settings where (values_json->'free_email_domains') ? d)
$$;
create table crm_private.company_identity (
 company_id uuid references public.companies on delete cascade,
 kind text not null, value text not null, primary key(kind,value)
);
create index identity_company on crm_private.company_identity(company_id);
create function crm_private.refresh_identity(company uuid) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 perform 1 from companies where id=company for update;
 delete from crm_private.company_identity where company_id=company;
 insert into crm_private.company_identity(company_id,kind,value)
 with c as (select * from companies where id=company and deleted_at is null),
 p as (select p.* from contacts p join c on c.id=p.company_id where p.deleted_at is null),
 emails as (select lower(trim(unnest(array_prepend(email,extra_emails)))) v from p),
 keys as (
 select 'name' k,name_normalized v from c union select 'email',v from emails
 union select 'phone',crm_private.phone_key(phone_main) from c
 union select 'phone',crm_private.phone_key(unnest(array[phone,mobile])) from p
 union select 'domain',coalesce(crm_private.work_domain(website),crm_private.work_domain(domain),(select crm_private.work_domain(email) from p where crm_private.work_domain(email) is not null order by created_at,id limit 1)) from c)
 select distinct company,k,v from keys where nullif(v,'') is not null;
exception when unique_violation then raise exception 'An existing company matches these details. Open the existing record.';
end $$;
do $$ declare c uuid; begin for c in select id from companies loop perform crm_private.refresh_identity(c); end loop; end $$;
create function crm_private.update_identity() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if tg_table_name='companies' then perform crm_private.refresh_identity(new.id);
 elsif tg_op='DELETE' then perform crm_private.refresh_identity(old.company_id);
 else perform crm_private.refresh_identity(new.company_id); end if;
 return null;
end $$;
create trigger company_identity after insert or update of name,website,domain,phone_main,deleted_at on companies
 for each row execute function crm_private.update_identity();
create trigger contact_identity after insert or delete or update of email,extra_emails,phone,mobile,deleted_at on contacts
 for each row execute function crm_private.update_identity();
create function prospect_matches(p jsonb) returns table(id uuid,name text,owner_id uuid,owner text,last_touch_at timestamptz,reason text,blocking boolean)
language sql stable security definer set search_path=pg_catalog,public,extensions as $$
 with q(k,v) as (values ('name',normalize_company(p->>'name')),('email',lower(trim(p->>'email'))),
 ('phone',crm_private.phone_key(p->>'phone')),('domain',crm_private.work_domain(p->>'email'))),
 matches as (select i.company_id, min(i.kind) reason,true blocking from crm_private.company_identity i join q on q.k=i.kind and q.v=i.value group by 1
 union all select c.id,'similar name',false from companies c where length(normalize_company(p->>'name'))>=2 and similarity(c.name_normalized,normalize_company(p->>'name'))>=0.55),
 best as (select distinct on (company_id) * from matches order by company_id,blocking desc)
 select c.id,c.name,c.owner_id,coalesce(u.full_name,'Pool'),c.last_touch_at,b.reason,b.blocking from best b join companies c on c.id=b.company_id left join users u on u.id=c.owner_id
 where crm_private.my_role() is not null and c.deleted_at is null order by b.blocking desc,c.name limit 12
$$;
alter table users add column manager_id uuid references users(id) check(manager_id is distinct from id);
create function request_company(company uuid) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare c companies; who text; recipient uuid;
begin
 if crm_private.my_role() is null then raise exception 'Sign in required'; end if;
 select * into strict c from companies where id=company and deleted_at is null for update;
 if c.owner_id is null or c.owner_id=auth.uid() then raise exception 'This company does not need a request'; end if;
 select m.id into recipient from users owner join users m on m.id=owner.manager_id where owner.id=c.owner_id and m.is_active and m.role in ('manager','admin');
 if recipient is null then raise exception 'This owner needs an assigned manager before a request can be sent'; end if;
 select full_name into who from users where id=auth.uid();
 insert into notifications(user_id,type,title,body,link,payload)
 select u.id,'ownership_request','Company ownership request',who||' requested '||c.name,'/crm#companies/'||company,
 jsonb_build_object('company',company,'requester',auth.uid()) from users u where u.id=recipient and not exists(
 select from notifications n where n.user_id=u.id and n.type='ownership_request' and n.read_at is null and n.payload=jsonb_build_object('company',company,'requester',auth.uid()));
end $$;
revoke all on function crm_private.refresh_identity(uuid),crm_private.update_identity(),crm_private.work_domain(text),crm_private.phone_key(text) from public,authenticated,anon;
revoke all on function prospect_matches(jsonb),request_company(uuid) from public,anon;
grant execute on function prospect_matches(jsonb),request_company(uuid) to authenticated;
