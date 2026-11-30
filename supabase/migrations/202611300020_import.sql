-- Stage 6C: the first import (PRODUCT-SPEC 11.4, decision 44). Admin only.
-- Rows arrive prepared by src/lib/import.ts as a jsonb array of:
--   {row, action: create | merge | skip, merge_into: {row} | {company}, reason,
--    name, company_type, trades[], first_name, last_name, title, is_dm, email, extra_emails[], phone,
--    city, state, zone, source, campaigns[], lifecycle, samples_date, first_date, note, owner,
--    next: {channel, purpose, date, triage}, raw}

-- Duplicate results for every row: matches in the database (the New prospect guard) and
-- matches inside the file itself (same normalized name, email, phone or work domain).
create function import_check(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, extensions as $$
declare r jsonb; result jsonb = '[]';
begin
  if crm_private.my_role() is distinct from 'admin' then raise exception 'Only an admin can import'; end if;
  for r in select value from jsonb_array_elements(p) loop
    result = result || jsonb_build_array(jsonb_build_object(
      'row', r->'row',
      'existing', coalesce((
        select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'owner', m.owner,
          'reason', m.reason, 'blocking', m.blocking))
        from prospect_matches(jsonb_build_object('name', r->>'name', 'email', r->>'email', 'phone', r->>'phone')) m), '[]'),
      'in_file', coalesce((
        select jsonb_agg(jsonb_build_object('row', o->'row', 'reason', case
            when normalize_company(o->>'name') = normalize_company(r->>'name') then 'name'
            when lower(trim(o->>'email')) = lower(trim(r->>'email')) then 'email'
            when crm_private.phone_key(o->>'phone') = crm_private.phone_key(r->>'phone') then 'phone'
            else 'domain' end) order by (o->>'row')::int)
        from jsonb_array_elements(p) o
        where o->'row' <> r->'row' and (
          normalize_company(o->>'name') = normalize_company(r->>'name')
          or nullif(lower(trim(o->>'email')), '') = lower(trim(r->>'email'))
          or crm_private.phone_key(o->>'phone') = crm_private.phone_key(r->>'phone')
          or crm_private.work_domain(o->>'email') = crm_private.work_domain(r->>'email'))), '[]')));
  end loop;
  return result;
end $$;

-- Loads the rows in one transaction, so the follow-up rule is checked once at the end and a
-- failure leaves nothing behind. Every row is logged in import_rows with its original data.
create function import_load(file_name text, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  r jsonb; imp uuid; cid uuid; person uuid; at_noon timestamptz;
  made jsonb = '{}'; created int = 0; merged int = 0; skipped int = 0; triage int = 0;
begin
  if crm_private.my_role() is distinct from 'admin' then raise exception 'Only an admin can import'; end if;
  insert into imports(file_name, mapping, status, created_by)
  values (file_name, '{"format": "followup-sheet-clean"}', 'running', auth.uid()) returning id into imp;
  for r in select value from jsonb_array_elements(p) order by (value->>'row')::int loop
    if r->>'action' = 'skip' then
      insert into import_rows(import_id, row_number, raw, result, message)
      values (imp, (r->>'row')::int, r->'raw', 'skipped', r->>'reason');
      skipped = skipped + 1;
      continue;
    end if;

    if r->>'action' = 'merge' then
      cid = coalesce((r->'merge_into'->>'company')::uuid, (made->>(r->'merge_into'->>'row'))::uuid);
      if cid is null then raise exception 'Row %: the row it merges into was not created', r->>'row'; end if;
    else
      insert into companies(name, company_type, trades, city, state, timezone, lifecycle, source,
        campaigns, owner_id, phone_main, first_contacted_at, samples_sent_at)
      values (trim(r->>'name'), nullif(r->>'company_type', '')::company_type,
        array(select jsonb_array_elements_text(r->'trades')),
        nullif(r->>'city', ''), nullif(r->>'state', ''), r->>'zone',
        (r->>'lifecycle')::company_lifecycle, nullif(r->>'source', ''),
        array(select jsonb_array_elements_text(r->'campaigns'))::campaign[],
        nullif(r->>'owner', '')::uuid, nullif(r->>'phone', ''),
        (nullif(r->>'first_date', '')::date + time '12:00') at time zone (r->>'zone'),
        (nullif(r->>'samples_date', '')::date + time '12:00') at time zone (r->>'zone'))
      returning id into cid;
      made = made || jsonb_build_object(r->>'row', cid);
    end if;

    person = null;
    if coalesce(nullif(trim(r->>'first_name'), ''), nullif(trim(r->>'email'), ''), nullif(trim(r->>'phone'), '')) is not null
      and not exists (select from contacts c where c.company_id = cid and c.deleted_at is null and (
        lower(c.email) = lower(trim(r->>'email'))
        or (nullif(trim(r->>'first_name'), '') is not null and lower(c.first_name) = lower(trim(r->>'first_name'))
            and lower(coalesce(c.last_name, '')) = lower(trim(coalesce(r->>'last_name', '')))))) then
      insert into contacts(company_id, first_name, last_name, title, is_decision_maker, email, extra_emails, phone)
      values (cid, nullif(trim(r->>'first_name'), ''), nullif(trim(r->>'last_name'), ''), nullif(trim(r->>'title'), ''),
        -- The first contact of a company is its decision maker until a BDE says otherwise.
        coalesce((r->>'is_dm')::boolean, false) or not exists (select from contacts c where c.company_id = cid and c.deleted_at is null),
        nullif(lower(trim(r->>'email')), ''),
        nullif(array(select lower(trim(e)) from jsonb_array_elements_text(r->'extra_emails') e), '{}'),
        nullif(r->>'phone', ''))
      returning id into person;
    end if;

    if r->>'action' = 'create' and nullif(r->>'samples_date', '') is not null then
      insert into activities(company_id, contact_id, type, source, occurred_at, meta)
      values (cid, person, 'samples_sent', 'import',
        (nullif(r->>'samples_date', '')::date + time '12:00') at time zone (r->>'zone'), jsonb_build_object('import', imp));
    end if;

    if nullif(trim(r->>'note'), '') is not null then
      at_noon = coalesce((nullif(r->>'first_date', '')::date + time '12:00') at time zone (r->>'zone'), now());
      insert into activities(company_id, contact_id, type, direction, source, occurred_at, body, meta)
      values (cid, person, 'note', 'internal', 'import', at_noon, trim(r->>'note'),
        jsonb_build_object('import', imp, 'original', r->'raw'));
    end if;

    if r->>'action' = 'create' then
      insert into followups(company_id, channel, purpose, due_date, is_triage)
      values (cid, (r->'next'->>'channel')::channel, r->'next'->>'purpose', (r->'next'->>'date')::date,
        coalesce((r->'next'->>'triage')::boolean, false));
      if coalesce((r->'next'->>'triage')::boolean, false) then triage = triage + 1; end if;
      created = created + 1;
    else
      merged = merged + 1;
    end if;

    insert into import_rows(import_id, row_number, raw, result, company_id, message)
    values (imp, (r->>'row')::int, r->'raw', case when r->>'action' = 'create' then 'created' else 'merged' end,
      cid, nullif(r->>'reason', ''));
  end loop;

  update imports set status = 'done',
    counts = jsonb_build_object('created', created, 'merged', merged, 'skipped', skipped, 'triage', triage)
  where id = imp;
  insert into audit_log(actor_id, action, entity, entity_id, after)
  values (auth.uid(), 'IMPORT', 'imports', imp,
    jsonb_build_object('file', file_name, 'created', created, 'merged', merged, 'skipped', skipped));
  return jsonb_build_object('import', imp, 'created', created, 'merged', merged, 'skipped', skipped, 'triage', triage);
end $$;

revoke all on function import_check(jsonb), import_load(text, jsonb) from public, anon;
grant execute on function import_check(jsonb), import_load(text, jsonb) to authenticated;
