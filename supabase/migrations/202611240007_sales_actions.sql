-- Normal write paths keep the parent record and its reminder in one transaction.
create function create_prospect(company_name text,first_name text,last_name text,email text,phone text,
  zone text,sent_samples boolean,sample_ids uuid[],next_channel channel,next_purpose text,next_date date)
returns uuid language plpgsql security invoker set search_path=pg_catalog,public as $$
declare company uuid; person uuid;
begin
 if nullif(trim(first_name),'') is null or coalesce(nullif(trim(email),''),nullif(trim(phone),'')) is null then
   raise exception 'Enter a decision maker and an email or phone number';
 end if;
 insert into companies(name,timezone,owner_id,phone_main) values(company_name,zone,auth.uid(),nullif(trim(phone),'')) returning id into company;
 insert into contacts(company_id,first_name,last_name,email,phone,is_decision_maker)
 values(company,first_name,last_name,nullif(lower(trim(email)),''),nullif(trim(phone),''),true) returning id into person;
 if sent_samples then
   insert into activities(company_id,contact_id,type,sample_set_ids) values(company,person,'samples_sent',sample_ids);
 end if;
 insert into followups(company_id,channel,purpose,due_date) values(company,next_channel,next_purpose,next_date);
 return company;
end $$;

create function record_plans(company uuid,job text,service_campaign campaign,drawings text,bid_date date,decision_date date,
  next_channel channel,next_purpose text,next_date date) returns uuid
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare job_id uuid;
begin
 perform 1 from companies where id=company for update;
 insert into deals(company_id,name,campaign,drawings_link,bid_due_date,no_bid_date,decision_due_date)
 values(company,job,service_campaign,drawings,bid_date,bid_date is null,decision_date) returning id into job_id;
 update followups set status='cancelled' where company_id=company and deal_id is null and status='open';
 insert into followups(company_id,deal_id,channel,purpose,due_date) values(company,job_id,next_channel,next_purpose,next_date);
 return job_id;
end $$;
revoke all on function create_prospect(text,text,text,text,text,text,boolean,uuid[],channel,text,date),record_plans(uuid,text,campaign,text,date,date,channel,text,date) from public,anon;
grant execute on function create_prospect(text,text,text,text,text,text,boolean,uuid[],channel,text,date),record_plans(uuid,text,campaign,text,date,date,channel,text,date) to authenticated;

-- Restricted profile management and audit reads do not expose mailbox credentials.
create function crm_private.check_first_contact() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 perform 1 from companies where id=new.company_id for update;
 if not new.is_decision_maker and auth.uid() is not null and not exists(select from contacts where company_id=new.company_id and deleted_at is null) then
   raise exception 'Identify the first decision maker';
 end if;
 return new;
end $$;
create trigger first_contact before insert on contacts for each row execute function crm_private.check_first_contact();
revoke all on function crm_private.check_first_contact() from public,anon,authenticated;

