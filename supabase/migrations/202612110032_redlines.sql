-- Stage 7B (PLAN-7): redlines. An admin's comment on a company or a job, pinned at the top of its
-- day on the timeline until it is resolved. The owner gets a notice and can mark it resolved.
-- No @mentions for now (decision 95). The comments table has been there since Stage 1.
create function redline_action(p jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  kind text = p->>'kind';
  me uuid = auth.uid();
  my_name text;
  cid uuid; did uuid; words text; owner uuid; c companies; d deals; cm comments; rid uuid;
begin
  if crm_private.my_role() is null then raise exception 'Sign in again'; end if;
  select full_name into my_name from users where id = me;
  if kind = 'post' then
    if not crm_private.is_manager() then raise exception 'Only an admin can post a redline'; end if;
    cid = (p->>'company')::uuid; did = nullif(p->>'deal', '')::uuid; words = btrim(coalesce(p->>'body', ''));
    if words = '' then raise exception 'Write the redline first'; end if;
    if length(words) > 1000 then raise exception 'Keep the redline under 1,000 characters'; end if;
    select * into c from companies where id = cid and deleted_at is null;
    if not found then raise exception 'Company not found'; end if;
    if did is not null then
      select * into d from deals where id = did and company_id = cid and deleted_at is null;
      if not found then raise exception 'Job not found'; end if;
    end if;
    insert into comments(company_id, deal_id, author_id, body) values (cid, did, me, words) returning id into rid;
    owner = coalesce(d.owner_id, c.owner_id);
    insert into notifications(user_id, type, title, body, link)
    select owner, 'redline', 'Redline from ' || my_name,
      coalesce(d.name || ', ', '') || c.name || ': ' || left(words, 200), '/crm#companies/' || cid
    where owner is not null and owner <> me;
    return rid;
  elsif kind = 'resolve' then
    select * into cm from comments where id = (p->>'id')::uuid for update;
    if not found then raise exception 'Redline not found'; end if;
    if cm.resolved_at is not null then raise exception 'This redline is already resolved'; end if;
    -- The owner of the record resolves it; an admin can too.
    if not (crm_private.is_manager() or crm_private.can_edit_company(cm.company_id)) then
      raise exception 'Only the owner or an admin can resolve this';
    end if;
    update comments set resolved_at = now(), resolved_by = me where id = cm.id;
    select * into c from companies where id = cm.company_id;
    insert into notifications(user_id, type, title, body, link)
    select cm.author_id, 'redline_resolved', 'Redline resolved',
      my_name || ' resolved your redline on ' || c.name || '.', '/crm#companies/' || cm.company_id
    where cm.author_id <> me;
    return cm.id;
  end if;
  raise exception 'Unknown redline action';
end $$;
revoke all on function redline_action(jsonb) from public, anon;
grant execute on function redline_action(jsonb) to authenticated;

-- The timeline says who resolved a redline and when. Same function as migration 24 otherwise.
create or replace function record_work(cid uuid) returns jsonb language sql stable security invoker set search_path = pg_catalog, public as $$
 select jsonb_build_object('tasks', coalesce((select jsonb_agg(to_jsonb(t) order by due, id) from (
 select f.id, f.deal_id, coalesce(d.name, 'Company follow-up') name, coalesce(f.due_date, shift_day(f.due_at)) due, f.due_at, f.channel, f.purpose, f.snooze_count, f.updated_at revision,
  cadence_plan(f.id) plan, d.bid_due_date, d.decision_due_date, d.stage, d.price_amount, d.delivery_date,
  case when d.bid_due_date is not null then d.bid_due_date - case extract(isodow from d.bid_due_date)::int when 1 then 3 when 7 then 2 else 1 end end bid_eve,
  exists (select from payments p where p.deal_id = f.deal_id and p.verified_at is null) pending_payment
 from followups f left join deals d on d.id = f.deal_id where f.company_id = cid and f.status = 'open') t), '[]'),
 'templates', log_templates(),
 'history', coalesce((select jsonb_agg(to_jsonb(e) order by e.at desc) from (
 select a.id, a.occurred_at as at, a.type::text kind,
  coalesce(a.subject, case when a.type = 'stage_change' then 'Moved to ' || crm_private.sentence(replace(a.meta->>'to_stage', '_', ' ')) end, crm_private.sentence(replace(a.type::text, '_', ' '))) title,
  a.body, a.outcome, a.duration_sec, a.source::text source, u.full_name author, d.name job, shift_day(a.occurred_at) as day, false pinned, null::timestamptz resolved_at, null::text resolved_by
 from activities a left join users u on u.id = a.user_id left join deals d on d.id = a.deal_id where a.company_id = cid
 union all select cm.id, cm.created_at, case when u.role in ('admin', 'manager') then 'redline' else 'note' end, case when u.role in ('admin', 'manager') then 'Redline' else 'Comment' end, cm.body, null, null, 'manual', u.full_name, d.name, shift_day(cm.created_at), cm.resolved_at is null and u.role in ('admin', 'manager'), cm.resolved_at, r.full_name
 from comments cm left join users u on u.id = cm.author_id left join users r on r.id = cm.resolved_by left join deals d on d.id = cm.deal_id where cm.company_id = cid
 union all select p.id, p.created_at, 'payment', 'Payment ' || case when p.verified_at is null then 'reported, waiting for a check' else 'checked' end,
  to_char(p.amount, 'FM$999,999,990.00') || coalesce(', ' || p.method, '') || ', received ' || to_char(p.received_at, 'Dy FMDD Mon'), null, null, 'manual', u.full_name, d.name, shift_day(p.created_at), false, null, null
 from payments p join deals d on d.id = p.deal_id left join users u on u.id = p.recorded_by where d.company_id = cid
 union all select ev.id, ev.at, 'system', 'Job reassigned', coalesce(u.full_name, 'Pool'), null, null, 'system', null, d.name, shift_day(ev.at), false, null, null from deal_events ev join deals d on d.id = ev.deal_id left join users u on u.id = ev.owner_after where d.company_id = cid and ev.kind = 'reassigned'
 ) e), '[]')) from companies where id = cid
$$;
