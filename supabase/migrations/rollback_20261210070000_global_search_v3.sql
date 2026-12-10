-- Rollback for 20261210070000_global_search_v3.sql: restores the exact previous search functions.
drop function if exists public.crm_global_search(text, integer);
drop function if exists public.crm_global_search_subscribers(text, integer);
alter function public.crm_global_search_prev_20261210(text, integer) rename to crm_global_search;
alter function public.crm_global_search_subscribers_prev_20261210(text, integer) rename to crm_global_search_subscribers;
grant execute on function public.crm_global_search(text, integer) to authenticated, service_role;
grant execute on function public.crm_global_search_subscribers(text, integer) to authenticated, service_role;
drop function if exists public.crm_search_lead_card(public.leads);
drop function if exists public.crm_search_lead_place(public.leads);
drop function if exists public.crm_search_biz_place(public.businesses);
drop function if exists public.crm_search_tokens_match(text, text[]);
drop function if exists public.crm_search_norm(text);
