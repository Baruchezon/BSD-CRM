-- The existing permission helpers use unqualified public table names.
alter function public.prepare_broker_cooperation(uuid,numeric) set search_path to pg_catalog, public;
alter function public.record_broker_anonymous_delivery(uuid,uuid,text,uuid) set search_path to pg_catalog, public;
