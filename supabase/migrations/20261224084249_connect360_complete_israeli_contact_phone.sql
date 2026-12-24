-- Normalize Israeli contact numbers at the database boundary, not provider IDs.
CREATE OR REPLACE FUNCTION public.crm_local_contact_digits(raw text, country text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE d text; v text;
BEGIN
 IF raw IS NULL OR btrim(raw)='' THEN RETURN raw; END IF;
 -- Ignore copied direction marks and common Unicode hyphen/space variants.
 v:=translate(raw,U&'\061C\200B\200C\200D\200E\200F\202A\202B\202C\202D\202E\2066\2067\2068\2069\FEFF','');
 v:=translate(v,U&'\2010\2011\2012\2013\2014\2015\2212\00A0\202F','-------  ');
 v:=btrim(v);
 IF v !~ '^\+?[0-9[:space:]().-]+$' THEN RETURN raw; END IF;
 d:=regexp_replace(v,'[^0-9]','','g');
 IF d ~ '^(00972|972)' THEN
   d:='0'||regexp_replace(d,'^(00972|972)0?','');
 ELSIF (country IS NOT NULL AND upper(country)<>'IL') OR v LIKE '+%' OR d LIKE '00%' THEN
   RETURN raw;
 END IF;
 IF d ~ '^(0[23489][0-9]{7}|0[57][0-9]{8})$' THEN RETURN d; END IF;
 RETURN raw;
END $$;
REVOKE ALL ON FUNCTION public.crm_local_contact_digits(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.crm_local_contact_digits(text,text) TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION bsd_private.crm_local_contact_phone(raw text, country text DEFAULT NULL)
RETURNS text LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT public.crm_local_contact_digits(raw,country)
$$;
-- Pure invoker function: no table access, no privilege escalation.
CREATE OR REPLACE FUNCTION bsd_private.crm_normalize_contact_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE col text; j jsonb:=to_jsonb(NEW); patch jsonb:='{}'::jsonb; v text; newv text;
BEGIN
 FOREACH col IN ARRAY TG_ARGV LOOP
   v:=j->>col;
   newv:=public.crm_local_contact_digits(v,j->>'country_code');
   IF newv IS DISTINCT FROM v THEN patch:=patch||jsonb_build_object(col,newv); END IF;
 END LOOP;
 IF patch<>'{}'::jsonb THEN NEW:=jsonb_populate_record(NEW,patch); END IF;
 RETURN NEW;
END $$;
-- The existing three trigger definitions are replaced atomically to include every contact field.
CREATE OR REPLACE TRIGGER aaa_crm_local_contact_phone BEFORE INSERT OR UPDATE OF phone_mobile,phone_office,whatsapp_number ON public.agent_digital_cards FOR EACH ROW EXECUTE FUNCTION bsd_private.crm_normalize_contact_fields('phone_mobile','phone_office','whatsapp_number');
CREATE OR REPLACE TRIGGER aaa_crm_local_contact_phone BEFORE INSERT OR UPDATE OF phone ON public.brokers FOR EACH ROW EXECUTE FUNCTION bsd_private.crm_normalize_contact_fields('phone');
CREATE OR REPLACE TRIGGER aaa_crm_local_contact_phone BEFORE INSERT OR UPDATE OF phone ON public.business_alert_subscribers FOR EACH ROW EXECUTE FUNCTION bsd_private.crm_normalize_contact_fields('phone');
CREATE OR REPLACE TRIGGER aaa_crm_local_contact_phone BEFORE INSERT OR UPDATE OF phone ON public.business_outreach FOR EACH ROW EXECUTE FUNCTION bsd_private.crm_normalize_contact_fields('phone');
CREATE OR REPLACE TRIGGER aaa_crm_local_contact_phone BEFORE INSERT OR UPDATE OF contact2_phone,owner_phone,country_code ON public.businesses FOR EACH ROW EXECUTE FUNCTION bsd_private.crm_normalize_contact_fields('contact2_phone','owner_phone');
CREATE OR REPLACE TRIGGER aaa_crm_local_contact_phone BEFORE INSERT OR UPDATE OF contact2_phone,phone,phone2,country_code ON public.leads FOR EACH ROW EXECUTE FUNCTION bsd_private.crm_normalize_contact_fields('contact2_phone','phone','phone2');
CREATE OR REPLACE TRIGGER aaa_crm_local_contact_phone BEFORE INSERT OR UPDATE OF phone,country_code ON public.profiles FOR EACH ROW EXECUTE FUNCTION bsd_private.crm_normalize_contact_fields('phone');
CREATE OR REPLACE TRIGGER aaa_crm_local_contact_phone BEFORE INSERT OR UPDATE OF phone ON public.public_inquiries FOR EACH ROW EXECUTE FUNCTION bsd_private.crm_normalize_contact_fields('phone');
CREATE OR REPLACE TRIGGER aaa_crm_local_contact_phone BEFORE INSERT OR UPDATE OF phone ON public.seller_portal_requests FOR EACH ROW EXECUTE FUNCTION bsd_private.crm_normalize_contact_fields('phone');
CREATE OR REPLACE TRIGGER aaa_crm_local_contact_phone BEFORE INSERT OR UPDATE OF phone ON public.training_leads FOR EACH ROW EXECUTE FUNCTION bsd_private.crm_normalize_contact_fields('phone');
CREATE OR REPLACE TRIGGER aaa_crm_local_contact_phone BEFORE INSERT OR UPDATE OF contact_phone ON public.valuation_requests FOR EACH ROW EXECUTE FUNCTION bsd_private.crm_normalize_contact_fields('contact_phone');
-- Only backfill definite +972/972/00972 contact numbers; keep already local values and ambiguous entries.
UPDATE public.agent_digital_cards SET phone_mobile=CASE WHEN regexp_replace(phone_mobile,'[^0-9]','','g') ~ '^(00972|972)' AND phone_mobile IS DISTINCT FROM public.crm_local_contact_digits(phone_mobile,NULL) THEN public.crm_local_contact_digits(phone_mobile,NULL) ELSE phone_mobile END, phone_office=CASE WHEN regexp_replace(phone_office,'[^0-9]','','g') ~ '^(00972|972)' AND phone_office IS DISTINCT FROM public.crm_local_contact_digits(phone_office,NULL) THEN public.crm_local_contact_digits(phone_office,NULL) ELSE phone_office END, whatsapp_number=CASE WHEN regexp_replace(whatsapp_number,'[^0-9]','','g') ~ '^(00972|972)' AND whatsapp_number IS DISTINCT FROM public.crm_local_contact_digits(whatsapp_number,NULL) THEN public.crm_local_contact_digits(whatsapp_number,NULL) ELSE whatsapp_number END WHERE (regexp_replace(phone_mobile,'[^0-9]','','g') ~ '^(00972|972)' AND phone_mobile IS DISTINCT FROM public.crm_local_contact_digits(phone_mobile,NULL)) OR (regexp_replace(phone_office,'[^0-9]','','g') ~ '^(00972|972)' AND phone_office IS DISTINCT FROM public.crm_local_contact_digits(phone_office,NULL)) OR (regexp_replace(whatsapp_number,'[^0-9]','','g') ~ '^(00972|972)' AND whatsapp_number IS DISTINCT FROM public.crm_local_contact_digits(whatsapp_number,NULL));
UPDATE public.brokers SET phone=CASE WHEN regexp_replace(phone,'[^0-9]','','g') ~ '^(00972|972)' AND phone IS DISTINCT FROM public.crm_local_contact_digits(phone,NULL) THEN public.crm_local_contact_digits(phone,NULL) ELSE phone END WHERE (regexp_replace(phone,'[^0-9]','','g') ~ '^(00972|972)' AND phone IS DISTINCT FROM public.crm_local_contact_digits(phone,NULL));
UPDATE public.business_alert_subscribers SET phone=CASE WHEN regexp_replace(phone,'[^0-9]','','g') ~ '^(00972|972)' AND phone IS DISTINCT FROM public.crm_local_contact_digits(phone,NULL) THEN public.crm_local_contact_digits(phone,NULL) ELSE phone END WHERE (regexp_replace(phone,'[^0-9]','','g') ~ '^(00972|972)' AND phone IS DISTINCT FROM public.crm_local_contact_digits(phone,NULL));
UPDATE public.business_outreach SET phone=CASE WHEN regexp_replace(phone,'[^0-9]','','g') ~ '^(00972|972)' AND phone IS DISTINCT FROM public.crm_local_contact_digits(phone,NULL) THEN public.crm_local_contact_digits(phone,NULL) ELSE phone END WHERE (regexp_replace(phone,'[^0-9]','','g') ~ '^(00972|972)' AND phone IS DISTINCT FROM public.crm_local_contact_digits(phone,NULL));
UPDATE public.businesses SET contact2_phone=CASE WHEN regexp_replace(contact2_phone,'[^0-9]','','g') ~ '^(00972|972)' AND contact2_phone IS DISTINCT FROM public.crm_local_contact_digits(contact2_phone,country_code) THEN public.crm_local_contact_digits(contact2_phone,country_code) ELSE contact2_phone END, owner_phone=CASE WHEN regexp_replace(owner_phone,'[^0-9]','','g') ~ '^(00972|972)' AND owner_phone IS DISTINCT FROM public.crm_local_contact_digits(owner_phone,country_code) THEN public.crm_local_contact_digits(owner_phone,country_code) ELSE owner_phone END WHERE (regexp_replace(contact2_phone,'[^0-9]','','g') ~ '^(00972|972)' AND contact2_phone IS DISTINCT FROM public.crm_local_contact_digits(contact2_phone,country_code)) OR (regexp_replace(owner_phone,'[^0-9]','','g') ~ '^(00972|972)' AND owner_phone IS DISTINCT FROM public.crm_local_contact_digits(owner_phone,country_code));
UPDATE public.leads SET contact2_phone=CASE WHEN regexp_replace(contact2_phone,'[^0-9]','','g') ~ '^(00972|972)' AND contact2_phone IS DISTINCT FROM public.crm_local_contact_digits(contact2_phone,country_code) THEN public.crm_local_contact_digits(contact2_phone,country_code) ELSE contact2_phone END, phone=CASE WHEN regexp_replace(phone,'[^0-9]','','g') ~ '^(00972|972)' AND phone IS DISTINCT FROM public.crm_local_contact_digits(phone,country_code) THEN public.crm_local_contact_digits(phone,country_code) ELSE phone END, phone2=CASE WHEN regexp_replace(phone2,'[^0-9]','','g') ~ '^(00972|972)' AND phone2 IS DISTINCT FROM public.crm_local_contact_digits(phone2,country_code) THEN public.crm_local_contact_digits(phone2,country_code) ELSE phone2 END WHERE (regexp_replace(contact2_phone,'[^0-9]','','g') ~ '^(00972|972)' AND contact2_phone IS DISTINCT FROM public.crm_local_contact_digits(contact2_phone,country_code)) OR (regexp_replace(phone,'[^0-9]','','g') ~ '^(00972|972)' AND phone IS DISTINCT FROM public.crm_local_contact_digits(phone,country_code)) OR (regexp_replace(phone2,'[^0-9]','','g') ~ '^(00972|972)' AND phone2 IS DISTINCT FROM public.crm_local_contact_digits(phone2,country_code));
UPDATE public.profiles SET phone=CASE WHEN regexp_replace(phone,'[^0-9]','','g') ~ '^(00972|972)' AND phone IS DISTINCT FROM public.crm_local_contact_digits(phone,country_code) THEN public.crm_local_contact_digits(phone,country_code) ELSE phone END WHERE (regexp_replace(phone,'[^0-9]','','g') ~ '^(00972|972)' AND phone IS DISTINCT FROM public.crm_local_contact_digits(phone,country_code));
UPDATE public.public_inquiries SET phone=CASE WHEN regexp_replace(phone,'[^0-9]','','g') ~ '^(00972|972)' AND phone IS DISTINCT FROM public.crm_local_contact_digits(phone,NULL) THEN public.crm_local_contact_digits(phone,NULL) ELSE phone END WHERE (regexp_replace(phone,'[^0-9]','','g') ~ '^(00972|972)' AND phone IS DISTINCT FROM public.crm_local_contact_digits(phone,NULL));
UPDATE public.seller_portal_requests SET phone=CASE WHEN regexp_replace(phone,'[^0-9]','','g') ~ '^(00972|972)' AND phone IS DISTINCT FROM public.crm_local_contact_digits(phone,NULL) THEN public.crm_local_contact_digits(phone,NULL) ELSE phone END WHERE (regexp_replace(phone,'[^0-9]','','g') ~ '^(00972|972)' AND phone IS DISTINCT FROM public.crm_local_contact_digits(phone,NULL));
UPDATE public.training_leads SET phone=CASE WHEN regexp_replace(phone,'[^0-9]','','g') ~ '^(00972|972)' AND phone IS DISTINCT FROM public.crm_local_contact_digits(phone,NULL) THEN public.crm_local_contact_digits(phone,NULL) ELSE phone END WHERE (regexp_replace(phone,'[^0-9]','','g') ~ '^(00972|972)' AND phone IS DISTINCT FROM public.crm_local_contact_digits(phone,NULL));
UPDATE public.valuation_requests SET contact_phone=CASE WHEN regexp_replace(contact_phone,'[^0-9]','','g') ~ '^(00972|972)' AND contact_phone IS DISTINCT FROM public.crm_local_contact_digits(contact_phone,NULL) THEN public.crm_local_contact_digits(contact_phone,NULL) ELSE contact_phone END WHERE (regexp_replace(contact_phone,'[^0-9]','','g') ~ '^(00972|972)' AND contact_phone IS DISTINCT FROM public.crm_local_contact_digits(contact_phone,NULL));
