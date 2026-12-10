-- Stage 7B, first part (PLAN-7 section 2a): the admin actions that had no screen and, for some,
-- no working path: check a payment, remove a payment recorded by mistake, move a job back,
-- reopen a job, reopen a closed company. Every action keeps the follow-up rule
-- (DATA-MODEL section 5): the ones that open a record again ask for its next step.

-- 1. The company page lists each job's payments, so an admin can check or remove one there. --------
create or replace function company_stage_detail(company uuid) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object('stage', jsonb_build_object(
  'lead_stage', c.lead_stage, 'lead_stage_at', c.lead_stage_at, 'lifecycle', c.lifecycle,
  'awaiting_job', c.awaiting_job, 'awaiting_expected_date', c.awaiting_expected_date,
  'reached', jsonb_build_object(
    'new_lead', least(c.first_contacted_at, c.samples_sent_at, c.created_at),
    'samples_sent', c.samples_sent_at,
    'project_asked', (select max(occurred_at) from activities a where a.company_id = c.id and a.type = 'stage_change' and a.meta->>'scope' = 'lead' and a.meta->>'to_stage' = 'project_asked'),
    'awaiting_project', (select max(occurred_at) from activities a where a.company_id = c.id and a.type = 'stage_change' and a.meta->>'scope' = 'lead' and a.meta->>'to_stage' = 'awaiting_project')),
  'jobs', coalesce((select jsonb_agg(to_jsonb(j) order by j.plans_received_at desc) from (
    select d.id, d.ref, d.name, d.stage, d.campaign, d.price_amount, d.expected_value, d.bid_due_date, d.no_bid_date,
      d.decision_due_date, d.delivery_date, d.payment_terms, d.payment_status, d.won_amount, d.amount_paid,
      d.delivered_at, d.won_at, d.lost_at, d.lost_reason, d.plans_received_at, d.price_sent_at, d.priced_by,
      d.package_confirmed, d.project_city, d.project_state, d.scope_notes, d.drawings_link, d.design_qualifiers,
      coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'amount', p.amount, 'received_at', p.received_at,
        'method', p.method, 'note', p.note, 'checked', p.verified_at is not null) order by p.created_at)
        from payments p where p.deal_id = d.id), '[]') payments
    from deals d where d.company_id = c.id and d.deleted_at is null) j), '[]')))
from companies c where c.id = company
$$;

-- 2. Payments waiting for an admin's check, oldest first. Empty for a BDE. -------------------------
create function payments_waiting() returns jsonb
language sql stable security definer set search_path = pg_catalog, public as $$
 select coalesce(jsonb_agg(to_jsonb(r) order by r.recorded_at), '[]') from (
  select p.id, p.amount, p.received_at, p.method, p.note, p.created_at recorded_at,
   d.id deal_id, d.ref job_ref, d.name job, d.won_amount,
   c.id company_id, c.ref company_ref, c.name company, coalesce(u.full_name, 'Pool') owner
  from payments p join deals d on d.id = p.deal_id and d.deleted_at is null
   join companies c on c.id = d.company_id and c.deleted_at is null
   left join users u on u.id = d.owner_id
  where p.verified_at is null and coalesce(crm_private.is_manager(), false)) r
$$;
revoke all on function payments_waiting() from public, anon;
grant execute on function payments_waiting() to authenticated;

-- 3. The admin actions. ---------------------------------------------------------------------------
-- p: {kind, payment?, deal?, company?, reason?, next?: {channel, purpose, date}}
-- kinds: check_payment, reject_payment, move_back, reopen_job, reopen_company
create function admin_action(p jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  kind text = p->>'kind';
  nxt jsonb = coalesce(p->'next', '{}'::jsonb);
  why text = nullif(trim(p->>'reason'), '');
  has_next boolean = nullif(nxt->>'date', '') is not null and nullif(trim(nxt->>'purpose'), '') is not null;
  pay payments; d deals; c companies; job deals;
  me text; cid uuid; added int = 0; prior text;
begin
  if not coalesce(crm_private.is_manager(), false) then raise exception 'Only an admin can do this'; end if;
  select full_name into me from users where id = auth.uid();

  if kind in ('check_payment', 'reject_payment') then
    select * into pay from payments where id = nullif(p->>'payment', '')::uuid for update;
    if not found then raise exception 'This payment is no longer there. Refresh the page.'; end if;
    select * into strict d from deals where id = pay.deal_id;
    cid = d.company_id;
    if pay.verified_at is not null then
      raise exception '%', case kind when 'check_payment' then 'This payment is already checked.'
        else 'A checked payment cannot be removed here. It already counts as paid.' end;
    end if;
    if kind = 'check_payment' then
      update payments set verified_at = now() where id = pay.id;
      insert into notifications(user_id, type, title, body, link)
      select d.owner_id, 'payment_checked', 'Payment checked',
        to_char(pay.amount, 'FM$999,999,990.00') || ' on ' || d.name || ' now counts as paid.', '/crm#companies/' || cid
      where d.owner_id is not null and d.owner_id <> auth.uid();
    else
      if why is null then raise exception 'Say why this payment is being removed'; end if;
      delete from payments where id = pay.id;
      insert into activities(company_id, deal_id, type, source, direction, subject, body)
      values (cid, d.id, 'system', 'system', 'internal', 'Payment removed',
        to_char(pay.amount, 'FM$999,999,990.00') || ' removed by ' || coalesce(me, 'an admin') || ': ' || why);
      insert into notifications(user_id, type, title, body, link)
      select d.owner_id, 'payment_removed', 'Payment removed',
        to_char(pay.amount, 'FM$999,999,990.00') || ' on ' || d.name || ' was removed: ' || why, '/crm#companies/' || cid
      where d.owner_id is not null and d.owner_id <> auth.uid();
    end if;

  elsif kind in ('move_back', 'reopen_job') then
    select * into d from deals where id = nullif(p->>'deal', '')::uuid and deleted_at is null for update;
    if not found then raise exception 'Refresh the record and try again'; end if;
    cid = d.company_id;
    select * into strict c from companies where id = cid for update;
    if c.lifecycle in ('not_a_fit', 'do_not_contact') then raise exception 'This company is closed. Reopen the company first.'; end if;
    if kind = 'move_back' then
      if d.stage <> 'price_sent' then raise exception 'Only a job at Price sent can move back to Plans received'; end if;
      update deals set stage = 'plans_received' where id = d.id;
      -- The job keeps its one open step. A new one replaces it only when the admin set it.
      if has_next then
        update followups set channel = coalesce(nullif(nxt->>'channel', ''), 'call')::channel, purpose = trim(nxt->>'purpose'),
          due_date = (nxt->>'date')::date, due_at = null, cadence_run_id = null, cadence_step = null
        where deal_id = d.id and status = 'open';
      end if;
    else
      if d.stage not in ('won', 'lost') then raise exception 'Only a won or lost job can be reopened'; end if;
      if exists (select from payments where deal_id = d.id and verified_at is not null) then
        raise exception 'This job has a checked payment, so it stays won.';
      end if;
      if exists (select from payments where deal_id = d.id) then
        raise exception 'Check or remove the payment on this job first.';
      end if;
      if not has_next then raise exception 'Set the next step for this job'; end if;
      update deals set stage = case when d.price_amount is not null then 'price_sent' else 'plans_received' end::deal_stage,
        lost_reason = null, lost_note = null where id = d.id;
      -- One step on the job, none on the company while a job is open.
      update followups set status = 'cancelled' where company_id = cid and status = 'open' and (deal_id is null or deal_id = d.id);
      insert into followups(company_id, deal_id, channel, purpose, due_date)
      values (cid, d.id, coalesce(nullif(nxt->>'channel', ''), 'call')::channel, trim(nxt->>'purpose'), (nxt->>'date')::date);
    end if;
    -- The admin's step stands on its own: no cadence run is left pointing at nothing.
    update cadence_runs set status = 'stopped' where deal_id = d.id and status = 'active'
      and not exists (select from followups f where f.cadence_run_id = cadence_runs.id and f.status = 'open');

  elsif kind = 'reopen_company' then
    cid = nullif(p->>'company', '')::uuid;
    select * into c from companies where id = cid and deleted_at is null for update;
    if not found then raise exception 'Refresh the record and try again'; end if;
    if c.lifecycle not in ('not_a_fit', 'do_not_contact') then raise exception 'This company is not closed'; end if;
    if not has_next then raise exception 'Set the next step for this company'; end if;
    -- Back to where it was before it was closed (the closing entry on the timeline says), unless
    -- that was Nurture: a reopened company is worked again, so it gets its plain stage.
    select a.meta->>'from_stage' into prior from activities a
    where a.company_id = cid and a.type = 'stage_change' and a.meta->>'scope' = 'lifecycle' and a.meta->>'to_stage' = c.lifecycle::text
    order by a.occurred_at desc, a.created_at desc limit 1;
    update companies set not_a_fit_reason = null,
      lifecycle = case when exists (select from deals x where x.company_id = cid and x.deleted_at is null and x.stage = 'won') then 'client'
        when prior in ('lead', 'samples_sent', 'client') then prior
        when c.samples_sent_at is not null then 'samples_sent' else 'lead' end::company_lifecycle
    where id = cid;
    -- Jobs left open on a Do not contact company each get the step; otherwise the company does.
    for job in select * from deals x where x.company_id = cid and crm_private.needs_deal_step(x) loop
      if not exists (select from followups where deal_id = job.id and status = 'open') then
        insert into followups(company_id, deal_id, channel, purpose, due_date)
        values (cid, job.id, coalesce(nullif(nxt->>'channel', ''), 'call')::channel, trim(nxt->>'purpose'), (nxt->>'date')::date);
      end if;
      added = added + 1;
    end loop;
    if added = 0 then
      insert into followups(company_id, channel, purpose, due_date)
      values (cid, coalesce(nullif(nxt->>'channel', ''), 'call')::channel, trim(nxt->>'purpose'), (nxt->>'date')::date);
    end if;
    insert into activities(company_id, type, source, direction, subject, body)
    values (cid, 'system', 'system', 'internal', 'Company reopened', 'Reopened by ' || coalesce(me, 'an admin') || coalesce('. Was closed: ' || c.not_a_fit_reason, ''));
    insert into notifications(user_id, type, title, body, link)
    select c.owner_id, 'company_reopened', 'Company reopened', c.name || ' is open again, with a next step set.', '/crm#companies/' || cid
    where c.owner_id is not null and c.owner_id <> auth.uid();
  else
    raise exception 'Unknown admin action';
  end if;
  return cid;
end $$;
revoke all on function admin_action(jsonb) from public, anon;
grant execute on function admin_action(jsonb) to authenticated;
