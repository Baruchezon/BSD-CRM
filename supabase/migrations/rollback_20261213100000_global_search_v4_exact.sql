-- Rollback for 20261213100000_global_search_v4_exact.sql: restores the exact previous (v3) search functions.
drop function if exists public.crm_global_search(text, integer);
drop function if exists public.crm_global_search_subscribers(text, integer);
alter function public.crm_global_search_prev_20261213(text, integer) rename to crm_global_search;
alter function public.crm_global_search_subscribers_prev_20261213(text, integer) rename to crm_global_search_subscribers;
grant execute on function public.crm_global_search(text, integer) to authenticated, service_role;
grant execute on function public.crm_global_search_subscribers(text, integer) to authenticated, service_role;
drop function if exists public.crm_search_q_match(text, text[], text[]);
drop function if exists public.crm_search_words(text);
drop function if exists public.crm_search_phrases(text);
