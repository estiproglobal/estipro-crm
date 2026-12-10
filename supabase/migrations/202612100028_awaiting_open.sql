-- Awaiting project no longer asks which job (decision 74). Clients rarely name the project; they
-- send whatever comes in. The BDE records only when they expect it. A job name saved before stays.
alter table companies drop constraint awaiting_details;
alter table companies add constraint awaiting_details check (
  lead_stage <> 'awaiting_project' or awaiting_expected_date is not null);

create or replace function move_lead_stage(company uuid, target lead_stage, job text default null, expected date default null)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if crm_private.my_role() is null or not crm_private.can_edit_company(company) then raise exception 'This record is read-only'; end if;
  if exists (select from deals d where d.company_id = company and crm_private.needs_deal_step(d)) then
    raise exception 'This company has an open job. Move the job instead.';
  end if;
  if target = 'awaiting_project' and expected is null then
    raise exception 'Say when they expect to send plans';
  end if;
  update companies set lead_stage = target,
    awaiting_job = case when target = 'awaiting_project' then nullif(trim(job), '') end,
    awaiting_expected_date = case when target = 'awaiting_project' then expected end
  where id = company and deleted_at is null and lifecycle not in ('not_a_fit', 'do_not_contact');
  if not found then raise exception 'This company is closed'; end if;
end $$;

-- Record plans and Send the price ask only what a BDE knows when plans arrive (decisions 75, 76).
-- No drawings link, no bid date, job name optional (a dated name until the BDE fills it in).
-- A price needs only the amount and the delivery date: design qualifiers, scope notes and the
-- project city are the engineer's work, not the BDE's, so they never block a price.
create or replace function crm_private.deal_guard() returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare c companies;
begin
  select * into strict c from companies where id = new.company_id for update;
  if tg_op = 'INSERT' then
    if c.lifecycle in ('not_a_fit', 'do_not_contact') then raise exception 'Company is closed'; end if;
    new.owner_id = coalesce(new.owner_id, c.owner_id);
    if new.stage <> 'plans_received' then raise exception 'Start a deal when plans arrive'; end if;
  end if;
  if new.owner_id is distinct from c.owner_id and auth.uid() is not null and not crm_private.is_manager() and pg_trigger_depth() = 1 then raise exception 'Manager required to assign another owner'; end if;
  if tg_op = 'UPDATE' and new.stage <> old.stage then
    if old.stage in ('won', 'lost') or (old.stage = 'price_sent' and new.stage = 'plans_received') then
      if auth.uid() is not null and not crm_private.is_manager() then raise exception 'Manager required to reopen'; end if;
      if exists(select from payments where deal_id = new.id) then raise exception 'Resolve the recorded payments before reopening'; end if;
      new.won_at = null; new.won_by = null; new.lost_at = null; new.delivered_at = null; new.payment_status = 'not_due';
    elsif new.stage = 'won' and old.stage <> 'price_sent' then raise exception 'Send the price first'; end if;
  end if;
  if new.delivered_at is not null and new.stage <> 'won' then raise exception 'Only a won job can be delivered'; end if;
  if new.stage in ('price_sent', 'won') then
    if new.inbound_incomplete or new.price_amount is null or new.delivery_date is null then raise exception 'Add the price and the delivery date'; end if;
    new.price_sent_at = coalesce(new.price_sent_at, now());
  end if;
  if new.stage = 'won' and (tg_op = 'INSERT' or old.stage <> 'won') then
    if new.payment_terms is null or new.owner_id is null then raise exception 'A won job needs terms and an owner'; end if;
    new.won_by = new.owner_id; new.won_at = now(); new.won_amount = coalesce(new.won_amount, new.price_amount); new.payment_status = 'awaiting';
  end if;
  if new.stage = 'lost' then
    if nullif(trim(new.lost_reason), '') is null or (lower(new.lost_reason) = 'other' and nullif(trim(new.lost_note), '') is null) then raise exception 'Give the loss reason'; end if;
    new.lost_at = coalesce(new.lost_at, now());
  end if;
  return new;
end $$;
create or replace function stage_action(p jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  cid uuid = (p->>'company')::uuid;
  did uuid = nullif(p->>'deal', '')::uuid;
  kind text = p->>'kind';
  nxt jsonb = coalesce(p->'next', '{}'::jsonb);
  d deals;
  result uuid = cid;
  why text = nullif(trim(p->>'reason'), '');
begin
  if crm_private.my_role() is null or not crm_private.can_edit_company(cid) then raise exception 'This record is read-only'; end if;
  if kind in ('price', 'won', 'delivered', 'payment', 'lost', 'rename') then
    select * into d from deals where id = did and company_id = cid and deleted_at is null for update;
    if not found then raise exception 'Refresh the record and try again'; end if;
  end if;
  case kind
  when 'lead' then
    perform move_lead_stage(cid, (p->>'stage')::lead_stage, p->>'job', nullif(p->>'expected', '')::date);
  when 'plans' then
    if nullif(nxt->>'date', '') is null then raise exception 'Set the next step for this job'; end if;
    -- No name yet: a dated one the BDE can change later.
    result = record_plans(cid, coalesce(nullif(trim(p->>'name'), ''), 'New job, ' || to_char(shift_day(now()), 'Dy FMDD Mon')), coalesce(nullif(p->>'campaign', ''), 'estimating')::campaign,
      nullif(trim(p->>'drawings'), ''), nullif(p->>'bid_date', '')::date, nullif(p->>'decision_date', '')::date,
      coalesce(nullif(nxt->>'channel', ''), 'call')::channel,
      coalesce(nullif(trim(nxt->>'purpose'), ''), 'Give them the price'), (nxt->>'date')::date);
    if p->>'campaign' = 'design' then
      update deals set design_qualifiers = coalesce(p->'qualifiers', '{}'::jsonb),
        project_city = nullif(trim(p->>'project_city'), ''), project_state = nullif(upper(trim(p->>'project_state')), '')
      where id = result;
    end if;
  when 'rename' then
    -- The job name can be filled in or corrected any time (decision 75).
    if nullif(trim(p->>'name'), '') is null then raise exception 'Type the job name'; end if;
    update deals set name = trim(p->>'name') where id = did;
  when 'price' then
    if d.stage <> 'plans_received' then raise exception 'Only a job at Plans received can get a price'; end if;
    if coalesce(nullif(p->>'price', '')::numeric, 0) <= 0 then raise exception 'Price must be more than $0'; end if;
    update deals set stage = 'price_sent', price_amount = (p->>'price')::numeric,
      delivery_date = nullif(p->>'delivery', '')::date,
      priced_by = coalesce(nullif(trim(p->>'priced_by'), ''), priced_by),
      package_confirmed = coalesce((p->>'package_confirmed')::boolean, package_confirmed),
      project_city = coalesce(nullif(trim(p->>'project_city'), ''), project_city),
      project_state = coalesce(nullif(trim(p->>'project_state'), ''), project_state),
      scope_notes = coalesce(nullif(trim(p->>'scope_notes'), ''), scope_notes)
    where id = did;
  when 'won' then
    if d.stage <> 'price_sent' then raise exception 'Send the price first'; end if;
    if nullif(p->>'amount', '') is not null and (p->>'amount')::numeric <= 0 then raise exception 'The won amount must be more than $0'; end if;
    update deals set stage = 'won', payment_terms = (p->>'terms')::payment_terms,
      won_amount = coalesce(nullif(p->>'amount', '')::numeric, price_amount)
    where id = did;
    if coalesce(nullif(p->>'paid_amount', '')::numeric, 0) > 0 then
      perform crm_private.add_payment(did, (p->>'paid_amount')::numeric, nullif(p->>'paid_date', '')::date, p->>'paid_method', 'Received at win', false);
    end if;
  when 'delivered' then
    perform mark_delivered(did, nullif(p->>'date', '')::date);
  when 'payment' then
    perform crm_private.add_payment(did, nullif(p->>'amount', '')::numeric, nullif(p->>'date', '')::date, p->>'method', p->>'note', (p->>'override')::boolean);
  when 'lost' then
    if d.stage not in ('plans_received', 'price_sent') then raise exception 'Only an open job can be lost'; end if;
    update deals set stage = 'lost', lost_reason = why, lost_note = nullif(trim(p->>'note'), '')
    where id = did;
  when 'nurture' then
    if exists (select from deals x where x.company_id = cid and crm_private.needs_deal_step(x)) then
      raise exception 'Close the open jobs first';
    end if;
    update companies set lifecycle = 'nurture', nurture_reason = why where id = cid;
  when 'not_a_fit', 'do_not_contact' then
    if lower(coalesce(why, '')) = 'other' then
      if nullif(trim(p->>'note'), '') is null then raise exception 'Say why in the note'; end if;
      why = 'Other: ' || trim(p->>'note');
    end if;
    update companies set lifecycle = kind::company_lifecycle, not_a_fit_reason = why where id = cid;
  else
    raise exception 'Unknown stage action';
  end case;
  if kind in ('plans', 'price', 'won', 'delivered', 'payment', 'lost') then perform crm_private.settle_steps(cid, nxt); end if;
  return result;
end $$;
