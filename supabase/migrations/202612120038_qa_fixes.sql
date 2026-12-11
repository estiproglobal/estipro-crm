-- QA pass of 11 Dec (docs/QA-REPORT-2026-12-11.md, decision 110).

-- Item 7: money targets for this month or next month, so January can be set in December.
create function month_targets(m date default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  this_month date = date_trunc('month', (now() at time zone 'Asia/Karachi'))::date;
  day date = date_trunc('month', coalesce(m, this_month))::date;
begin
  if not crm_private.is_manager() then raise exception 'Only an admin can do this'; end if;
  if day not in (this_month, (this_month + interval '1 month')::date) then raise exception 'Pick this month or next month'; end if;
  return jsonb_build_object(
    'month', day,
    'team', (select revenue_usd from targets where month = day and user_id is null and campaign is null),
    'estimating', (select revenue_usd from targets where month = day and user_id is null and campaign = 'estimating'),
    'design', (select revenue_usd from targets where month = day and user_id is null and campaign = 'design'),
    'reps', coalesce((select jsonb_object_agg(t.user_id, t.revenue_usd) from targets t
      where t.month = day and t.user_id is not null and t.campaign is null), '{}'));
end $$;
revoke all on function month_targets(date) from public, anon;
grant execute on function month_targets(date) to authenticated;

-- One BDE's money target for this month or next month. Empty clears it.
create function set_rep_target(p jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  this_month date = date_trunc('month', (now() at time zone 'Asia/Karachi'))::date;
  day date = date_trunc('month', coalesce(nullif(p->>'month', '')::date, this_month))::date;
  rep uuid = nullif(p->>'user', '')::uuid;
  amount numeric;
  rid uuid;
begin
  if not crm_private.is_manager() then raise exception 'Only an admin can do this'; end if;
  if day not in (this_month, (this_month + interval '1 month')::date) then raise exception 'Pick this month or next month'; end if;
  if rep is null or not exists (select from users where id = rep) then raise exception 'Person not found'; end if;
  amount = nullif(btrim(coalesce(p->>'amount', '')), '')::numeric;
  if amount < 0 or amount > 9999999 then raise exception 'Type a target between 0 and 9,999,999'; end if;
  delete from targets where month = day and user_id = rep and campaign is null;
  if amount is not null then
    insert into targets(month, user_id, revenue_usd) values (day, rep, amount) returning id into rid;
  end if;
  return coalesce(rid, rep);
end $$;
revoke all on function set_rep_target(jsonb) from public, anon;
grant execute on function set_rep_target(jsonb) to authenticated;

-- Item 4: Dialer mode's match check names a company and its owner, as the duplicate guard does.
-- The next step date shows only on the BDE's own company (decision 109 replaces decision 59).
create or replace function dialer_matches(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare digits text = nullif(right(regexp_replace(coalesce(p->>'phone', ''), '[^0-9]', '', 'g'), 10), '');
 mail text = nullif(lower(trim(p->>'email')), ''); lead uuid = nullif(p->>'id', '')::uuid;
begin
  if crm_private.my_role() is null then return '{}'::jsonb; end if;
  return jsonb_build_object(
    'crm', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'ref', c.ref, 'owner', m.owner,
        'mine', m.owner_id = auth.uid(), 'reason', m.reason,
        'due', case when m.owner_id = auth.uid() or crm_private.is_manager() then s.due end) order by m.blocking desc, m.name)
      from prospect_matches(jsonb_build_object('name', p->>'company', 'email', mail, 'phone', case when length(coalesce(digits, '')) >= 7 then p->>'phone' end)) m
      join companies c on c.id = m.id left join lateral crm_private.open_step(m.id, null, true) s on true
      where m.blocking), '[]'),
    'captures', coalesce((select jsonb_agg(jsonb_build_object('who', u.full_name, 'mine', d.owner_id = auth.uid(), 'at', d.captured_at) order by d.captured_at desc)
      from dialer_leads d join users u on u.id = d.owner_id
      where d.status = 'open' and d.id is distinct from lead
        and ((digits is not null and length(digits) >= 7 and d.phone_digits = digits) or (mail is not null and lower(d.email) = mail))), '[]'));
end $$;
