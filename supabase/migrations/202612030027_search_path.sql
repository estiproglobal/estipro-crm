-- Stage 6D: the security advisor asks every function to fix its search path (as migration 21 did).
alter function crm_private.sentence(text) set search_path = pg_catalog, public;
