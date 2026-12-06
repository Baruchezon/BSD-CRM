-- 06.12.2026 — Permanent NON-BLOCKING duplicate-person warning (Baruch's rule 06.12.2026).
-- Additive only: new columns, new functions, trigger swap (blocking BSD01 triggers -> flagging triggers).
-- Rollback: rollback_20261206102000_person_duplicate_warning.sql
-- Nothing is deleted, merged or blocked. Automatic paths (service_role / edge functions / imports) are
-- flagged too (the old trigger skipped service_role entirely).

-- 1) Flag columns (ids-only JSON, no names/phones, so agents never see data RLS hides from them)
ALTER TABLE public.leads      ADD COLUMN IF NOT EXISTS possible_duplicates jsonb, ADD COLUMN IF NOT EXISTS possible_duplicates_at timestamptz;
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS possible_duplicates jsonb, ADD COLUMN IF NOT EXISTS possible_duplicates_at timestamptz;
ALTER TABLE public.brokers    ADD COLUMN IF NOT EXISTS possible_duplicates jsonb, ADD COLUMN IF NOT EXISTS possible_duplicates_at timestamptz;

-- 2) Phone key: digits only, 00972/972 prefix == leading 0 (compare last 9 digits); < 7 digits = no key
CREATE OR REPLACE FUNCTION public.bsd_dup_phone_key(raw text)
RETURNS text LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE WHEN d IS NULL OR length(d) < 7 THEN NULL ELSE right(d, 9) END
  FROM (SELECT nullif(regexp_replace(coalesce(raw,''), '\D', '', 'g'), '') AS d) x
$$;

-- 3) Scanner across leads (buyer/seller/partner), businesses (owner) and brokers.
-- SECURITY INVOKER: a signed-in user only ever sees matches RLS lets them see.
CREATE OR REPLACE FUNCTION public.bsd_person_dup_scan(
  p_table text, p_id uuid, p_kind text,
  p_full_name text, p_phone text, p_phone2 text, p_email text, p_id_number text,
  p_city text, p_company text, p_include_archived boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql STABLE
SET search_path TO 'pg_catalog', 'public'
AS $$
DECLARE
  v_k1 text := public.bsd_dup_phone_key(p_phone);
  v_k2 text := public.bsd_dup_phone_key(p_phone2);
  v_em text := nullif(lower(trim(coalesce(p_email,''))), '');
  v_idn text := nullif(trim(coalesce(p_id_number,'')), '');
  v_nm text := nullif(lower(regexp_replace(trim(coalesce(p_full_name,'')), '\s+', ' ', 'g')), '');
  v_cty text := nullif(lower(trim(coalesce(p_city,''))), '');
  v_comp text := nullif(lower(regexp_replace(trim(coalesce(p_company,'')), '\s+', ' ', 'g')), '');
  res jsonb;
BEGIN
  IF v_idn IS NOT NULL AND length(v_idn) < 6 THEN v_idn := NULL; END IF;
  IF v_k1 IS NULL AND v_k2 IS NULL AND v_em IS NULL AND v_idn IS NULL AND v_nm IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  WITH cand AS (
    SELECT 'leads'::text AS tbl, l.id, l.type::text AS kind,
           coalesce(nullif(trim(l.full_name),''), nullif(trim(coalesce(l.first_name,'')||' '||coalesce(l.last_name,'')),'')) AS nm,
           l.phone AS ph1, l.phone2 AS ph2, l.email AS em, l.id_number AS idn, l.city AS cty,
           coalesce(nullif(trim(l.company),''), nullif(trim(l.business_name),'')) AS comp,
           l.client_number AS num, l.status, l.is_archived, NULL::text AS internal_name
    FROM public.leads l
    UNION ALL
    SELECT 'businesses', b.id, 'owner', b.owner_name, b.owner_phone, NULL, b.owner_email, b.id_number, NULL,
           b.internal_name, b.business_number, b.status, b.is_archived, b.internal_name
    FROM public.businesses b
    UNION ALL
    SELECT 'brokers', r.id, 'broker', r.full_name, r.phone, NULL, r.email, NULL, r.city,
           r.office_name, NULL, r.status, r.is_archived, NULL
    FROM public.brokers r
  ), scored AS (
    SELECT c.*,
      CASE
        WHEN (v_k1 IS NOT NULL AND (public.bsd_dup_phone_key(c.ph1) = v_k1 OR public.bsd_dup_phone_key(c.ph2) = v_k1))
          OR (v_k2 IS NOT NULL AND (public.bsd_dup_phone_key(c.ph1) = v_k2 OR public.bsd_dup_phone_key(c.ph2) = v_k2)) THEN 'phone'
        WHEN v_em IS NOT NULL AND lower(trim(coalesce(c.em,''))) = v_em THEN 'email'
        WHEN v_idn IS NOT NULL AND trim(coalesce(c.idn,'')) = v_idn THEN 'id_number'
        WHEN v_nm IS NOT NULL AND lower(regexp_replace(trim(coalesce(c.nm,'')), '\s+', ' ', 'g')) = v_nm
         AND ( (v_cty IS NOT NULL AND lower(trim(coalesce(c.cty,''))) = v_cty)
            OR (v_comp IS NOT NULL AND lower(regexp_replace(trim(coalesce(c.comp,'')), '\s+', ' ', 'g')) = v_comp) ) THEN 'name_details'
      END AS match_level
    FROM cand c
    WHERE NOT (p_id IS NOT NULL AND c.tbl = p_table AND c.id = p_id)                       -- itself
      AND NOT (p_id IS NOT NULL AND c.id = p_id)                      -- designed seller-lead <-> business pair shares the id
      AND (p_include_archived OR NOT coalesce(c.is_archived,false))
      -- seller lead <-> business owner is the designed pair of one seller; not a duplicate
      AND NOT ((p_kind = 'seller' AND c.kind = 'owner') OR (p_kind = 'owner' AND c.kind = 'seller'))
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'table', s.tbl, 'id', s.id, 'kind', s.kind, 'name', s.nm, 'internal_name', s.internal_name,
           'phone', coalesce(s.ph1, s.ph2), 'email', s.em, 'number', s.num, 'status', s.status,
           'is_archived', coalesce(s.is_archived,false), 'match_level', s.match_level)
         ORDER BY CASE s.match_level WHEN 'phone' THEN 0 WHEN 'email' THEN 1 WHEN 'id_number' THEN 2 ELSE 3 END, s.is_archived NULLS FIRST), '[]'::jsonb)
  INTO res
  FROM (SELECT * FROM scored WHERE match_level IS NOT NULL ORDER BY CASE match_level WHEN 'phone' THEN 0 WHEN 'email' THEN 1 WHEN 'id_number' THEN 2 ELSE 3 END LIMIT 8) s;
  RETURN res;
END;
$$;

REVOKE ALL ON FUNCTION public.bsd_person_dup_scan(text,uuid,text,text,text,text,text,text,text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bsd_person_dup_scan(text,uuid,text,text,text,text,text,text,text,text,boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.bsd_dup_phone_key(text) TO PUBLIC;

-- 4) Flagging trigger function. NEVER blocks and never drops data (exception -> row passes through untouched).
CREATE OR REPLACE FUNCTION public.bsd_person_dup_flag()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $$
DECLARE
  j jsonb := to_jsonb(NEW);
  m jsonb;
  v_name text; v_phone text; v_phone2 text; v_email text; v_idn text; v_city text; v_company text; v_kind text;
  v_override text := nullif(j->>'dedupe_override_reason','');
BEGIN
  BEGIN
    IF coalesce((j->>'is_archived')::boolean, false) THEN
      RETURN NEW;  -- archived cards are not flagged (merge/archive keeps the pair quiet)
    END IF;
    IF TG_TABLE_NAME = 'leads' THEN
      v_kind := j->>'type';
      v_name := coalesce(nullif(trim(j->>'full_name'),''), nullif(trim(coalesce(j->>'first_name','')||' '||coalesce(j->>'last_name','')),''));
      v_phone := j->>'phone'; v_phone2 := j->>'phone2'; v_email := j->>'email'; v_idn := j->>'id_number'; v_city := j->>'city';
      v_company := coalesce(nullif(trim(j->>'company'),''), nullif(trim(j->>'business_name'),''));
    ELSIF TG_TABLE_NAME = 'businesses' THEN
      v_kind := 'owner'; v_name := j->>'owner_name'; v_phone := j->>'owner_phone'; v_email := j->>'owner_email';
      v_idn := j->>'id_number'; v_city := NULL; v_company := j->>'internal_name';
    ELSE
      v_kind := 'broker'; v_name := j->>'full_name'; v_phone := j->>'phone'; v_email := j->>'email';
      v_idn := NULL; v_city := j->>'city'; v_company := j->>'office_name';
    END IF;

    m := public.bsd_person_dup_scan(TG_TABLE_NAME, NEW.id, v_kind, v_name, v_phone, v_phone2, v_email, v_idn, v_city, v_company, false);

    IF jsonb_array_length(m) > 0 THEN
      NEW.possible_duplicates := (SELECT jsonb_agg(jsonb_build_object('table', e->>'table', 'id', e->>'id',
                                   'match_level', e->>'match_level', 'number', e->>'number'))
                                  FROM jsonb_array_elements(m) e);
      NEW.possible_duplicates_at := now();
      IF v_override IS NOT NULL AND TG_OP = 'INSERT' THEN
        INSERT INTO public.audit_log(table_name, record_id, action, actor_id, details)
        VALUES (TG_TABLE_NAME, NEW.id, 'duplicate_override_create', auth.uid(),
                jsonb_build_object('reason', v_override, 'matched_existing', m));
      END IF;
    ELSE
      NEW.possible_duplicates := NULL;
      NEW.possible_duplicates_at := NULL;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RETURN NEW;   -- the flag is best effort; the save always goes through
  END;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bsd_person_dup_flag() FROM PUBLIC, anon, authenticated;

-- 5) Swap the old BLOCKING insert triggers for flagging ones (old functions stay in place for rollback)
DROP TRIGGER IF EXISTS trg_leads_dedupe_check ON public.leads;
DROP TRIGGER IF EXISTS trg_businesses_dedupe_check ON public.businesses;

DROP TRIGGER IF EXISTS trg_leads_dup_flag_ins ON public.leads;
CREATE TRIGGER trg_leads_dup_flag_ins BEFORE INSERT ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.bsd_person_dup_flag();
DROP TRIGGER IF EXISTS trg_leads_dup_flag_upd ON public.leads;
CREATE TRIGGER trg_leads_dup_flag_upd BEFORE UPDATE ON public.leads
  FOR EACH ROW WHEN (OLD.phone IS DISTINCT FROM NEW.phone OR OLD.phone2 IS DISTINCT FROM NEW.phone2
    OR OLD.email IS DISTINCT FROM NEW.email OR OLD.full_name IS DISTINCT FROM NEW.full_name
    OR OLD.first_name IS DISTINCT FROM NEW.first_name OR OLD.last_name IS DISTINCT FROM NEW.last_name
    OR OLD.id_number IS DISTINCT FROM NEW.id_number OR OLD.city IS DISTINCT FROM NEW.city
    OR OLD.type IS DISTINCT FROM NEW.type OR OLD.is_archived IS DISTINCT FROM NEW.is_archived)
  EXECUTE FUNCTION public.bsd_person_dup_flag();

DROP TRIGGER IF EXISTS trg_businesses_dup_flag_ins ON public.businesses;
CREATE TRIGGER trg_businesses_dup_flag_ins BEFORE INSERT ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.bsd_person_dup_flag();
DROP TRIGGER IF EXISTS trg_businesses_dup_flag_upd ON public.businesses;
CREATE TRIGGER trg_businesses_dup_flag_upd BEFORE UPDATE ON public.businesses
  FOR EACH ROW WHEN (OLD.owner_phone IS DISTINCT FROM NEW.owner_phone OR OLD.owner_email IS DISTINCT FROM NEW.owner_email
    OR OLD.owner_name IS DISTINCT FROM NEW.owner_name OR OLD.internal_name IS DISTINCT FROM NEW.internal_name
    OR OLD.id_number IS DISTINCT FROM NEW.id_number OR OLD.is_archived IS DISTINCT FROM NEW.is_archived)
  EXECUTE FUNCTION public.bsd_person_dup_flag();

DROP TRIGGER IF EXISTS trg_brokers_dup_flag_ins ON public.brokers;
CREATE TRIGGER trg_brokers_dup_flag_ins BEFORE INSERT ON public.brokers
  FOR EACH ROW EXECUTE FUNCTION public.bsd_person_dup_flag();
DROP TRIGGER IF EXISTS trg_brokers_dup_flag_upd ON public.brokers;
CREATE TRIGGER trg_brokers_dup_flag_upd BEFORE UPDATE ON public.brokers
  FOR EACH ROW WHEN (OLD.phone IS DISTINCT FROM NEW.phone OR OLD.email IS DISTINCT FROM NEW.email
    OR OLD.full_name IS DISTINCT FROM NEW.full_name OR OLD.city IS DISTINCT FROM NEW.city
    OR OLD.office_name IS DISTINCT FROM NEW.office_name OR OLD.is_archived IS DISTINCT FROM NEW.is_archived)
  EXECUTE FUNCTION public.bsd_person_dup_flag();
