create function personal_settings(calling text, appearance text, spacing text) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if crm_private.my_role() is null then raise exception 'Sign in required'; end if;
 if calling is not null and length(trim(calling)) not between 1 and 80 then raise exception 'Enter a calling name'; end if;
 if appearance is not null and appearance not in ('night','paper') then raise exception 'Unknown theme'; end if;
 if spacing is not null and spacing not in ('compact','comfortable') then raise exception 'Unknown density'; end if;
 update users set calling_name=coalesce(trim(calling),calling_name),theme=coalesce(appearance,theme),density=coalesce(spacing,density) where id=auth.uid() and is_active;
end $$;
create function allowed_login_email(address text) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select address ~* '^[^@[:space:]]+@estiproglobal[.]com$' or exists(select from settings where (values_json->'extra_allowed_emails') ? lower(trim(address)))
$$;
create function workspace_search(term text) returns table(id uuid,kind text,label text,ref text,owner text,stage text,company_id uuid) language sql stable security invoker set search_path=pg_catalog,public as $$
 with q as (select left(lower(trim(term)),160) t,regexp_replace(term,'[^0-9]','','g') digits), records as (
 select c.id,'Company' kind,c.name label,c.ref,c.owner_id,c.display_stage stage,c.id company_id,concat_ws(' ',c.ref,c.name,c.domain,c.website) names,c.phone_main phones from company_stages c
 union all select p.id,'Contact',concat_ws(' ',p.first_name,p.last_name),c.ref,c.owner_id,c.display_stage,c.id,concat_ws(' ',p.first_name,p.last_name,p.email,array_to_string(p.extra_emails,' '),c.name),concat_ws(' ',p.phone,p.mobile) from contacts p join company_stages c on c.id=p.company_id where p.deleted_at is null
 union all select d.id,'Deal',d.name,d.ref,d.owner_id,d.stage::text,c.id,concat_ws(' ',d.name,d.ref,c.name),'' from deals d join companies c on c.id=d.company_id where d.deleted_at is null)
 select r.id,r.kind,r.label,r.ref,coalesce(u.full_name,'Pool'),replace(r.stage,'_',' '),r.company_id from records r left join users u on u.id=r.owner_id cross join q
 where length(q.t)>0 and (strpos(lower(r.names),q.t)>0 or (q.t ~ '^[0-9() +.-]+$' and length(q.digits)>=3 and strpos(regexp_replace(r.phones,'[^0-9]','','g'),q.digits)>0))
 order by (lower(r.ref)=q.t) desc,r.label,r.id limit 20
$$;
revoke all on function personal_settings(text,text,text),workspace_search(text),allowed_login_email(text) from public;
grant execute on function personal_settings(text,text,text),workspace_search(text) to authenticated;
grant execute on function allowed_login_email(text) to authenticated,anon;
