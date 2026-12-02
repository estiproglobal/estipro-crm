-- Stage 6D, batch B: follow-up and cadence logic (QA items 4, 5, 6, 14, 15; decisions 57 and 58).

-- 1. Logging (submit_work) -------------------------------------------------------------------
-- * A note never completes or moves a follow-up (decision 57). Mode 'note', or a 'log' of a note.
-- * A second no-answer, voicemail or gatekeeper call on the same job in one shift day logs the
--   call and keeps the cadence step: the open follow-up takes the new date but not a new step.
-- * Snooze never moves a follow-up earlier than it was due (QA item 14).
-- * A connected call can also record samples sent (the stage row on a New lead, QA item 15).
-- * The follow-up is marked done before the samples activity starts the Samples cadence, so the
--   cadence cannot rewrite the due date of the follow-up being completed (decision 58 counts it).
create or replace function submit_work(mode text, p jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare f followups; c companies; d deals; cr cadence_runs; ck text; idx int; run uuid; next_tpl uuid;
 cid uuid = (p->>'company')::uuid; tid uuid = (p->>'task')::uuid; request_token uuid = (p->>'token')::uuid; person uuid = (p->>'contact')::uuid;
 act uuid; day date = (p->>'date')::date; ch channel = (p->>'channel')::channel; why text = trim(p->>'purpose'); kind activity_type = (p->>'type')::activity_type;
 outcome call_outcome = (p->>'outcome')::call_outcome; stamp timestamptz; local_stamp timestamp; sets uuid[]; prior crm_private.log_receipts; suggestion jsonb;
 new_decision date = (p->>'decision')::date; due_day date; retry boolean = false; with_samples boolean = false;
begin
 if crm_private.my_role() is null or not crm_private.can_edit_company(cid) then raise exception 'This record is read-only'; end if;
 select * into strict c from companies where id = cid and deleted_at is null for update;
 if c.lifecycle in ('not_a_fit', 'do_not_contact') then raise exception 'This company is closed'; end if;
 if request_token is null then raise exception 'Refresh the record and try again'; end if;
 select * into prior from crm_private.log_receipts where log_receipts.token = request_token;
 if found then if prior.task = tid and prior.author = auth.uid() then return prior.activity; end if; raise exception 'Refresh this record'; end if;
 select * into f from followups where id = tid and company_id = cid and status = 'open' for update;
 if not found or f.updated_at is distinct from (p->>'revision')::timestamptz then raise exception 'This follow-up changed. Refresh the record before logging.'; end if;
 if f.deal_id is not null then select * into strict d from deals where id = f.deal_id; end if;
 if person is not null and not exists (select from contacts where id = person and company_id = cid and deleted_at is null) then raise exception 'Choose a contact at this company'; end if;

 -- A note: the activity only. The follow-up and its cadence step stay as they are.
 if mode = 'note' or (mode = 'log' and kind = 'note') then
  if nullif(trim(p->>'body'), '') is null then raise exception 'Write the note first'; end if;
  insert into activities(company_id, deal_id, contact_id, type, direction, body)
  values (cid, f.deal_id, person, 'note', 'internal', trim(p->>'body')) returning id into act;
  insert into crm_private.log_receipts values (request_token, auth.uid(), tid, act);
  return act;
 end if;

 if day is null then raise exception 'Choose the next follow-up date'; end if;
 if nullif(p->>'time', '') is not null then
  local_stamp = day + (p->>'time')::time; stamp = local_stamp at time zone c.timezone;
  if stamp at time zone c.timezone <> local_stamp then raise exception 'This local time falls in the daylight saving change'; end if;
 end if;
 if (stamp is not null and stamp <= now()) or (stamp is null and day < shift_day(now())) then raise exception 'Choose a future follow-up'; end if;
 due_day = coalesce(f.due_date, shift_day(f.due_at));

 if mode = 'snooze' then
  if coalesce(shift_day(stamp), day) < due_day or (stamp is not null and f.due_at is not null and stamp < f.due_at) then
   raise exception 'Snooze moves a follow-up later. Pick a day on or after it is due.';
  end if;
  update followups set due_date = case when stamp is null then day end, due_at = stamp, snooze_count = snooze_count + 1 where id = f.id;
 elsif mode = 'log' then
  if kind is null or kind not in ('call', 'email', 'text', 'meeting', 'samples_sent', 'linkedin', 'facebook', 'other') or ch is null or nullif(why, '') is null then raise exception 'Choose an activity, next channel and purpose'; end if;
  if kind = 'call' and outcome is null then raise exception 'Pick a call outcome'; end if;
  if kind in ('text', 'email', 'meeting') and nullif(trim(p->>'body'), '') is null then raise exception 'Enter the activity details'; end if;
  select array(select jsonb_array_elements_text(coalesce(p->'samples', '[]'))::uuid) into sets;
  with_samples = kind = 'call' and f.deal_id is null and cardinality(sets) > 0;
  if (kind = 'samples_sent' or with_samples) and (cardinality(sets) = 0 or exists (select from unnest(sets) s where not exists (select from sample_sets where id = s and is_active))) then raise exception 'Choose the sample sets that were sent'; end if;
  if d.stage = 'price_sent' and d.bid_due_date < (now() at time zone c.timezone)::date and coalesce(d.decision_due_date, d.bid_due_date) < (now() at time zone c.timezone)::date then
   if new_decision is null or new_decision < (now() at time zone c.timezone)::date then raise exception 'Set a new decision date for this past bid'; end if;
   update deals set decision_due_date = new_decision where id = d.id;
  end if;
  retry = kind = 'call' and outcome in ('no_answer', 'voicemail', 'gatekeeper') and exists (
   select from activities a where a.company_id = cid and a.deal_id is not distinct from f.deal_id and a.type = 'call'
    and a.outcome in ('no_answer', 'voicemail', 'gatekeeper') and a.deleted_at is null and shift_day(a.occurred_at) = shift_day(now()));

  if retry then
   insert into activities(company_id, deal_id, contact_id, type, direction, outcome, subject, body, duration_sec)
   values (cid, f.deal_id, person, 'call', 'outbound', outcome::text, nullif(trim(p->>'subject'), ''), nullif(trim(p->>'body'), ''), (p->>'duration')::int) returning id into act;
   update followups set channel = ch, purpose = why, due_date = case when stamp is null then day end, due_at = stamp where id = f.id;
  else
   update followups set status = 'done', completed_at = now(), completed_by = auth.uid() where id = tid;
   insert into activities(company_id, deal_id, contact_id, type, direction, outcome, subject, body, duration_sec, sample_set_ids)
   values (cid, case when kind <> 'samples_sent' then f.deal_id end, person, kind, 'outbound', case when kind = 'call' then outcome::text end,
    nullif(trim(p->>'subject'), ''), nullif(trim(p->>'body'), ''), (p->>'duration')::int, case when kind = 'samples_sent' then sets end) returning id into act;
   if with_samples then
    insert into activities(company_id, contact_id, type, direction, sample_set_ids) values (cid, person, 'samples_sent', 'outbound', sets);
   end if;
   update followups set completed_activity_id = act where id = tid;
   select * into cr from cadence_runs where id = f.cadence_run_id and status = 'active' for update;
   if found and not ((kind = 'samples_sent' or with_samples) and f.deal_id is null) then
    select key into ck from cadences where id = cr.cadence_id; idx = cr.current_step + 1; suggestion = crm_private.cadence_step(cr.id, idx);
    if suggestion is null then
     update cadence_runs set status = 'finished' where id = cr.id;
     if ck in ('samples', 'lost') then update companies set lifecycle = 'nurture', nurture_reason = coalesce(nurture_reason, 'Completed follow-up cadence') where id = cid; end if;
     if ck = 'payment' then insert into notifications(user_id, type, title, body, link) select manager_id, 'payment_chase', 'Payment follow-up needs review', c.name, '/crm#companies/' || cid from users where id = c.owner_id and manager_id is not null; end if;
    else run = cr.id; update cadence_runs set current_step = idx where id = run;
     select id into next_tpl from templates where name = suggestion->>'template_key' and is_active limit 1;
    end if;
   end if;
   insert into followups(company_id, deal_id, channel, purpose, due_date, due_at, cadence_run_id, cadence_step, template_id)
   values (cid, f.deal_id, ch, why, case when stamp is null then day end, stamp, run, case when run is not null then idx end, next_tpl);
  end if;
 else raise exception 'Unknown logging action'; end if;
 insert into crm_private.log_receipts values (request_token, auth.uid(), tid, act);
 return act;
end $$;

-- Bulk snooze from the Companies list follows the same rule as the composer (QA item 14).
create function crm_private.snooze_guard() returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
 if new.snooze_count > old.snooze_count and coalesce(new.due_date, shift_day(new.due_at)) < coalesce(old.due_date, shift_day(old.due_at)) then
  raise exception 'Snooze moves a follow-up later. Pick a day on or after it is due.';
 end if;
 return new;
end $$;
create trigger snooze_guard before update of snooze_count on followups for each row execute function crm_private.snooze_guard();
revoke all on function crm_private.snooze_guard() from public, anon, authenticated;

-- 2. Lead stage moves start the new cadence on the open follow-up (QA item 4). --------------------
-- From the stage ladder the open company follow-up becomes the new cadence's first step; Awaiting
-- project counts from the expected date (decision 35). When the BDE logs a call and moves the
-- stage in one go, the next step they just chose is kept.
create or replace function crm_private.lead_stage_changes() returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare kind text; anchor timestamptz = now(); keep boolean = coalesce(current_setting('crm.keep_next_step', true), '') = 'on';
begin
  if tg_op = 'UPDATE' and new.lead_stage is not distinct from old.lead_stage then return null; end if;
  if tg_op = 'UPDATE' then
    insert into activities(company_id, type, source, direction, meta)
    values (new.id, 'stage_change', 'system', 'internal',
      jsonb_build_object('scope', 'lead', 'from_stage', old.lead_stage, 'to_stage', new.lead_stage,
        'awaiting_job', new.awaiting_job, 'awaiting_expected_date', new.awaiting_expected_date));
  end if;
  if exists (select from deals d where d.company_id = new.id and crm_private.needs_deal_step(d)) then return null; end if;
  kind = case new.lead_stage when 'new_lead' then 'new' when 'project_asked' then 'asked' when 'awaiting_project' then 'awaiting' end;
  if new.lead_stage = 'awaiting_project' then
    anchor = (new.awaiting_expected_date + time '12:00') at time zone new.timezone;
  end if;
  if kind is not null then perform crm_private.begin_cadence(new.id, null, kind, anchor, not keep); end if;
  return null;
end $$;

create or replace function submit_work_and_move(mode text, p jsonb) returns uuid
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare act uuid;
begin
  act = submit_work(mode, p);
  if nullif(p->>'lead_stage', '') is not null then
    perform set_config('crm.keep_next_step', 'on', true);
    perform move_lead_stage((p->>'company')::uuid, (p->>'lead_stage')::lead_stage,
      p->>'awaiting_job', nullif(p->>'awaiting_expected_date', '')::date);
    perform set_config('crm.keep_next_step', '', true);
  end if;
  return act;
end $$;

-- A cadence's first step never lands in the past: an expected date that has gone by means call now.
create or replace function crm_private.begin_cadence(cid uuid, did uuid, kind text, anchor timestamptz, replace_step boolean default true) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare template uuid; run uuid; step jsonb; first_day date;
begin
 perform 1 from companies where id = cid and deleted_at is null and lifecycle not in ('not_a_fit', 'do_not_contact') for update;
 if not found then return null; end if;
 select id into template from cadences where key = kind and is_active;
 if not found then return null; end if;
 update cadence_runs set status = 'stopped' where company_id = cid and deal_id is not distinct from did and status = 'active';
 insert into cadence_runs(cadence_id, company_id, deal_id, started_at, current_step) values (template, cid, did, anchor, 0) returning id into run;
 step = crm_private.cadence_step(run, 0);
 first_day = greatest((step->>'date')::date, shift_day(now()));
 update followups set cadence_run_id = run, cadence_step = 0,
  due_date = case when replace_step then first_day else due_date end,
  due_at = case when replace_step then null else due_at end,
  channel = case when replace_step then (step->>'channel')::channel else channel end,
  purpose = case when replace_step then step->>'purpose' else purpose end,
  template_id = (select id from templates where name = step->>'template_key' and is_active limit 1)
 where company_id = cid and deal_id is not distinct from did and status = 'open';
 return run;
end $$;
revoke all on function crm_private.begin_cadence(uuid, uuid, text, timestamptz, boolean), crm_private.lead_stage_changes() from public, anon, authenticated;

-- 3. "Follow-ups today" (decision 58, QA item 6) ------------------------------------------------
-- Due today or overdue going into today, done or not, out of all that were due. Early completions
-- count on their own due day. Work done on a company that later closed still counts.
create function crm_private.followup_tally(rep uuid, day_key date) returns jsonb
language sql stable security definer set search_path = pg_catalog, public as $$
 select jsonb_build_object('done', count(*) filter (where f.status = 'done'), 'due', count(*))
 from followups f join companies c on c.id = f.company_id and c.deleted_at is null
 where f.owner_id = rep and not f.is_triage and (
  (f.status = 'open' and coalesce(f.due_date, shift_day(f.due_at)) <= day_key and c.lifecycle not in ('not_a_fit', 'do_not_contact')
   and not exists (select from payments p where p.deal_id = f.deal_id and p.verified_at is null))
  or (f.status = 'done' and (coalesce(f.due_date, shift_day(f.due_at)) = day_key
   or (coalesce(f.due_date, shift_day(f.due_at)) < day_key and shift_day(f.completed_at) = day_key))))
$$;
revoke all on function crm_private.followup_tally(uuid, date) from public, anon, authenticated;

alter function today_dashboard() rename to today_base_dashboard;
create function today_dashboard() returns jsonb language sql stable security definer set search_path = pg_catalog, public as $$
 select today_base_dashboard() || jsonb_build_object('followups', crm_private.followup_tally(auth.uid(), shift_day(now())))
$$;
revoke all on function today_base_dashboard(), today_dashboard() from public, anon;
grant execute on function today_dashboard() to authenticated;
