-- R8 (decision 85): a second unanswered call on a follow-up due today, or overdue, counts as done
-- for the day in "Follow-ups today" when the next try is set for a later day. The follow-up is
-- closed as done and the next one opens on the chosen date at the same cadence step, so the
-- cadence still does not move on (decision 65). A next try later the same day keeps the follow-up
-- open (still due today), so redialing cannot raise the count. A second try on a follow-up due
-- later keeps that follow-up and only moves its date, as before.
-- The rest of submit_work is unchanged from migration 23.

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
   if due_day <= shift_day(now()) and coalesce(shift_day(stamp), day) > shift_day(now()) then
    update followups set status = 'done', completed_at = now(), completed_by = auth.uid(), completed_activity_id = act where id = f.id;
    insert into followups(company_id, deal_id, channel, purpose, due_date, due_at, cadence_run_id, cadence_step, template_id)
    values (cid, f.deal_id, ch, why, case when stamp is null then day end, stamp, f.cadence_run_id, f.cadence_step, f.template_id);
   else
    update followups set channel = ch, purpose = why, due_date = case when stamp is null then day end, due_at = stamp where id = f.id;
   end if;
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
