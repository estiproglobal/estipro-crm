-- Decision 109: a BDE sees only their own companies (and the shared pool), with their contacts,
-- jobs, timeline and comments. Other BDEs' companies are hidden from every list, search and page.
-- Managers and admins still see everything. The duplicate guard (prospect_matches) still names a
-- matching company, its owner and last touch, so nobody calls a company twice; it shows nothing else.
create function crm_private.can_see_company(key uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $$
  select exists(select 1 from companies where id = key and deleted_at is null and
    (crm_private.is_manager() or (crm_private.my_role() is not null and (owner_id = auth.uid() or owner_id is null))))
$$;
revoke all on function crm_private.can_see_company(uuid) from public, anon;
grant execute on function crm_private.can_see_company(uuid) to authenticated;

drop policy companies_select on companies;
create policy companies_select on companies for select to authenticated
  using (crm_private.my_role() is not null and deleted_at is null
    and (crm_private.is_manager() or owner_id = auth.uid() or owner_id is null));

drop policy contacts_select on contacts;
create policy contacts_select on contacts for select to authenticated
  using (crm_private.my_role() is not null and deleted_at is null and crm_private.can_see_company(company_id));

drop policy deals_select on deals;
create policy deals_select on deals for select to authenticated
  using (crm_private.my_role() is not null and deleted_at is null and crm_private.can_see_company(company_id));

drop policy activities_select on activities;
create policy activities_select on activities for select to authenticated
  using (crm_private.my_role() is not null and deleted_at is null and crm_private.can_see_company(company_id));

drop policy comments_select on comments;
create policy comments_select on comments for select to authenticated
  using (crm_private.my_role() is not null and crm_private.can_see_company(company_id));

drop policy deal_events_select on deal_events;
create policy deal_events_select on deal_events for select to authenticated
  using (crm_private.my_role() is not null
    and exists(select 1 from deals d where d.id = deal_id and crm_private.can_see_company(d.company_id)));
