create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
set search_path = public, extensions;
create type user_role as enum ('bde', 'manager', 'admin');
create type campaign as enum ('estimating', 'design');
create type company_lifecycle as enum ('lead', 'samples_sent', 'client', 'nurture', 'not_a_fit', 'do_not_contact');
create type temperature as enum ('hot', 'warm', 'cold');
create type company_type as enum ('general_contractor', 'subcontractor', 'developer_owner', 'homeowner', 'architect_designer', 'engineer', 'fabricator', 'supplier', 'other');
create type deal_stage as enum ('plans_received', 'price_sent', 'won', 'lost');
create type payment_status as enum ('not_due', 'awaiting', 'partly_paid', 'paid', 'written_off');
create type payment_terms as enum ('pay_after_preview', 'half_upfront', 'deposit_milestones', 'upfront', 'other');
create type channel as enum ('call', 'email', 'text', 'linkedin', 'facebook', 'meeting', 'other');
create type activity_type as enum ('call', 'email', 'text', 'linkedin', 'facebook', 'meeting', 'note', 'samples_sent', 'stage_change', 'system');
create type activity_direction as enum ('outbound', 'inbound', 'internal');
create type activity_source as enum ('manual', 'bcc', 'sent_from_crm', 'mightycall', 'website', 'import', 'system', 'ai');
create type call_outcome as enum ('connected', 'gatekeeper', 'voicemail', 'no_answer', 'callback_requested', 'not_interested', 'wrong_number');
create type followup_status as enum ('open', 'done', 'skipped', 'cancelled');
create sequence company_refs;
create sequence deal_refs;
create function crm_ref(prefix text, n bigint) returns text language sql immutable as $$
  select prefix || '-' || lpad(n::text,greatest(4,length(n::text)), '0')
$$;
create function normalize_company(name text) returns text language sql immutable as $$
  select trim(regexp_replace(regexp_replace(regexp_replace(replace(lower(name),'&',' and '),'[^a-z0-9 ]','','g'),'\m(llc|inc|corp|co|company|ltd)\M','','g'),'\s+',' ','g'))
$$;
create table settings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  singleton boolean not null unique default true check(singleton),
  values_json jsonb not null
);
alter table settings enable row level security;

create table users (
  id uuid primary key references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  email text not null unique,
  full_name text not null,
  calling_name text,
  role user_role not null default 'bde',
  campaigns campaign[] not null default '{}',
  is_active boolean not null default true,
  theme text check(theme in ('night','paper')),
  density text default 'compact',
  daily_targets jsonb,
  inbound_enabled boolean default false,
  mightycall_user_key text,
  last_seen_at timestamptz,
  last_activity_at timestamptz,
  deactivated_at timestamptz
);
alter table users enable row level security;

create table companies (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ref text not null unique default crm_ref('EP',nextval('company_refs')),
  name text not null check(btrim(name)<>''),
  name_normalized text generated always as (normalize_company(name)) stored,
  website text,
  domain text,
  phone_main text,
  company_type company_type,
  trades text[] default '{}',
  city text,
  state text,
  timezone text not null,
  calling_window jsonb,
  lifecycle company_lifecycle not null default 'lead',
  temperature temperature not null default 'warm',
  source text,
  campaigns campaign[] default '{}',
  owner_id uuid references users,
  discovery jsonb default '{}',
  objections text[] default '{}',
  objection_notes text,
  samples_sent_at timestamptz,
  first_contacted_at timestamptz,
  last_touch_at timestamptz,
  last_inbound_at timestamptz,
  nurture_reason text,
  not_a_fit_reason text,
  pool_since timestamptz,
  created_by uuid references users default auth.uid(),
  deleted_at timestamptz
);
alter table companies enable row level security;

create table contacts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  company_id uuid not null references companies,
  first_name text,
  last_name text,
  title text,
  is_decision_maker boolean default false,
  email text,
  extra_emails text[],
  phone text,
  mobile text,
  linkedin_url text,
  preferred_channel channel,
  notes text,
  deleted_at timestamptz, unique(id,company_id)
);
alter table contacts enable row level security;

create table deals (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ref text unique not null default crm_ref('D',nextval('deal_refs')),
  company_id uuid not null references companies,
  primary_contact_id uuid,
  owner_id uuid references users,
  name text not null check(btrim(name)<>''),
  campaign campaign not null,
  services text[],
  trades text[],
  stage deal_stage not null default 'plans_received',
  plans_received_at timestamptz not null default now(),
  drawings_link text,
  bid_due_date date,
  no_bid_date boolean default false,
  decision_due_date date,
  project_city text,
  project_state text,
  design_qualifiers jsonb default '{}',
  scope_type text,
  package_confirmed boolean not null default false,
  expected_value numeric(12,2) check(expected_value>=0),
  price_amount numeric(12,2) check(price_amount>0),
  price_sent_at timestamptz,
  priced_by text,
  delivery_date date,
  scope_notes text,
  payment_terms payment_terms,
  won_at timestamptz,
  won_amount numeric(12,2) check(won_amount>0),
  won_by uuid references users,
  payment_status payment_status not null default 'not_due',
  amount_paid numeric(12,2) not null default 0,
  lost_at timestamptz,
  lost_reason text,
  lost_note text,
  lost_to text,
  inbound_incomplete boolean default false,
  deleted_at timestamptz, unique(id,company_id), foreign key(primary_contact_id,company_id) references contacts(id,company_id)
);
alter table deals enable row level security;

create table payments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deal_id uuid not null references deals,
  amount numeric(12,2) not null check(amount>0),
  received_at date not null,
  method text not null,
  note text,
  recorded_by uuid references users default auth.uid(),
  verified_by uuid references users,
  verified_at timestamptz, check((verified_by is null)=(verified_at is null))
);
alter table payments enable row level security;

create table activities (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  company_id uuid not null references companies,
  contact_id uuid,
  deal_id uuid,
  user_id uuid references users default auth.uid(),
  type activity_type not null,
  direction activity_direction not null default 'outbound',
  source activity_source not null default 'manual',
  outcome text,
  occurred_at timestamptz not null default now(),
  duration_sec int check(duration_sec>=0),
  subject text,
  body text,
  sample_set_ids uuid[],
  meta jsonb default '{}',
  external_id text,
  edited_at timestamptz,
  deleted_at timestamptz, unique(source,external_id), foreign key(contact_id,company_id) references contacts(id,company_id), foreign key(deal_id,company_id) references deals(id,company_id)
);
alter table activities enable row level security;

create table picklist_items (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  category text not null,
  name text not null,
  is_active boolean default true, unique(category,name)
);
alter table picklist_items enable row level security;

create table sample_sets (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null unique,
  campaign campaign,
  trades text[],
  file_link text,
  is_active boolean default true
);
alter table sample_sets enable row level security;

create table templates (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,
  channel channel not null,
  campaign campaign,
  stage_tag text,
  subject text,
  body text not null,
  owner_id uuid references users,
  is_active boolean default true
);
alter table templates enable row level security;

create table cadences (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  key text not null unique,
  name text not null,
  trigger text not null,
  steps jsonb not null,
  is_active boolean default true
);
alter table cadences enable row level security;

create table cadence_runs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  cadence_id uuid not null references cadences,
  company_id uuid not null references companies,
  deal_id uuid,
  started_at timestamptz default now(),
  current_step int default 0,
  status text default 'active' check(status in ('active','finished','stopped')), foreign key(deal_id,company_id) references deals(id,company_id)
);
alter table cadence_runs enable row level security;

create table followups (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  company_id uuid not null references companies,
  deal_id uuid,
  owner_id uuid references users,
  channel channel not null,
  purpose text not null check(btrim(purpose)<>''),
  due_date date,
  due_at timestamptz,
  template_id uuid references templates,
  cadence_run_id uuid references cadence_runs,
  cadence_step int,
  status followup_status not null default 'open',
  snooze_count int not null default 0,
  completed_at timestamptz,
  completed_by uuid references users,
  completed_activity_id uuid references activities,
  is_triage boolean not null default false, check(num_nonnulls(due_date,due_at)=1), foreign key(deal_id,company_id) references deals(id,company_id)
);
alter table followups enable row level security;

create table comments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  company_id uuid not null references companies,
  deal_id uuid,
  author_id uuid not null references users default auth.uid(),
  body text not null,
  mentions uuid[],
  resolved_at timestamptz,
  resolved_by uuid references users, foreign key(deal_id,company_id) references deals(id,company_id)
);
alter table comments enable row level security;

create table notifications (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  user_id uuid not null references users,
  type text not null,
  title text not null,
  body text,
  link text,
  payload jsonb,
  read_at timestamptz
);
alter table notifications enable row level security;

create table saved_views (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  user_id uuid not null references users,
  entity text not null,
  name text not null,
  filters jsonb,
  columns jsonb,
  sort jsonb,
  is_shared boolean default false
);
alter table saved_views enable row level security;

create table targets (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  month date not null,
  campaign campaign,
  user_id uuid references users,
  revenue_usd numeric(12,2),
  plans_received int,
  samples_sent int
);
alter table targets enable row level security;

create table commission_rules (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  effective_from date not null,
  mode text not null check(mode in ('combined','per_campaign')),
  campaign campaign,
  threshold_usd numeric(12,2) not null,
  base_pkr int not null,
  step_usd numeric(12,2) not null check(step_usd>0),
  step_pkr int not null, unique nulls not distinct(effective_from,campaign)
);
alter table commission_rules enable row level security;

create table deal_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deal_id uuid not null references deals,
  at timestamptz not null default now(),
  kind text not null,
  from_stage deal_stage,
  to_stage deal_stage,
  weighted_before numeric(12,2) not null,
  weighted_after numeric(12,2) not null,
  user_id uuid references users default auth.uid(),
  owner_before uuid,
  owner_after uuid,
  campaign_before campaign,
  campaign_after campaign
);
alter table deal_events enable row level security;

create table pipeline_snapshots (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  snapshot_date date not null,
  owner_id uuid references users,
  campaign campaign not null,
  stage deal_stage not null,
  deal_count int not null,
  value numeric(12,2),
  weighted_value numeric(12,2), unique nulls not distinct(snapshot_date,owner_id,campaign,stage)
);
alter table pipeline_snapshots enable row level security;

create table email_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  message_id text unique not null,
  direction activity_direction,
  from_email text,
  to_emails text[],
  cc_emails text[],
  subject text,
  body_text text,
  sent_at timestamptz,
  user_id uuid references users,
  company_id uuid references companies,
  contact_id uuid references contacts,
  deal_id uuid references deals,
  status text,
  activity_id uuid references activities
);
alter table email_messages enable row level security;

create table mail_accounts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  user_id uuid unique not null references users,
  smtp_username text,
  smtp_password_encrypted text,
  append_to_sent boolean,
  verified_at timestamptz
);
alter table mail_accounts enable row level security;

create table call_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  received_at timestamptz default now(),
  event_type text,
  call_id text,
  payload jsonb,
  processed_at timestamptz,
  activity_id uuid references activities,
  error text
);
alter table call_events enable row level security;

create table inbound_leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  received_at timestamptz default now(),
  external_id text unique,
  payload jsonb,
  company_id uuid references companies,
  deal_id uuid references deals,
  assigned_to uuid references users,
  status text
);
alter table inbound_leads enable row level security;

create table ai_usage (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  user_id uuid references users,
  feature text,
  model text,
  input_tokens int,
  output_tokens int,
  cost_usd numeric(14,8),
  at timestamptz default now()
);
alter table ai_usage enable row level security;

create table imports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  file_name text,
  mapping jsonb,
  status text,
  counts jsonb,
  created_by uuid references users
);
alter table imports enable row level security;

create table import_rows (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  import_id uuid not null references imports,
  row_number int,
  raw jsonb,
  result text,
  company_id uuid references companies,
  message text, unique(import_id,row_number)
);
alter table import_rows enable row level security;

create table audit_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  at timestamptz default now(),
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id uuid,
  before jsonb,
  after jsonb
);
alter table audit_log enable row level security;
create index company_name_search on companies using gin(name_normalized gin_trgm_ops);
create index company_domain_search on companies(lower(domain)) where deleted_at is null;
create index company_phone_search on companies(phone_main);
create unique index contact_email_unique on contacts(lower(email)) where deleted_at is null;
create index contact_phone_search on contacts(phone);
create index contact_mobile_search on contacts(mobile);
create unique index company_next_step on followups(company_id) where deal_id is null and status='open';
create unique index deal_next_step on followups(deal_id) where deal_id is not null and status='open';
create index followup_queue on followups(owner_id,due_date,due_at) where status='open';
create index deal_company on deals(company_id);
create index payment_deal on payments(deal_id);
create index timeline_by_record on activities(company_id,occurred_at desc);
create index movement_date on deal_events(at,deal_id);
reset search_path;
