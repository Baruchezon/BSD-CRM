-- Rollback for 20261206102000_person_duplicate_warning.sql
-- Restores the previous BLOCKING insert triggers (functions bsd_enforce_lead_dedupe / bsd_enforce_business_dedupe were left untouched).
DROP TRIGGER IF EXISTS trg_leads_dup_flag_ins ON public.leads;
DROP TRIGGER IF EXISTS trg_leads_dup_flag_upd ON public.leads;
DROP TRIGGER IF EXISTS trg_businesses_dup_flag_ins ON public.businesses;
DROP TRIGGER IF EXISTS trg_businesses_dup_flag_upd ON public.businesses;
DROP TRIGGER IF EXISTS trg_brokers_dup_flag_ins ON public.brokers;
DROP TRIGGER IF EXISTS trg_brokers_dup_flag_upd ON public.brokers;
CREATE TRIGGER trg_leads_dedupe_check BEFORE INSERT ON public.leads FOR EACH ROW EXECUTE FUNCTION bsd_enforce_lead_dedupe();
CREATE TRIGGER trg_businesses_dedupe_check BEFORE INSERT ON public.businesses FOR EACH ROW EXECUTE FUNCTION bsd_enforce_business_dedupe();
DROP FUNCTION IF EXISTS public.bsd_person_dup_flag();
DROP FUNCTION IF EXISTS public.bsd_person_dup_scan(text,uuid,text,text,text,text,text,text,text,text,boolean);
DROP FUNCTION IF EXISTS public.bsd_dup_phone_key(text);
-- Columns possible_duplicates / possible_duplicates_at are harmless; drop only if you want a fully clean schema:
-- ALTER TABLE public.leads DROP COLUMN possible_duplicates, DROP COLUMN possible_duplicates_at;  (same for businesses, brokers)
