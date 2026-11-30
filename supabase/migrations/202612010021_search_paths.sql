-- Stage 6C hardening: Supabase's security advisor (lint 0011) asks every function to pin its
-- search_path, so a role cannot change what the function's unqualified names point to.
alter function crm_private.bid_eve(date) set search_path = pg_catalog, public;
alter function crm_private.is_manager() set search_path = pg_catalog, public;
alter function crm_private.needs_deal_step(deals) set search_path = pg_catalog, public;
alter function crm_private.phone_key(text) set search_path = pg_catalog, public;
alter function crm_private.stamp() set search_path = pg_catalog, public;
alter function public.commission_pkr(numeric, numeric, integer, numeric, integer) set search_path = pg_catalog, public;
alter function public.crm_ref(text, bigint) set search_path = pg_catalog, public;
alter function public.next_weekday(date) set search_path = pg_catalog, public;
alter function public.normalize_company(text) set search_path = pg_catalog, public;
alter function public.overdue(date, timestamptz, timestamptz) set search_path = pg_catalog, public;
