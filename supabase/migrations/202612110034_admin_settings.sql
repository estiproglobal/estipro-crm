-- Stage 7C part 1 (PLAN-7): Settings for admins. One read, settings_page, and one write,
-- settings_action. Every change goes through the function so the rules hold: only admins, the
-- follow-up rule after a hand-over, and the audit log (users, settings, commission rules and
-- lists already have audit triggers).
create function settings_page() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  month_start date = date_trunc('month', now() at time zone 'Asia/Karachi')::date;
  cfg jsonb;
begin
  if not crm_private.is_manager() then raise exception 'Only an admin can do this'; end if;
  select values_json into cfg from settings;
  return jsonb_build_object(
    'me', auth.uid(),
    'users', coalesce((select jsonb_agg(jsonb_build_object(
        'id', u.id, 'full_name', u.full_name, 'calling_name', u.calling_name, 'email', u.email,
        'role', u.role, 'campaigns', u.campaigns, 'is_active', u.is_active,
        'companies', (select count(*) from companies c where c.owner_id = u.id and c.deleted_at is null),
        'jobs', (select count(*) from deals d where d.owner_id = u.id and crm_private.needs_deal_step(d)),
        'followups', (select count(*) from followups f where f.owner_id = u.id and f.status = 'open'),
        'dialer', (select count(*) from dialer_leads l where l.owner_id = u.id and l.status = 'open'))
      order by u.is_active desc, (u.role = 'bde'), u.full_name) from users u), '[]'),
    'daily', cfg->'team_daily_targets',
    'month', month_start,
    'month_targets', jsonb_build_object(
      'team', (select revenue_usd from targets where month = month_start and user_id is null and campaign is null),
      'estimating', (select revenue_usd from targets where month = month_start and user_id is null and campaign = 'estimating'),
      'design', (select revenue_usd from targets where month = month_start and user_id is null and campaign = 'design')),
    'commission', (select to_jsonb(r) from (select effective_from, mode, threshold_usd, base_pkr, step_usd, step_pkr
      from commission_rules where campaign is null order by effective_from desc limit 1) r),
    'stage_probability', cfg->'stage_probability',
    'default_deal_value', cfg->'default_deal_value',
    'lists', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'category', i.category, 'name', i.name, 'is_active', coalesce(i.is_active, true))
      order by i.category, i.name) from picklist_items i), '[]'),
    'sample_sets', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'campaign', s.campaign, 'trades', s.trades,
      'file_link', s.file_link, 'is_active', coalesce(s.is_active, true)) order by s.name) from sample_sets s), '[]'),
    'audit', coalesce((select jsonb_agg(to_jsonb(a) order by a.at desc) from (
      select l.id, l.at, coalesce(u.full_name, 'System') actor, lower(l.action) action, l.entity,
        coalesce(l.after->>'name', l.after->>'full_name', l.before->>'name', l.before->>'full_name') label
      from audit_log l left join users u on u.id = l.actor_id
      where l.entity in ('users', 'settings', 'commission_rules', 'picklist_items', 'payments')
        or (l.entity in ('companies', 'deals') and lower(l.action) = 'delete')
        or lower(l.action) in ('export', 'invite')
        or l.entity in ('templates', 'cadences')
      order by l.at desc limit 100) a), '[]'));
end $$;
revoke all on function settings_page() from public, anon;
grant execute on function settings_page() to authenticated;

create function settings_action(p jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  kind text = p->>'kind';
  me uuid = auth.uid();
  uid uuid; u users; takers uuid[]; n int; i int = 0; r record; amount numeric; day date; txt text; rid uuid;
begin
  if not crm_private.is_manager() then raise exception 'Only an admin can do this'; end if;

  if kind = 'user' then
    uid = (p->>'id')::uuid;
    select * into u from users where id = uid for update;
    if not found then raise exception 'Person not found'; end if;
    if btrim(coalesce(p->>'full_name', '')) = '' then raise exception 'Full name is needed'; end if;
    if p->>'role' not in ('bde', 'admin') then raise exception 'Pick BDE or Admin'; end if;
    -- The CRM must always have an admin who can sign in.
    if u.role in ('admin', 'manager') and p->>'role' = 'bde'
      and not exists (select from users where id <> uid and is_active and role in ('admin', 'manager')) then
      raise exception 'This is the only admin. Make someone else an admin first.';
    end if;
    update users set full_name = btrim(p->>'full_name'),
      calling_name = nullif(btrim(coalesce(p->>'calling_name', '')), ''),
      role = case when u.role = 'manager' and p->>'role' = 'admin' then u.role else (p->>'role')::user_role end,
      campaigns = coalesce((select array_agg(value::campaign) from jsonb_array_elements_text(p->'campaigns')), '{}')
    where id = uid;
    return uid;

  elsif kind = 'deactivate' then
    -- Hand over everything the person owns, then switch them off. "to" is one person or several;
    -- with several the companies are dealt out one by one, so the split is even.
    uid = (p->>'id')::uuid;
    if uid = me then raise exception 'You cannot deactivate yourself'; end if;
    select * into u from users where id = uid for update;
    if not found then raise exception 'Person not found'; end if;
    if not u.is_active then raise exception 'This person is already deactivated'; end if;
    if u.role in ('admin', 'manager') and not exists (select from users where id <> uid and is_active and role in ('admin', 'manager')) then
      raise exception 'This is the only admin. Make someone else an admin first.';
    end if;
    select coalesce(array_agg(value::uuid), '{}') into takers from jsonb_array_elements_text(coalesce(p->'to', '[]'));
    if exists (select from unnest(takers) t where t = uid or not exists (select from users x where x.id = t and x.is_active)) then
      raise exception 'Pick active people to take the work';
    end if;
    n = coalesce(array_length(takers, 1), 0);
    if n = 0 and (exists (select from companies where owner_id = uid and deleted_at is null)
        or exists (select from deals d where d.owner_id = uid and crm_private.needs_deal_step(d))
        or exists (select from followups where owner_id = uid and status = 'open')
        or exists (select from dialer_leads where owner_id = uid and status = 'open')) then
      raise exception 'Pick who takes their companies and follow-ups';
    end if;
    -- A company's jobs and open follow-ups move with it (the reassign rule).
    for r in select id from companies where owner_id = uid and deleted_at is null order by name, id loop
      update companies set owner_id = takers[1 + i % n] where id = r.id;
      i = i + 1;
    end loop;
    -- Anything left that sits on another person's company.
    for r in select id from deals d where d.owner_id = uid and d.deleted_at is null order by name, id loop
      update deals set owner_id = takers[1 + i % n] where id = r.id;
      i = i + 1;
    end loop;
    update followups f set owner_id = coalesce((select d.owner_id from deals d where d.id = f.deal_id),
        (select c.owner_id from companies c where c.id = f.company_id), takers[1])
      where f.owner_id = uid and f.status = 'open';
    for r in select id from dialer_leads where owner_id = uid and status = 'open' order by captured_at, id loop
      update dialer_leads set owner_id = takers[1 + i % n] where id = r.id;
      i = i + 1;
    end loop;
    update users set is_active = false where id = uid;
    insert into notifications(user_id, type, title, body, link)
    select t, 'handover', 'Work handed to you', 'You now have companies and follow-ups from ' || u.full_name || '.', '/crm#companies'
    from unnest(takers) t where t <> me;
    return uid;

  elsif kind = 'reactivate' then
    update users set is_active = true where id = (p->>'id')::uuid and not is_active returning id into uid;
    if uid is null then raise exception 'This person is already active'; end if;
    return uid;

  elsif kind = 'daily_targets' then
    if exists (select from unnest(array['followups', 'calls', 'samples']) k
        where coalesce(p->>k, '') !~ '^\d{1,3}$') then
      raise exception 'Type a whole number from 0 to 999 for each target';
    end if;
    update settings set values_json = jsonb_set(values_json, '{team_daily_targets}',
      jsonb_build_object('followups', (p->>'followups')::int, 'calls', (p->>'calls')::int, 'samples', (p->>'samples')::int))
      returning id into rid;
    return rid;

  elsif kind = 'month_targets' then
    day = date_trunc('month', coalesce(nullif(p->>'month', '')::date, (now() at time zone 'Asia/Karachi')::date))::date;
    for txt in select unnest(array['team', 'estimating', 'design']) loop
      amount = nullif(btrim(coalesce(p->>txt, '')), '')::numeric;
      if amount < 0 or amount > 9999999 then raise exception 'Type a target between 0 and 9,999,999'; end if;
      delete from targets where month = day and user_id is null
        and campaign is not distinct from (case when txt = 'team' then null else txt end)::campaign;
      if amount is not null then
        insert into targets(month, campaign, revenue_usd) values (day, (case when txt = 'team' then null else txt end)::campaign, amount);
      end if;
    end loop;
    select id into rid from settings;
    return rid;

  elsif kind = 'commission' then
    day = nullif(p->>'effective_from', '')::date;
    if day is null then raise exception 'Pick the date the rule starts'; end if;
    if (p->>'threshold_usd')::numeric < 0 or (p->>'step_usd')::numeric <= 0 or (p->>'base_pkr')::int < 0 or (p->>'step_pkr')::int < 0 then
      raise exception 'Check the commission numbers';
    end if;
    -- A new start date adds a rule and keeps the old one for the months before it.
    insert into commission_rules(effective_from, mode, campaign, threshold_usd, base_pkr, step_usd, step_pkr)
    values (day, 'combined', null, (p->>'threshold_usd')::numeric, (p->>'base_pkr')::int, (p->>'step_usd')::numeric, (p->>'step_pkr')::int)
    on conflict (effective_from, campaign) do update set mode = 'combined', threshold_usd = excluded.threshold_usd,
      base_pkr = excluded.base_pkr, step_usd = excluded.step_usd, step_pkr = excluded.step_pkr
    returning id into rid;
    return rid;

  elsif kind = 'numbers' then
    if exists (select from unnest(array['plans_received', 'price_sent']) k
        where coalesce((p->'stage_probability'->>k)::numeric, -1) not between 0 and 1) then
      raise exception 'Each stage percentage is from 0 to 100';
    end if;
    if exists (select from unnest(array['estimating', 'design']) k
        where coalesce((p->'default_deal_value'->>k)::numeric, -1) not between 0 and 999999) then
      raise exception 'Type a default job value from 0 to 999,999';
    end if;
    update settings set values_json = values_json
      || jsonb_build_object('stage_probability', jsonb_build_object(
          'plans_received', (p->'stage_probability'->>'plans_received')::numeric, 'price_sent', (p->'stage_probability'->>'price_sent')::numeric))
      || jsonb_build_object('default_deal_value', jsonb_build_object(
          'estimating', (p->'default_deal_value'->>'estimating')::numeric, 'design', (p->'default_deal_value'->>'design')::numeric))
      returning id into rid;
    return rid;

  elsif kind = 'list_item' then
    -- Add a choice, rename it, or switch it off. Nothing is deleted: old records keep their value.
    txt = btrim(coalesce(p->>'name', ''));
    if txt = '' then raise exception 'Name is needed'; end if;
    if length(txt) > 80 then raise exception 'Keep the name under 80 characters'; end if;
    if nullif(p->>'id', '') is null then
      if not exists (select from picklist_items where category = p->>'category') then raise exception 'Unknown list'; end if;
      if exists (select from picklist_items where category = p->>'category' and lower(name) = lower(txt)) then raise exception 'That choice is already on the list'; end if;
      insert into picklist_items(category, name) values (p->>'category', txt) returning id into rid;
    else
      update picklist_items set name = txt, is_active = coalesce((p->>'is_active')::boolean, is_active)
        where id = (p->>'id')::uuid returning id into rid;
      if rid is null then raise exception 'Choice not found'; end if;
    end if;
    return rid;

  elsif kind = 'sample_set' then
    txt = btrim(coalesce(p->>'name', ''));
    if txt = '' then raise exception 'Name is needed'; end if;
    if nullif(p->>'id', '') is null then
      insert into sample_sets(name, campaign, trades, file_link)
      values (txt, nullif(p->>'campaign', '')::campaign,
        (select array_agg(btrim(value)) from jsonb_array_elements_text(coalesce(p->'trades', '[]')) where btrim(value) <> ''),
        nullif(btrim(coalesce(p->>'file_link', '')), '')) returning id into rid;
    else
      update sample_sets set name = txt, campaign = nullif(p->>'campaign', '')::campaign,
        trades = (select array_agg(btrim(value)) from jsonb_array_elements_text(coalesce(p->'trades', '[]')) where btrim(value) <> ''),
        file_link = nullif(btrim(coalesce(p->>'file_link', '')), ''),
        is_active = coalesce((p->>'is_active')::boolean, is_active)
        where id = (p->>'id')::uuid returning id into rid;
      if rid is null then raise exception 'Sample set not found'; end if;
    end if;
    return rid;
  end if;
  raise exception 'Unknown settings action';
end $$;
revoke all on function settings_action(jsonb) from public, anon;
grant execute on function settings_action(jsonb) to authenticated;
